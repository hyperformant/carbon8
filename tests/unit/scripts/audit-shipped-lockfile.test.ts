import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { afterAll, describe, expect, it } from 'vitest';
import { blockingAdvisories, judge, NO_FIX_YET } from '../../../scripts/audit-shipped-lockfile.mjs';
import { gitScrubbedEnv } from '../../_shared/git-env.js';
import { REPO_ROOT, readRepoFile } from '../../_shared/source-files.js';
import { cleanupAllTempDirs, createTempDir } from '../../_shared/temp-dir.js';

const SCRIPT = 'scripts/audit-shipped-lockfile.mjs';
afterAll(() => cleanupAllTempDirs());

// The shape `npm audit --json` gives: the advisory sits on the package it is
// against, and every dependent repeats the package name as a string.
const via = (over: Record<string, unknown> = {}) => ({
  source: 1,
  name: 'picomatch',
  title: 'ReDoS',
  url: 'https://github.com/advisories/GHSA-fc5q-39xc-vjpf',
  severity: 'high',
  range: '<=4.0.7',
  ...over,
});
const report = (...vias: unknown[]) => ({
  vulnerabilities: {
    picomatch: { via: vias },
    vite: { via: ['picomatch'] },
    vitest: { via: ['picomatch', 'vite'] },
  },
});
const entry = {
  advisory: 'GHSA-fc5q-39xc-vjpf',
  package: 'picomatch',
  newestRelease: '4.0.7',
  added: '2026-11-17',
};

describe('blockingAdvisories', () => {
  it('reports an advisory once, however many packages depend on it', () => {
    expect(blockingAdvisories(report(via()))).toEqual([
      expect.objectContaining({ advisory: 'GHSA-fc5q-39xc-vjpf', package: 'picomatch' }),
    ]);
  });

  it('leaves out moderate and low', () => {
    expect(
      blockingAdvisories(report(via({ severity: 'moderate' }), via({ severity: 'low' }))),
    ).toEqual([]);
  });

  it('keeps critical', () => {
    expect(blockingAdvisories(report(via({ severity: 'critical' })))).toHaveLength(1);
  });
});

describe('judge', () => {
  const advisories = blockingAdvisories(report(via()));

  it('fails on a high advisory nobody listed', () => {
    const { failures, waived } = judge({
      advisories,
      noFixYet: [],
      newestReleaseOf: () => '4.0.7',
    });
    expect(failures).toHaveLength(1);
    expect(waived).toEqual([]);
  });

  it('reports a listed advisory without failing while no newer release exists', () => {
    const { failures, waived } = judge({
      advisories,
      noFixYet: [entry],
      newestReleaseOf: () => '4.0.7',
    });
    expect(failures).toEqual([]);
    expect(waived).toHaveLength(1);
  });

  it('fails again the day a newer release is published', () => {
    const { failures } = judge({
      advisories,
      noFixYet: [entry],
      newestReleaseOf: () => '4.0.8',
    });
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('4.0.8 is out');
  });

  it('does not let an entry cover a different advisory against the same package', () => {
    const other = blockingAdvisories(
      report(via({ url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc' })),
    );
    const { failures } = judge({
      advisories: other,
      noFixYet: [entry],
      newestReleaseOf: () => '4.0.7',
    });
    // The new advisory fails, and the entry that matched nothing fails too.
    expect(failures).toHaveLength(2);
  });

  it('fails on an entry the audit no longer reports', () => {
    const { failures } = judge({
      advisories: [],
      noFixYet: [entry],
      newestReleaseOf: () => '4.0.7',
    });
    expect(failures).toEqual([expect.stringContaining('delete the entry')]);
  });
});

describe('the script itself', () => {
  /** Its exit code when `npm audit --json` prints `report`. */
  const exitFor = (report: string) => {
    const dir = createTempDir('audit-npm-');
    writeFileSync(join(dir, 'npm'), `#!/bin/sh\nprintf '%s' "$REPORT"\nexit 1\n`);
    chmodSync(join(dir, 'npm'), 0o755);
    return spawnSync(process.execPath, [join(REPO_ROOT, SCRIPT)], {
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, REPORT: report },
    }).status;
  };

  it('passes a report with nothing in it, and fails one it cannot read', () => {
    expect(exitFor('{"vulnerabilities":{}}')).toBe(0);
    // What npm prints when the registry is down, and when it says nothing.
    expect(exitFor('{"message":"connect ECONNREFUSED","error":{"summary":""}}')).toBe(2);
    expect(exitFor('{}')).toBe(2);
    expect(exitFor('')).toBe(2);
  });
});

type Step = {
  id?: string;
  name?: string;
  if?: string;
  run?: string;
  with?: Record<string, unknown>;
  'working-directory'?: string;
  'continue-on-error'?: unknown;
};
const stepsOf = (file: string, job: string) =>
  (
    loadYaml(readRepoFile('.github', 'workflows', file)) as {
      jobs: Record<string, { steps: Step[] }>;
    }
  ).jobs[job].steps;
const AUDIT = `node ../${SCRIPT}`;

describe('on a pull request', () => {
  const steps = stepsOf('test.yml', 'template');
  const scope = steps.find((s) => s.id === 'audit-scope');

  it('is audited unless the diff says it changes nothing the audit reads', () => {
    const audit = steps.find((s) => s.run === AUDIT);
    expect(audit?.if).toBe(
      "github.event_name == 'pull_request' && steps.audit-scope.outputs.skip != 'true'",
    );
    expect(audit).not.toHaveProperty('continue-on-error');
    expect(scope?.if).toBe("github.event_name == 'pull_request'");
    // The base has to be in the clone, or every pull request is audited.
    expect(steps[0].with?.['fetch-depth']).toBe(2);
  });

  /** A repo whose HEAD merges a branch into main, which has moved on in `onMain`. */
  const merged = (
    change: (dir: string, git: (...a: string[]) => void) => void,
    onMain = 'other.md',
  ) => {
    const dir = createTempDir('audit-scope-');
    const git = (...args: string[]) => {
      // No background maintenance: it can write to .git/objects after a test removed it.
      const quiet = ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false'];
      const who = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
      execFileSync('git', [...quiet, ...who, ...args], {
        cwd: dir,
        env: gitScrubbedEnv({ isolateConfig: true }),
        stdio: 'pipe',
      });
    };
    git('init', '-q', '-b', 'main');
    mkdirSync(join(dir, 'carbon'));
    for (const f of ['carbon/package-lock.json', 'carbon/.npmrc', 'README.md']) {
      writeFileSync(join(dir, f), `${f}\n`);
    }
    git('add', '.');
    git('commit', '-qm', 'base');
    git('checkout', '-qb', 'pr');
    change(dir, git);
    git('add', '-A');
    git('commit', '-qm', 'change');
    git('checkout', '-q', 'main');
    writeFileSync(join(dir, onMain), 'moved on main\n');
    git('add', '.');
    git('commit', '-qm', 'main moves');
    git('merge', '-q', '--no-ff', '-m', 'merge', 'pr');
    return { dir, git };
  };
  const skips = ({ dir }: { dir: string }) => {
    const out = join(dir, '.git', 'output');
    writeFileSync(out, '');
    execFileSync('bash', ['-e', '-c', scope?.run ?? 'exit 1'], {
      cwd: dir,
      env: { ...gitScrubbedEnv({ isolateConfig: true }), GITHUB_OUTPUT: out },
      stdio: 'pipe',
    });
    return readFileSync(out, 'utf-8') === 'skip=true\n';
  };
  const write = (path: string) => (dir: string) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), 'changed\n');
  };

  it('skips a change to anything else, whatever main did meanwhile', () => {
    expect(skips(merged(write('README.md')))).toBe(true);
    expect(skips(merged(write('README.md'), 'carbon/package-lock.json'))).toBe(true);
  });

  it.each(['carbon/package.json', 'carbon/package-lock.json', 'carbon/.npmrc', SCRIPT])(
    'audits a change to %s',
    (path) => expect(skips(merged(write(path)))).toBe(false),
  );

  it('audits a rename away and a delete', () => {
    expect(skips(merged((_, git) => git('mv', 'carbon/.npmrc', 'moved')))).toBe(false);
    expect(skips(merged((_, git) => git('rm', '-q', 'carbon/.npmrc')))).toBe(false);
  });

  it('audits when the change cannot be read', () => {
    const plain = merged(write('README.md'));
    plain.git('checkout', '-q', 'pr');
    expect(skips(plain), 'HEAD is not a merge').toBe(false);
    const shallow = merged(write('README.md'));
    rmSync(join(shallow.dir, '.git', 'objects'), { recursive: true });
    mkdirSync(join(shallow.dir, '.git', 'objects'));
    expect(skips(shallow), 'the commits are missing').toBe(false);
  });
});

describe('nightly and before a release', () => {
  it('runs both audits every night', () => {
    expect(stepsOf('dependency-audit.yml', 'template').at(-1)?.run).toBe(AUDIT);
    expect(stepsOf('dependency-audit.yml', 'cli').at(-1)?.run).toBe(
      'pnpm audit --audit-level high',
    );
  });

  it('runs both, unconditionally, before the release installs or publishes anything', () => {
    const steps = stepsOf('release.yml', 'release');
    const at = (run: string) => steps.findIndex((s) => s.run === run);
    const install = at('pnpm install');
    expect(install).toBeGreaterThan(-1);
    expect(at('pnpm exec semantic-release')).toBeGreaterThan(install);
    for (const run of ['pnpm audit --audit-level high', AUDIT]) {
      expect(at(run), run).toBeGreaterThan(-1);
      expect(at(run), run).toBeLessThan(install);
      expect(steps[at(run)], run).not.toHaveProperty('if');
      expect(steps[at(run)], run).not.toHaveProperty('continue-on-error');
    }
    expect(steps[at(AUDIT)]['working-directory']).toBe('carbon');
  });

  it('never runs a bare npm audit, which has no list of advisories with no fix', () => {
    for (const file of ['test.yml', 'release.yml', 'dependency-audit.yml']) {
      expect(readRepoFile('.github', 'workflows', file)).not.toMatch(/^\s*run: npm audit\b/m);
    }
  });
});

describe('the list of advisories with no fix', () => {
  it('every entry is complete and dated', () => {
    for (const e of NO_FIX_YET) {
      expect(e.advisory).toMatch(/^GHSA(-[a-z0-9]{4}){3}$/);
      expect(e.package).toBeTruthy();
      expect(e.newestRelease).toMatch(/^\d+\.\d+\.\d+/);
      expect(e.added).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
