/**
 * test.yml's shape, and the two workflows that read its runs: the required
 * checks stand for every shard, a nightly run is the Node floor job alone, and
 * neither a nightly nor a cancelled run can pass or block a release.
 * Why: docs/decisions/2026-12-23-pull-requests-merge-themselves-on-sharded-ci.md
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { load as loadYaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { readRepoFile } from '../../_shared/source-files.js';

type Step = { name?: string; run?: string; env?: Record<string, string> };
type Job = {
  name?: string;
  needs?: string;
  if?: string;
  strategy?: { 'fail-fast'?: boolean; matrix?: { shard?: number[] } };
  steps?: Step[];
};
type Workflow = {
  concurrency: { group: string; 'cancel-in-progress': unknown };
  jobs: Record<string, Job>;
};

const load = (file: string) => loadYaml(readRepoFile('.github', 'workflows', file)) as Workflow;
const { jobs, concurrency } = load('test.yml');

describe.each([
  ['unit', 'Unit Tests', 'pnpm test:unit'],
  ['integration', 'Integration Tests', 'pnpm test:integration'],
])('the %s tier', (id, checkName, command) => {
  const shardJob = `${id}-shard`;

  it('runs every shard to the end', () => {
    const { strategy, steps } = jobs[shardJob];
    expect(strategy?.['fail-fast']).toBe(false);
    const total = strategy?.matrix?.shard?.length;
    expect(strategy?.matrix?.shard).toEqual(Array.from({ length: total ?? 0 }, (_, i) => i + 1));
    expect(steps?.at(-1)?.run).toBe(`${command} --shard=\${{ matrix.shard }}/${total}`);
  });

  it('keeps its required check name on a job that runs whatever the shards did', () => {
    expect(jobs[id].name).toBe(checkName);
    expect(jobs[id].needs).toBe(shardJob);
    expect(jobs[id].if).toMatch(/^always\(\) && /);
    expect(jobs[id].steps?.[0].env).toEqual({ RESULT: `\${{ needs.${shardJob}.result }}` });
  });

  it.each([
    ['success', true],
    ['failure', false],
    ['cancelled', false],
    ['skipped', false],
    ['', false],
  ])('a shard result of "%s" passes the check: %s', (RESULT, passes) => {
    const script = jobs[id].steps?.[0].run ?? '';
    const { status } = spawnSync('bash', ['-e', '-c', script], { env: { ...process.env, RESULT } });
    expect(status === 0).toBe(passes);
  });
});

describe('when test.yml runs what', () => {
  it('a nightly run is engines-min alone, and a push to main skips it', () => {
    for (const [id, job] of Object.entries(jobs)) {
      if (id === 'engines-min') continue;
      expect(job.if, id).toMatch(/(^|&& )github\.event_name != 'schedule'$/);
    }
    const floor = jobs['engines-min'].if ?? '';
    expect(floor).toContain("github.event_name == 'schedule'");
    expect(floor).toContain("github.event_name == 'workflow_dispatch'");
    expect(floor).toContain("github.actor == 'dependabot[bot]'");
    expect(floor).not.toContain("'push'");
  });

  it('only the nightly run resolves packages from the live registry', () => {
    const setsIt = Object.entries(jobs).flatMap(([id, job]) =>
      (job.steps ?? []).flatMap((s) =>
        s.env?.REGISTRY_TESTS ? [[id, s.run, s.env.REGISTRY_TESTS]] : [],
      ),
    );
    expect(setsIt).toEqual([
      ['engines-min', 'pnpm test:integration', `\${{ github.event_name == 'schedule' }}`],
    ]);
    expect(readRepoFile('tests/integration/template/pnpm-overrides.test.ts')).toContain(
      "process.env.REGISTRY_TESTS === 'true'",
    );
  });

  it('a push cancels its own branch only; scheduled and dispatched runs stand alone', () => {
    expect(concurrency['cancel-in-progress']).toBe(true);
    expect(concurrency.group).toContain(
      "github.event.pull_request.number || (github.event_name == 'push' && github.ref) || github.run_id",
    );
  });
});

describe('what a test.yml run means to a release', () => {
  const guard = load('release.yml').jobs.release.steps?.find((s) =>
    s.name?.startsWith('Verify Test Suite'),
  )?.run;
  const filter = guard?.match(/--jq '([^']+)'/)?.[1] ?? '';
  /** The conclusion the guard reads, given a commit's runs newest first. */
  const verdict = (...runs: [event: string, conclusion: string | null][]) =>
    execFileSync('jq', ['-r', filter], {
      input: JSON.stringify({
        workflow_runs: runs.map(([event, conclusion]) => ({ event, conclusion })),
      }),
      encoding: 'utf-8',
    }).trim();

  it('counts a green push or dispatched run', () => {
    expect(verdict(['push', 'success'])).toBe('success');
    expect(verdict(['workflow_dispatch', 'success'], ['push', 'cancelled'])).toBe('success');
  });

  it('a nightly run neither passes nor hides the full run', () => {
    expect(verdict(['schedule', 'success'])).toBe('none');
    expect(verdict(['schedule', 'success'], ['push', 'failure'])).toBe('failure');
    expect(verdict(['schedule', 'failure'], ['push', 'success'])).toBe('success');
  });

  it('a cancelled, unfinished or absent run never passes', () => {
    expect(verdict(['push', 'cancelled'])).toBe('none');
    expect(verdict(['push', null], ['push', 'success'])).toBe('none');
    expect(verdict()).toBe('none');
  });
});

it('a nightly failure has its own issue, which a green push run does not close', () => {
  const script = load('ci-failure-issue.yml').jobs.report.steps?.[0].run ?? '';
  const titled = script.slice(script.indexOf('title='), script.indexOf('number='));
  const title = (WORKFLOW: string, EVENT: string) =>
    execFileSync('bash', ['-euc', `${titled}\necho "$title"`], {
      env: { ...process.env, WORKFLOW, EVENT },
      encoding: 'utf-8',
    }).trim();
  expect(title('Test Suite', 'push')).toBe('CI failing on main: Test Suite');
  expect(title('Test Suite', 'schedule')).toBe('CI failing on main: Test Suite (nightly)');
  expect(title('CodeQL', 'schedule')).toBe('CI failing on main: CodeQL');
});
