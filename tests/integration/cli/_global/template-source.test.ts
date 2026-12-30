/**
 * `up`, `down` and `reset` in the template's own source folder: carbon/ of a
 * checkout, where `pnpm dev` runs them. That folder is made here from the
 * template's real files, because it lacks two things a created project has:
 *
 * - `.carbon8.json`, which deploy, destroy and the other project commands
 *   require (not-in-project.test.ts).
 * - DB_IMAGE and DB_IMAGE_TAG in `.env`: dev-init writes neither, and
 *   carbon/docker-compose.yml requires both (`:?`). The three commands hand
 *   their child the pair (localComposeEnv), and so does up's
 *   `docker compose ps` probe.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DB_IMAGE, DB_IMAGE_TAG } from '../../../../src/lib/images.js';
import { REPO_ROOT } from '../../../_shared/source-files.js';
import { createTempDir } from '../../../_shared/temp-dir.js';
import { type ExecStubs, installExecStubs, runCli } from '../../_harness/index.js';

const RECORD = ['DB_IMAGE', 'DB_IMAGE_TAG'];
const RELEASE = { DB_IMAGE, DB_IMAGE_TAG };

describe("up, down and reset run in the template's own source folder", () => {
  let carbon: string;
  let stubs: ExecStubs;
  beforeEach(() => {
    carbon = createTempDir('template-source-');
    for (const name of ['package.json', 'docker-compose.yml', 'scripts']) {
      cpSync(join(REPO_ROOT, 'carbon', name), join(carbon, name), { recursive: true });
    }
    execFileSync(process.execPath, ['scripts/dev-init.js'], { cwd: carbon, stdio: 'pipe' });
    stubs = installExecStubs([
      { command: 'docker', respond: { stdout: '', exitCode: 0 }, recordEnv: RECORD },
      { command: 'npm', respond: { stdout: '', exitCode: 0 }, recordEnv: RECORD },
    ]);
  });
  afterEach(() => stubs.teardown());

  /** Runs the command, expects success, and returns the env its npm script got. */
  const envOf = (script: string, command: string, args: string[] = []) => {
    const r = runCli(command, args, {
      cwd: carbon,
      execStubs: stubs,
      timeoutMs: 30_000,
      env: { CARBON8_DB_IMAGE: '' },
    });
    expect(r.exitCode, `${r.stdout}\n${r.stderr}`).toBe(0);
    return stubs.callsTo('npm').find((c) => c.argv.includes(script))?.env;
  };

  it('it has no .carbon8.json, and its .env has no db image', () => {
    expect(existsSync(join(carbon, '.carbon8.json'))).toBe(false);
    expect(readFileSync(join(carbon, '.env'), 'utf-8')).not.toMatch(/^DB_IMAGE/m);
  });

  it('up: dev:start and the compose ps probe get the release pair', () => {
    expect(envOf('dev:start', 'up')).toEqual(RELEASE);
    const ps = stubs.callsTo('docker').find((c) => c.argv.join(' ') === 'compose ps --format json');
    expect(ps?.env).toEqual(RELEASE);
  });

  it('down: dev:stop gets the release pair', () => {
    expect(envOf('dev:stop', 'down')).toEqual(RELEASE);
  });

  it('reset: dev:reset gets the release pair', () => {
    expect(envOf('dev:reset', 'reset', ['-y'])).toEqual(RELEASE);
  });
});
