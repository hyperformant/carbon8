/**
 * Which Dependabot bumps may merge themselves, and how long a release waits
 * before Dependabot proposes it. The decide step runs here as CI runs it, with
 * a stub `gh`.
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
  if?: string;
  uses?: string;
  run?: string;
  env?: Record<string, string>;
  'continue-on-error'?: boolean;
};
const workflow = loadYaml(readRepoFile('.github', 'workflows', 'dependabot-auto-merge.yml')) as {
  on: Record<string, unknown>;
  jobs: Record<string, { if: string; steps: Step[] }>;
};
const job = workflow.jobs['auto-merge'];
const decide = job.steps.find((s) => s.id === 'decide') as Step;
const merge = job.steps.find((s) => s.run?.includes('gh pr merge')) as Step;

it('every Dependabot entry waits 7 days', () => {
  const { updates } = loadYaml(readRepoFile('.github', 'dependabot.yml')) as {
    updates: { 'package-ecosystem': string; cooldown?: unknown }[];
  };
  expect(updates.length).toBeGreaterThan(0);
  for (const u of updates) {
    expect(u.cooldown, u['package-ecosystem']).toEqual({ 'default-days': 7 });
  }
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

  it('merges only on the decision, and only the commit it judged', () => {
    expect(merge.if).toBe("steps.decide.outputs.merge == 'true'");
    expect(merge.run).toContain('gh pr merge --squash --match-head-commit "$HEAD_SHA" "$PR_URL"');
    const meta = job.steps.find((s) => s.id === 'meta');
    expect(meta?.['continue-on-error'], 'a failed read must reach the hold step').toBe(true);
    expect(job.steps.at(-1)?.if).toBe("steps.decide.outputs.hold != ''");
  });
});

describe('the hold rule', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dependabot-decide-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(
    join(dir, 'gh'),
    '#!/bin/sh\ncase "$2" in */commits) r=$COMMITS ;; */files) r=$FILES ;; esac\n' +
      'printf "%s" "$r"\n[ -n "$r" ]\n',
  );
  chmodSync(join(dir, 'gh'), 0o755);

  const bot = {
    author: { login: 'dependabot[bot]' },
    commit: { verification: { verified: true } },
  };
  const file = (filename: string, status = 'modified') => ({ filename, status });
  const dep = (level: string) => ({ updateType: level && `version-update:semver-${level}` });
  /** The shipped list is empty, so these cases bring one of their own. */
  const SAFE = 'safe.lock';

  /** The step's outputs for one pull request. A string is sent as it is. */
  const outputs = (pr: { deps?: unknown; commits?: unknown; files?: unknown; safe?: string }) => {
    const raw = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v));
    const out = join(dir, 'output');
    writeFileSync(out, '');
    execFileSync('bash', ['-e', '-c', decide.run ?? ''], {
      stdio: 'pipe',
      env: {
        ...process.env,
        ...decide.env,
        SAFE_FILES: pr.safe ?? JSON.stringify([SAFE]),
        PATH: `${dir}:${process.env.PATH}`,
        GITHUB_OUTPUT: out,
        DEPS_JSON: raw(pr.deps ?? [dep('patch')]),
        COMMITS: raw(pr.commits ?? [bot]),
        FILES: raw(pr.files ?? [file(SAFE)]),
      },
    });
    return readFileSync(out, 'utf-8');
  };

  it('ships an empty safe list, so no bump merges itself', () => {
    expect(decide.env?.SAFE_FILES).toBe('[]');
    expect(outputs({ safe: '[]' })).toContain('not on the safe list');
  });

  it.each([
    '.github/lint-tools/Dockerfile',
    'services/observability/compose/docker-compose.yml',
    'carbon/docker-compose.override.yml',
    'carbon/k8s/base/redis/deployment.yaml',
  ])('names the nightly scan when it holds the image bump in %s', (name) => {
    expect(outputs({ files: [file(name)] })).toContain('image-scan.yml');
    expect(outputs({ files: [file('pnpm-lock.yaml')] })).not.toContain('image-scan.yml');
  });

  it('lets a patch or minor bump of a safe file merge', () => {
    expect(outputs({})).toBe('merge=true\n');
    expect(outputs({ deps: [dep('patch'), dep('minor')] })).toBe('merge=true\n');
  });

  it.each([
    ['root npm', 'pnpm-lock.yaml'],
    ['template npm', 'carbon/package-lock.json'],
    ['an action', '.github/workflows/release.yml'],
    ['an image', 'docker/node-runtime/Dockerfile'],
    ['a file no rule knows', 'something/new.lock'],
  ])('holds %s, alone or beside a safe file', (_, name) => {
    for (const files of [[file(name)], [file(SAFE), file(name)]]) {
      const out = outputs({ files });
      expect(out).toContain('beside secrets');
      expect(out).not.toContain('merge=true');
    }
  });

  it.each([
    ['a major', { deps: [dep('major')] }],
    ['a group with one major', { deps: [dep('patch'), dep('major')] }],
    ['an unknown update size', { deps: [dep('patch'), dep('')] }],
    ['no metadata', { deps: '' }],
    ['empty metadata', { deps: [] }],
    ['unreadable metadata', { deps: 'not json' }],
    ["a maintainer's fix commit", { commits: [bot, { ...bot, author: { login: 'someone' } }] }],
    ['a second Dependabot commit, which the metadata skips', { commits: [bot, bot] }],
    ['a commit with no GitHub author', { commits: [{ ...bot, author: null }] }],
    [
      'an unsigned commit',
      { commits: [{ ...bot, commit: { verification: { verified: false } } }] },
    ],
    ['a failed commits read', { commits: '' }],
    ['a failed files read', { files: '' }],
    ['an API error body', { files: { message: 'Not Found' } }],
    ['no files', { files: [] }],
    ['a file renamed onto a safe path', { files: [file(SAFE, 'renamed')] }],
  ])('holds %s', (_, pr) => {
    const out = outputs(pr);
    expect(out).toMatch(/^hold<<EOF\n(- .+\n)+EOF\n$/);
  });
});
