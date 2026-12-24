/**
 * Every Dependabot bump waits 7 days before it is proposed, and then for a
 * person: the workflow labels it and says why, and cannot merge. The step runs
 * here as CI runs it, with a stub `gh`.
 * Why: docs/decisions/2026-12-23-dependabot-bumps-wait-for-a-person.md
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { afterAll, describe, expect, it } from 'vitest';
import { readRepoFile } from '../../_shared/source-files.js';

type Step = {
  id?: string;
  name?: string;
  uses?: string;
  run?: string;
  'continue-on-error'?: boolean;
};
const text = readRepoFile('.github', 'workflows', 'dependabot-auto-merge.yml');
const workflow = loadYaml(text) as {
  on: Record<string, unknown>;
  permissions: unknown;
  jobs: Record<string, { if: string; permissions: Record<string, string>; steps: Step[] }>;
};
const job = workflow.jobs.hold;
const say = job.steps.at(-1) as Step;
const { updates } = loadYaml(readRepoFile('.github', 'dependabot.yml')) as {
  updates: {
    'package-ecosystem': string;
    directory?: string;
    directories?: string[];
    cooldown?: unknown;
  }[];
};

it('every Dependabot entry waits 7 days', () => {
  expect(updates.length).toBeGreaterThan(0);
  for (const u of updates) {
    expect(u.cooldown, u['package-ecosystem']).toEqual({ 'default-days': 7 });
  }
});

// Dependabot refuses to change a file under .github/ from any other ecosystem,
// so each of its updates there fails.
it('only the github-actions entries look inside .github', () => {
  const inside = updates
    .filter((u) => u['package-ecosystem'] !== 'github-actions')
    .flatMap((u) => u.directories ?? [u.directory ?? ''])
    .filter((dir) => dir.startsWith('/.github'));
  expect(inside).toEqual([]);
});

describe('what the workflow trusts', () => {
  it('needs Dependabot as author and this repository as head, not the actor', () => {
    expect(job.if.split(' && ')).toEqual([
      "github.event.pull_request.user.login == 'dependabot[bot]'",
      'github.event.pull_request.head.repo.full_name == github.repository',
      'github.event.pull_request.draft == false',
    ]);
  });

  it('runs on pull_request, checks nothing out, and puts no expression in a script', () => {
    expect(Object.keys(workflow.on)).toEqual(['pull_request']);
    for (const step of job.steps) {
      expect(step.uses ?? '').not.toContain('actions/checkout');
      expect(step.run ?? '', step.name).not.toContain('${{');
    }
  });

  it('cannot merge or approve: it may only label and comment', () => {
    expect(workflow.permissions).toEqual({});
    expect(Object.keys(workflow.jobs)).toEqual(['hold']);
    expect(job.permissions).toEqual({ 'pull-requests': 'write' });
    expect(text).not.toMatch(/gh pr (merge|review)/);
  });

  it('a failed metadata read still reaches the last step', () => {
    expect(job.steps.find((s) => s.id === 'meta')?.['continue-on-error']).toBe(true);
    expect(say).not.toHaveProperty('if');
  });
});

describe('the comment', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dependabot-hold-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // `gh pr comment <url> ... --body <text>`: the text is the last argument.
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/bash
case "$1 $2" in
  "api "*/commits) r=$COMMITS ;;
  "api "*/files) r=$FILES ;;
  "pr edit") echo "$*" >> "$OUT"; exit 0 ;;
  "pr comment") echo "\${@: -1}" >> "$OUT"; exit 0 ;;
  *) exit 0 ;;
esac
printf "%s" "$r"
[ -n "$r" ]
`,
  );
  chmodSync(join(dir, 'gh'), 0o755);

  const bot = {
    author: { login: 'dependabot[bot]' },
    commit: { verification: { verified: true } },
  };
  const file = (filename: string) => ({ filename, status: 'modified' });
  const dep = (level: string) => ({ updateType: level && `version-update:semver-${level}` });

  /** The label call and the comment for one pull request. A string is sent as it is. */
  const posted = (pr: { deps?: unknown; commits?: unknown; files?: unknown }) => {
    const raw = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
    const out = join(dir, 'output');
    writeFileSync(out, '');
    execFileSync('bash', ['-e', '-c', say.run ?? ''], {
      stdio: 'pipe',
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        OUT: out,
        REPO: 'o/r',
        PR_URL: 'https://github.test/o/r/pull/1',
        PR_API: 'repos/o/r/pulls/1',
        DEPS_JSON: raw(pr.deps ?? [dep('patch')]),
        COMMITS: raw(pr.commits ?? [bot]),
        FILES: raw(pr.files ?? [file('pnpm-lock.yaml')]),
      },
    });
    return readFileSync(out, 'utf-8');
  };
  const reasons = (pr: Parameters<typeof posted>[0]) =>
    posted(pr)
      .split('\n')
      .filter((l) => l.startsWith('- '));

  it('labels and holds even a signed patch bump', () => {
    const out = posted({});
    expect(out).toContain('--add-label needs-review');
    expect(out).toContain('This does not merge itself.');
    expect(reasons({})).toEqual([expect.stringContaining('beside secrets')]);
    expect(reasons({ deps: [dep('patch'), dep('minor')] })).toHaveLength(1);
  });

  it.each([
    'docker/lint-tools/Dockerfile',
    'services/observability/compose/docker-compose.yml',
    'carbon/docker-compose.override.yml',
    'carbon/k8s/base/redis/deployment.yaml',
  ])('names the nightly scan for the image bump in %s', (name) => {
    expect(posted({ files: [file(name)] })).toContain('image-scan.yml');
  });

  it.each([
    ['a major', { deps: [dep('major')] }, 'major version'],
    ['a group with one major', { deps: [dep('patch'), dep('major')] }, 'major version'],
    ['an unknown update size', { deps: [dep('patch'), dep('')] }, 'major version'],
    ['no metadata', { deps: '' }, 'major version'],
    ['unreadable metadata', { deps: 'not json' }, 'major version'],
    [
      "a maintainer's fix commit",
      { commits: [bot, { ...bot, author: { login: 'someone' } }] },
      'one signed commit',
    ],
    [
      'a commit with no GitHub author',
      { commits: [{ ...bot, author: null }] },
      'one signed commit',
    ],
    [
      'an unsigned commit',
      { commits: [{ ...bot, commit: { verification: { verified: false } } }] },
      'one signed commit',
    ],
    ['a failed commits read', { commits: '' }, 'one signed commit'],
  ])('says so for %s', (_, pr, reason) => {
    expect(reasons(pr)).toEqual([
      expect.stringContaining('beside secrets'),
      expect.stringContaining(reason),
    ]);
  });

  it('still posts when the files cannot be read', () => {
    expect(reasons({ files: '' })).toHaveLength(1);
    expect(reasons({ files: { message: 'Not Found' } })).toHaveLength(1);
  });
});
