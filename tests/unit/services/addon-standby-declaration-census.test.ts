import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadAll, load as loadYaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import {
  enabledAddonNames,
  enabledK8sAddonNames,
  k8sFailoverAddonWorkloads,
  k8sStandbyZeroedWorkloads,
  loadAddonStandby,
} from '../../../src/lib/services/standby-policy.js';
import { REPO_ROOT, readRepoFile, sourceFiles } from '../../_shared/source-files.js';
import { createTempDir } from '../../_shared/temp-dir.js';

/**
 * Add-on standby-declaration census. Every add-on under services/ declares
 * what it runs on an HA standby (`standby` in its manifest), and the
 * declaration must match what the add-on actually ships, so consumers read
 * the declaration instead of hand lists.
 */

const SERVICES = join(REPO_ROOT, 'services');
const SHARED_COMPOSE = new Set(['db', 'app', 'traefik']);
const WORKLOAD_KINDS = new Set(['Deployment', 'StatefulSet', 'DaemonSet']);

const addons = readdirSync(SERVICES, { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .sort();

const sorted = (xs: string[]) => [...xs].sort();

// Template placeholders ({{PROJECT_NAME}}) are not valid unquoted YAML.
const readYamlText = (path: string) => readFileSync(path, 'utf8').replace(/\{\{[^}]*\}\}/g, 'x');

function shippedComposeServices(name: string): string[] {
  const doc = loadYaml(readYamlText(join(SERVICES, name, 'compose', 'docker-compose.yml'))) as {
    services: Record<string, unknown>;
  };
  return Object.keys(doc.services).filter((s) => !SHARED_COMPOSE.has(s));
}

function shippedK8sWorkloads(name: string) {
  // Redis's k8s files are part of the template's base, not the add-on.
  const own = join(SERVICES, name, 'k8s');
  const dir = existsSync(own) ? own : join(REPO_ROOT, 'carbon', 'k8s', 'base', name);
  const kust = loadYaml(readYamlText(join(dir, 'kustomization.yaml'))) as { namespace?: string };
  const namespace = kust.namespace ?? 'carbon8';
  const out: { kind: string; name: string; namespace: string }[] = [];
  for (const f of readdirSync(dir).filter(
    (x) => x.endsWith('.yaml') && x !== 'kustomization.yaml',
  )) {
    for (const d of loadAll(readYamlText(join(dir, f))) as {
      kind?: string;
      metadata: { name: string };
    }[]) {
      if (d && WORKLOAD_KINDS.has(d.kind as string))
        out.push({ kind: d.kind as string, name: d.metadata.name, namespace });
    }
  }
  return out;
}

const key = (w: { kind: string; name: string; namespace: string }) =>
  `${w.namespace}/${w.kind}/${w.name}`;

describe('add-on standby declaration', () => {
  it('finds the add-ons', () => {
    expect(addons).toEqual(['observability', 'redis']);
  });

  for (const name of addons) {
    describe(name, () => {
      it('composeServices + composeSetup equal the compose services it ships', () => {
        const s = loadAddonStandby(name);
        const declared = [...s.composeServices, ...s.composeSetup];
        expect(new Set(declared).size).toBe(declared.length);
        expect(sorted(declared)).toEqual(sorted(shippedComposeServices(name)));
      });

      it('k8s equals the workloads it ships', () => {
        expect(sorted(loadAddonStandby(name).k8s.map(key))).toEqual(
          sorted(shippedK8sWorkloads(name).map(key)),
        );
      });
    });
  }
});

describe('loadAddonStandby', () => {
  it('throws on a missing add-on or missing standby', () => {
    expect(() => loadAddonStandby('nope')).toThrow(/nope/);
  });
});

describe('standby-policy helpers', () => {
  it('k8sFailoverAddonWorkloads keeps only carbon8-namespace entries', () => {
    expect(k8sFailoverAddonWorkloads(['observability', 'redis'])).toEqual([
      { kind: 'Deployment', name: 'redis', namespace: 'carbon8' },
    ]);
  });

  it('k8sStandbyZeroedWorkloads covers every add-on', () => {
    const names = k8sStandbyZeroedWorkloads(['observability', 'redis']).map((w) => w.name);
    expect(names).toEqual(['grafana', 'prometheus', 'loki', 'redis']);
  });

  it('enabledAddonNames follows services/index.json order and both config shapes', () => {
    expect(
      enabledAddonNames({ redis: true, services: { observability: true, bogus: true } }),
    ).toEqual(['observability', 'redis']);
    expect(enabledAddonNames({ services: { redis: false } })).toEqual([]);
    expect(enabledAddonNames({})).toEqual([]);
  });

  it('enabledK8sAddonNames reads k8s/base/<name>/kustomization.yaml', () => {
    const dir = createTempDir('vc-standby-');
    mkdirSync(join(dir, 'k8s', 'base', 'redis'), { recursive: true });
    writeFileSync(join(dir, 'k8s', 'base', 'redis', 'kustomization.yaml'), 'kind: Kustomization\n');
    mkdirSync(join(dir, 'k8s', 'base', 'observability'), { recursive: true });
    expect(enabledK8sAddonNames(dir)).toEqual(['redis']);
  });
});

/**
 * Source census: no hand-written add-on name lists in the deploy, failover
 * and scale code. Entries name the file, a line fragment and the reason.
 */
const SOURCE_ALLOWLIST: { file: string; contains: string; reason: string }[] = [
  {
    file: 'src/lib/deploy/k8s/k3s.js',
    contains: 'REDIS_URL (the built-in `redis` Service',
    reason: 'comment naming the redis ClusterIP Service, not a standby list',
  },
];

function censusFiles(): string[] {
  return [
    'src/failover.js',
    'src/scale.js',
    ...sourceFiles(join(REPO_ROOT, 'src/lib/deploy'), { exts: ['.js'], relativeTo: REPO_ROOT }),
  ].filter((f) => existsSync(join(REPO_ROOT, f)));
}

const LITERAL = /['"`]redis(-setup)?['"`]/;

describe('no hand-written add-on lists in deploy/failover/scale', () => {
  const hits: { file: string; line: string }[] = [];
  for (const file of censusFiles()) {
    for (const line of readRepoFile(file).split('\n')) {
      if (LITERAL.test(line)) hits.push({ file, line });
    }
  }
  const allowed = (h: { file: string; line: string }) =>
    SOURCE_ALLOWLIST.some((a) => a.file === h.file && h.line.includes(a.contains));

  it('every literal is allowlisted with a reason', () => {
    expect(hits.filter((h) => !allowed(h))).toEqual([]);
  });

  it('every allowlist entry still matches a line', () => {
    const stale = SOURCE_ALLOWLIST.filter(
      (a) => !hits.some((h) => h.file === a.file && h.line.includes(a.contains)),
    );
    expect(stale).toEqual([]);
  });
});
