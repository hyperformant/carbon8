/**
 * scripts/update-pins.mjs on an in-memory repo: the three Dependabot shapes
 * that used to go red (db base digest, node-runtime alpine digest, k8s moved
 * without compose), each fixed once, and a rerun changes nothing.
 */
import { describe, expect, it } from 'vitest';
import { fingerprint, inputNames, nextTag, planPins } from '../../../scripts/update-pins.mjs';

const D = (c: string) => `sha256:${c.repeat(64)}`;
const IMAGES = (dbTag: string, dbSha: string, nrRef: string, nrSha: string) =>
  [
    `export const DB_IMAGE_TAG = '${dbTag}';`,
    `export const DB_IMAGE_INPUTS_SHA256 =\n  '${dbSha}';`,
    `export const NODE_RUNTIME_IMAGE = '${nrRef}';`,
    `export const NODE_RUNTIME_INPUTS_SHA256 =\n  '${nrSha}';`,
    '',
  ].join('\n');
const DB_DOCKERFILE = (digest: string) =>
  [
    `FROM ghcr.io/hyperformant/wal-g:3.0.9@${D('a')} AS walg`,
    `FROM postgres:17.12-alpine3.24@${digest} AS pg_cron`,
    `FROM postgres:17.12-alpine3.24@${digest} AS db`,
    'FROM scratch',
    'ENV LANG=en_US.utf8 \\',
    '    PG_VERSION=17.12',
    '',
  ].join('\n');
const NR_DOCKERFILE = (digest: string) =>
  `ARG NODE_IMAGE=node:24-alpine3.25@${D('c')}\nFROM alpine:3.25@${digest}\n`;
const NR = 'ghcr.io/hyperformant/node-runtime';

function repo(files: Record<string, string>, base: Record<string, string>) {
  const state = { ...files };
  const io = {
    read: (rel: string) => state[rel],
    baseline: (rel: string) => base[rel] ?? null,
    ls: (dir: string) =>
      Object.keys(state)
        .filter((f) => f.startsWith(`${dir}/`) && !f.slice(dir.length + 1).includes('/'))
        .map((f) => f.slice(dir.length + 1)),
    files: () => Object.keys(state),
  };
  const hashOf = (dir: string) =>
    fingerprint(inputNames(io.ls(dir)).map((n: string) => [n, state[`${dir}/${n}`]]));
  const run = () => {
    const plan = planPins(io);
    for (const [rel, next] of plan.edits) state[rel] = next;
    return plan;
  };
  return { state, run, hashOf };
}

/** main as committed: every pin current. */
function mainTree() {
  const t: Record<string, string> = {
    'docker/postgres-walg/Dockerfile': DB_DOCKERFILE(D('1')),
    'docker/postgres-walg/README.md': 'docs',
    'docker/node-runtime/Dockerfile': NR_DOCKERFILE(D('2')),
    'carbon/Dockerfile': `ARG RUNTIME_IMAGE=${NR}:24-alpine3.25-r1@${D('9')}\n`,
    'services/redis/compose/docker-compose.yml': `    image: redis:8.10.3-alpine@${D('3')}\n`,
    'carbon/k8s/base/redis/deployment.yaml': `      - image: redis:8.10.3-alpine@${D('3')}\n`,
  };
  const r = repo({ ...t, 'src/lib/images.js': '' }, {});
  t['src/lib/images.js'] = IMAGES(
    '17.12-walg3.0.9-r2',
    r.hashOf('docker/postgres-walg'),
    `${NR}:24-alpine3.25-r1@${D('9')}`,
    r.hashOf('docker/node-runtime'),
  );
  return t;
}

describe('pins:update', () => {
  it('leaves a current tree alone', () => {
    const t = mainTree();
    const plan = repo(t, t).run();
    expect(plan.notes).toEqual([]);
    expect(plan.unresolved).toEqual([]);
  });

  it('db base digest bump: new hash and the next -r, once', () => {
    const base = mainTree();
    const r = repo({ ...base, 'docker/postgres-walg/Dockerfile': DB_DOCKERFILE(D('4')) }, base);
    r.run();
    expect(r.state['src/lib/images.js']).toContain("DB_IMAGE_TAG = '17.12-walg3.0.9-r3'");
    expect(r.state['src/lib/images.js']).toContain(r.hashOf('docker/postgres-walg'));
    expect(r.run().notes).toEqual([]);
  });

  it('a postgres minor bump resets to -r1 and restates ENV PG_VERSION', () => {
    const base = mainTree();
    const moved = DB_DOCKERFILE(D('4')).replaceAll('17.12-alpine', '17.13-alpine');
    const r = repo({ ...base, 'docker/postgres-walg/Dockerfile': moved }, base);
    r.run();
    expect(r.state['src/lib/images.js']).toContain("DB_IMAGE_TAG = '17.13-walg3.0.9-r1'");
    expect(r.state['docker/postgres-walg/Dockerfile']).toContain('PG_VERSION=17.13');
    expect(r.state['src/lib/images.js']).toContain(r.hashOf('docker/postgres-walg'));
  });

  it('node-runtime input change: -r2 without a digest, in images.js and carbon/Dockerfile', () => {
    const base = mainTree();
    const r = repo({ ...base, 'docker/node-runtime/Dockerfile': NR_DOCKERFILE(D('5')) }, base);
    r.run();
    expect(r.state['src/lib/images.js']).toContain(`NODE_RUNTIME_IMAGE = '${NR}:24-alpine3.25-r2'`);
    expect(r.state['carbon/Dockerfile']).toBe(`ARG RUNTIME_IMAGE=${NR}:24-alpine3.25-r2\n`);
    expect(r.state['src/lib/images.js']).toContain(r.hashOf('docker/node-runtime'));
    expect(r.run().notes).toEqual([]);
  });

  it('k8s moved and compose did not: compose follows k8s', () => {
    const base = mainTree();
    const k8s = 'carbon/k8s/base/redis/deployment.yaml';
    const r = repo({ ...base, [k8s]: `      - image: redis:8.12.2-alpine@${D('6')}\n` }, base);
    r.run();
    expect(r.state['services/redis/compose/docker-compose.yml']).toBe(
      `    image: redis:8.12.2-alpine@${D('6')}\n`,
    );
    expect(r.run().notes).toEqual([]);
  });

  it('both tiers moved apart: reported, not guessed', () => {
    const base = mainTree();
    const plan = repo(
      {
        ...base,
        'carbon/k8s/base/redis/deployment.yaml': `      - image: redis:8.12.2-alpine@${D('6')}\n`,
        'services/redis/compose/docker-compose.yml': `    image: redis:8.11.0-alpine@${D('7')}\n`,
      },
      base,
    ).run();
    expect(plan.unresolved).toHaveLength(1);
    expect(plan.unresolved[0]).toMatch(/^redis:/);
  });
});

describe('nextTag', () => {
  it('bumps once per branch: a tag already moved off the baseline stays', () => {
    expect(nextTag('17.12-walg3.0.9-r2', '17.12-walg3.0.9', true, '17.12-walg3.0.9-r2')).toBe(
      '17.12-walg3.0.9-r3',
    );
    expect(nextTag('17.12-walg3.0.9-r3', '17.12-walg3.0.9', true, '17.12-walg3.0.9-r2')).toBe(
      '17.12-walg3.0.9-r3',
    );
    expect(nextTag('17.12-walg3.0.9-r2', '17.12-walg3.0.9', false, null)).toBe(
      '17.12-walg3.0.9-r2',
    );
  });
});
