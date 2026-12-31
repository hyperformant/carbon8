/**
 * Every workflow, ours (.github/workflows) and the one every generated project
 * runs (carbon/.github/workflows), holds the CI rules of
 * docs/decisions/2026-12-23-bundled-services-supply-chain-and-ci.md: a
 * top-level `permissions`, no `pull_request_target`, a `workflow_run` job never
 * checks out the triggering run's code, every action pinned by full commit,
 * checkouts keep no git credentials, a workflow a pull request starts names
 * no secret but the run's own token, and (ours only) a job with credentials,
 * or one it waits for, restores no Actions cache, which any run on main can
 * write. The December 2026 preview-build campaign
 * broke each one of these somewhere; each ALLOWLIST entry says why it must.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { load as loadYaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { sourceFiles } from '../../_shared/source-files.js';

type Step = {
  uses?: string;
  with?: Record<string, unknown>;
  run?: string;
  'working-directory'?: string;
};
type Job = {
  uses?: string;
  needs?: string | string[];
  steps?: Step[];
  environment?: unknown;
  permissions?: Record<string, string> | string;
};
type Workflow = { on: Record<string, unknown>; permissions?: unknown; jobs: Record<string, Job> };

const DIRS = ['.github/workflows', 'carbon/.github/workflows'];
const FILES = DIRS.flatMap((dir) =>
  readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => `${dir}/${f}`),
);
const text = (file: string) => readFileSync(file, 'utf-8');
const read = (file: string) => loadYaml(text(file)) as Workflow;

/** `<file> <job> <checkout path>`: checkouts that must keep the token git pushes or fetches with. */
const KEEPS_CREDENTIALS: Record<string, string> = {
  '.github/workflows/release.yml release .':
    'semantic-release pushes the release commit and tag with the checkout token',
  '.github/workflows/version-channel.yml publish published':
    'pushes the lists to the channel branch, the one write the job exists for',
  '.github/workflows/version-channel.yml sign published':
    'pushes servers.txt to the channel branch; the job runs our own script and installs nothing',
  'carbon/.github/workflows/carbon8-build.yml deploy-branch .':
    "fetches main and the deploy branch from the project's repo, which may be private; it pushes with its deploy key",
};

/**
 * `<file> <job>`: the jobs that may ask GitHub for a signed statement of which
 * job they are. Whoever trusts that statement (Sigstore, npm, Anthropic) acts
 * for the job, so each one is here with what it is traded for.
 */
const ASKS_FOR_ITS_IDENTITY: Record<string, string> = {
  '.github/workflows/native-multiarch-image.yml merge': 'signs image attestations (Sigstore)',
  '.github/workflows/publish-db-image.yml publish-walg': 'calls the merge job above',
  '.github/workflows/publish-db-image.yml build-db': 'calls the merge job above',
  '.github/workflows/publish-db-image-dev.yml build-walg': 'calls the merge job above',
  '.github/workflows/publish-db-image-dev.yml build-db': 'calls the merge job above',
  '.github/workflows/publish-node-runtime-image.yml build-runtime': 'calls the merge job above',
  '.github/workflows/publish-images.yml publish': 'signs image attestations (Sigstore)',
  '.github/workflows/publish-images.yml publish-netprobe': 'signs image attestations (Sigstore)',
  '.github/workflows/release.yml release': 'publishes to npm with provenance and no npm token',
  '.github/workflows/scorecard.yml analysis': 'publishes the Scorecard result',
  '.github/workflows/version-channel.yml plan':
    'signs in to Claude for the security-fix question, under a rule that admits this workflow on main only',
};

/** `<file> <job>`: workflow_run checkouts of the triggering run's ref. None today. */
const CHECKS_OUT_TRIGGERING_RUN: Record<string, string> = {};

const checkouts = (wf: Workflow) =>
  Object.entries(wf.jobs).flatMap(([job, j]) =>
    (j.steps ?? [])
      .filter((s) => s.uses?.startsWith('actions/checkout@'))
      .map((s) => ({ job, step: s, path: String(s.with?.path ?? '.') })),
  );

/** Whether `job` holds a secret, or a token that can change something. */
const holdsCredentials = (wf: Workflow, job: Job) => {
  const scopes = job.permissions ?? wf.permissions ?? 'write-all';
  // security-events only uploads scan results: it cannot publish or merge.
  const writes =
    typeof scopes === 'string'
      ? scopes === 'write-all'
      : Object.entries(scopes).some(([k, v]) => v === 'write' && k !== 'security-events');
  const names = [...JSON.stringify(job).matchAll(/\bsecrets\.(\w+)/g)].map((m) => m[1]);
  return writes || 'environment' in job || names.some((s) => s !== 'GITHUB_TOKEN');
};

/** Why `step` can restore an Actions cache, or undefined when it cannot. */
const restoresCache = ({ uses = '', with: input = {} }: Step): string | undefined => {
  const action = uses.split('@')[0];
  if (/^actions\/cache(\/|$)/.test(action)) return 'actions/cache';
  if (action === 'actions/setup-node') {
    if (input.cache) return 'setup-node `cache`';
    if (input['package-manager-cache'] !== false) return 'set `package-manager-cache: false`';
  }
  if (action === 'pnpm/action-setup' && input.cache) return 'pnpm/action-setup `cache`';
  // Downloaded, not the runner's own: it goes through the Actions cache.
  if (action === 'docker/setup-buildx-action' && input.version && input['cache-binary'] !== false) {
    return 'setup-buildx `version`';
  }
  if (action === 'docker/setup-qemu-action' && input['cache-image'] !== false) return 'setup-qemu';
  if (/type=gha/.test(String(input['cache-from'] ?? ''))) return '`cache-from: type=gha`';
  return undefined;
};

/**
 * The jobs with credentials, and every job one of them waits for: their
 * results and outputs decide what it publishes. A job that calls another
 * workflow brings that workflow's jobs.
 */
const trustedJobs = () => {
  const found = new Map<string, Job>();
  const add = (file: string, wf: Workflow, id: string) => {
    const name = `${file.slice('.github/workflows/'.length)} ${id}`;
    if (found.has(name)) return;
    const job = wf.jobs[id];
    found.set(name, job);
    for (const need of [job.needs ?? []].flat()) add(file, wf, need);
    if (job.uses?.startsWith('./')) {
      const called = job.uses.slice(2);
      const callee = read(called);
      for (const inner of Object.keys(callee.jobs)) add(called, callee, inner);
    }
  };
  for (const file of FILES.filter((f) => f.startsWith('.github/'))) {
    const wf = read(file);
    for (const [id, job] of Object.entries(wf.jobs))
      if (holdsCredentials(wf, job)) add(file, wf, id);
  }
  return [...found].map(([name, job]) => ({ name, job }));
};

describe('a job with credentials, or one it waits for, restores no Actions cache', () => {
  const jobs = trustedJobs();

  it('finds the jobs that hold them', () => {
    expect(jobs.map((j) => j.name)).toEqual(
      expect.arrayContaining([
        'release.yml release',
        'e2e-residue-audit.yml audit',
        'e2e-us-perf.yml matrix',
        'walg-bucket-check.yml check',
        'e2e-us-perf.yml publish-perf',
        'version-channel.yml publish',
        'version-channel.yml plan',
        'version-channel.yml k3s-smoke',
        'docker-newest.yml newest-docker',
      ]),
    );
  });

  it.each(jobs)('$name', ({ job }) => {
    expect((job.steps ?? []).map(restoresCache).filter(Boolean)).toEqual([]);
  });

  it.each<[string, Step, boolean]>([
    ['setup-node with a cache', { uses: 'actions/setup-node@x', with: { cache: 'pnpm' } }, true],
    ['setup-node left to decide', { uses: 'actions/setup-node@x' }, true],
    [
      'setup-node told not to',
      { uses: 'actions/setup-node@x', with: { 'package-manager-cache': false } },
      false,
    ],
    ['pnpm by default', { uses: 'pnpm/action-setup@x' }, false],
    ['pnpm with its cache', { uses: 'pnpm/action-setup@x', with: { cache: true } }, true],
    ['actions/cache/restore', { uses: 'actions/cache/restore@x' }, true],
    ["the runner's own buildx", { uses: 'docker/setup-buildx-action@x' }, false],
    ['a build from the GitHub cache', { uses: 'b@x', with: { 'cache-from': 'type=gha' } }, true],
  ])('reads %s', (_, step, restores) => {
    expect(restoresCache(step) !== undefined).toBe(restores);
  });
});

describe('workflow hardening census', () => {
  it('finds both directories', () => {
    expect(FILES.some((f) => f.startsWith('.github/'))).toBe(true);
    expect(FILES).toContain('carbon/.github/workflows/carbon8-build.yml');
  });

  for (const file of FILES) {
    describe(file, () => {
      const wf = read(file);

      it('sets top-level permissions', () => {
        expect(wf.permissions, 'add `permissions: {}` or the least it needs').toBeDefined();
      });

      it('has no pull_request_target trigger', () => {
        expect(Object.keys(wf.on)).not.toContain('pull_request_target');
      });

      it('pins every action by full commit', () => {
        const refs = Object.values(wf.jobs).flatMap((j) => [
          ...(j.uses ? [j.uses] : []),
          ...(j.steps ?? []).flatMap((s) => (s.uses ? [s.uses] : [])),
        ]);
        for (const ref of refs) {
          if (ref.startsWith('./')) continue;
          if (ref.startsWith('docker://')) expect(ref).toMatch(/@sha256:[a-f0-9]{64}$/);
          else expect(ref, `${ref}: pin it as owner/repo@<sha> # vX`).toMatch(/@[a-f0-9]{40}$/);
        }
      });

      it('checks out without persisting credentials', () => {
        for (const { job, step, path } of checkouts(wf)) {
          const key = `${file} ${job} ${path}`;
          if (key in KEEPS_CREDENTIALS) {
            expect(step.with?.['persist-credentials'], key).toBeUndefined();
            continue;
          }
          expect(step.with?.['persist-credentials'], `${key}: set persist-credentials: false`).toBe(
            false,
          );
        }
      });

      if ('workflow_run' in wf.on) {
        it("never checks out the triggering run's code", () => {
          for (const { job, step } of checkouts(wf)) {
            const target = `${step.with?.ref ?? ''} ${step.with?.repository ?? ''}`;
            if (`${file} ${job}` in CHECKS_OUT_TRIGGERING_RUN) continue;
            expect(target, `${file} ${job}`).not.toMatch(/workflow_run|head_sha|head_branch/);
          }
        });
      }

      if ('pull_request' in wf.on) {
        it('names no secret but the run token, since a pull request starts it', () => {
          const used = text(file)
            .split('\n')
            .filter((l) => !/^\s*#/.test(l))
            .flatMap((l) => [...l.matchAll(/\bsecrets\.(\w+)|secrets:\s*inherit/g)])
            .map((m) => m[1] ?? 'inherit');
          expect(used.filter((s) => s !== 'GITHUB_TOKEN')).toEqual([]);
        });
      }
    });
  }

  // A checkout that keeps no credentials leaves a plain `git push` without a login.
  it('every push has a login: a checkout that keeps one, or gh for the push alone', () => {
    const steps = FILES.flatMap((file) =>
      Object.entries(read(file).jobs).flatMap(([job, j]) =>
        (j.steps ?? [])
          .filter((s) => /\bgit push\b/.test(s.run ?? ''))
          .map((s) => `${file} ${job} ${s['working-directory'] ?? '.'}`),
      ),
    );
    expect(steps.filter((key) => !(key in KEEPS_CREDENTIALS))).toEqual([]);

    const pushing = sourceFiles(['scripts', 'tests/e2e'], { exts: ['.js', '.mjs', '.ts'] }).filter(
      (f) => /'git',\s*\[[^\]]*'push'/.test(text(f)),
    );
    expect(pushing).toContain('tests/e2e/metrics/publish-perf-pr.ts');
    for (const f of pushing) expect(text(f), f).toContain('gh auth git-credential');
  });

  it('only the listed jobs may ask GitHub who they are, and no workflow lets every job', () => {
    const asking = FILES.flatMap((file) => {
      const wf = read(file);
      // read-all and an absent block grant none; write-all would grant it to every job.
      const scopes = (given: unknown) =>
        given === 'write-all' ? { 'id-token': 'write' } : typeof given === 'object' ? given : {};
      expect(scopes(wf.permissions), `${file}: grant id-token per job`).not.toHaveProperty(
        'id-token',
      );
      return Object.entries(wf.jobs)
        .filter(([, job]) => 'id-token' in ((scopes(job.permissions) ?? {}) as object))
        .map(([id]) => `${file} ${id}`);
    });
    expect(asking.sort()).toEqual(Object.keys(ASKS_FOR_ITS_IDENTITY).sort());
  });

  // Claude is reached as the job (the plan entry above), never with a key a
  // workflow could print, a fork could ask for, or a person must rotate.
  it('no workflow holds an Anthropic key', () => {
    for (const file of FILES) {
      expect(text(file), file).not.toMatch(/ANTHROPIC_(API_KEY|AUTH_TOKEN)/);
    }
  });

  it('lists only checkouts that exist', () => {
    const all = new Set(
      FILES.flatMap((f) => checkouts(read(f)).map((c) => `${f} ${c.job} ${c.path}`)),
    );
    for (const key of Object.keys(KEEPS_CREDENTIALS)) expect(all, key).toContain(key);
  });
});
