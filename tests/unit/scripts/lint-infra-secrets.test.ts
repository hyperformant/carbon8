import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gitScrubbedEnv } from '../../_shared/git-env.js';
import { REPO_ROOT } from '../../_shared/source-files.js';
import { createTempDir } from '../../_shared/temp-dir.js';

/**
 * The secret scan of `pnpm lint:infra` (scripts/lint-infra.sh), with a stub
 * docker in a repo and its linked worktree. gitleaks answers "no leaks found"
 * when git gives it nothing to read, which is what a worktree gave it: its
 * .git file names a directory the container did not have.
 */
describe('lint:infra secrets', () => {
  let dir: string;
  let main: string;
  let linked: string;

  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...args], {
      cwd,
      encoding: 'utf-8',
      env: gitScrubbedEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();

  /** Run the scan in `cwd`; the stub prints what gitleaks prints for `scanned` commits. */
  const scan = (cwd: string, scanned: number) =>
    spawnSync('bash', [join(REPO_ROOT, 'scripts/lint-infra.sh'), 'secrets'], {
      cwd,
      encoding: 'utf-8',
      env: {
        ...gitScrubbedEnv(),
        PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
        LINT_SECRETS_BASE: 'main',
        SCANNED: String(scanned),
      },
    });

  beforeEach(() => {
    dir = createTempDir('vc-lint-secrets-');
    main = join(dir, 'main');
    linked = join(dir, 'linked');
    mkdirSync(join(dir, 'bin'));
    mkdirSync(join(main, 'docker/lint-tools'), { recursive: true });
    writeFileSync(join(main, 'docker/lint-tools/Dockerfile'), 'FROM gitleaks:x AS gitleaks\n');
    const docker = join(dir, 'bin/docker');
    writeFileSync(
      docker,
      '#!/bin/sh\necho "args: $*"\necho "4:05AM INF $SCANNED commits scanned." >&2\necho "no leaks found" >&2\n',
    );
    chmodSync(docker, 0o755);
    git(dir, 'init', '-q', '-b', 'main', 'main');
    git(main, 'add', '.');
    git(main, 'commit', '-q', '-m', 'base');
    git(main, 'worktree', 'add', '-q', '-b', 'topic', linked);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const commit = (cwd: string) => {
    writeFileSync(join(cwd, 'new.txt'), 'x\n');
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-q', '-m', 'change');
  };

  it('gives the container the git directory a linked worktree points at', () => {
    commit(linked);
    const { status, stdout } = scan(linked, 1);
    const gitDir = git(linked, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    expect(stdout).toContain(`-v ${gitDir}:${gitDir}:ro`);
    expect(status).toBe(0);
  });

  it('mounts only the checkout when .git is inside it', () => {
    git(main, 'switch', '-q', '-c', 'other');
    commit(main);
    const { status, stdout } = scan(main, 1);
    expect(stdout.match(/ -v /g)).toHaveLength(1);
    expect(status).toBe(0);
  });

  it('fails when it read no commit although the branch has some', () => {
    commit(linked);
    const { status, stderr } = scan(linked, 0);
    expect(status).toBe(1);
    expect(stderr).toContain('read none of the 1 commits');
  });

  it('passes with nothing to read on a branch that adds nothing', () => {
    expect(scan(linked, 0).status).toBe(0);
  });

  it('fails when the base does not exist', () => {
    git(main, 'branch', '-m', 'main', 'trunk');
    expect(scan(linked, 0).status).toBe(1);
  });
});
