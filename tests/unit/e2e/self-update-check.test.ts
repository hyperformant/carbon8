import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createTempDir } from '../../_shared/temp-dir.js';
import {
  checkSelfUpdate,
  parseSelfUpdateProbe,
  selfUpdateProbe,
  selfUpdateProblem,
} from '../../e2e/checks/self-update.js';

const ref = (v: string, c = 'a') => `ghcr.io/hyperformant/traefik:${v}@sha256:${c.repeat(64)}`;
const base = {
  mode: 'compose' as const,
  projectName: 'demo',
  ip: '1.1.1.1',
  sshKeyPath: '/k',
  keys: ['a key'],
};

/** What the probe prints on a server whose updater took the patch. */
const moved = (over: Record<string, string | null> = {}) => {
  const lines: Record<string, string | null> = {
    TIMER_ENABLED: 'enabled',
    TIMER_ACTIVE: 'active',
    WAS: ref('v3.8.3'),
    LOWER: ref('v3.8.0'),
    LOWERED_EXIT: '0',
    LOWERED_HEALTHY: '1',
    LOWERED_IMAGE: ref('v3.8.0'),
    STARTED_BEFORE: '2026-12-27T20:00:00Z',
    RUN_EXIT: '0',
    NOW: ref('v3.8.3'),
    IMAGE: ref('v3.8.3'),
    STARTED_AFTER: '2026-12-27T20:00:40Z',
    HISTORY: `2026-12-27T20:00:55Z updated traefik ${ref('v3.8.3')}`,
    HEALTHY: '1',
    LOG: '[self-update] traefik: updated',
    ...over,
  };
  return Object.entries(lines)
    .filter(([, v]) => v !== null)
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
};

describe('self_update: what the probe must show', () => {
  it('passes on a server that moved from the lower patch to the listed one', () => {
    expect(selfUpdateProblem(moved())).toBeNull();
  });
  it('passes when the list held a newer patch than the deploy wrote', () => {
    const out = moved({
      NOW: ref('v3.8.4', 'b'),
      IMAGE: ref('v3.8.4', 'b'),
      HISTORY: `2026-12-27T20:00:55Z updated traefik ${ref('v3.8.4', 'b')}`,
    });
    expect(selfUpdateProblem(out)).toBeNull();
  });
  it.each([
    [{ TIMER_ENABLED: 'disabled' }, /timer is not enabled \(disabled\)/],
    [{ TIMER_ENABLED: null }, /timer is not enabled \(no answer\)/],
    [{ TIMER_ACTIVE: 'inactive' }, /timer is not waiting/],
    [{ WAS: 'traefik:v3.8.3' }, /not a channel reference/],
    [{ RUN_EXIT: '1' }, /run exited 1/],
    [{ RUN_EXIT: null }, /run exited with no answer/],
    [{ NOW: ref('v3.8.0'), IMAGE: ref('v3.8.0') }, /below/],
    [{ NOW: ref('v3.7.9'), IMAGE: ref('v3.7.9') }, /below/],
    [{ IMAGE: ref('v3.8.0') }, /Traefik runs .*v3\.8\.0/],
    [{ HEALTHY: null }, /does not answer through Traefik/],
    [{ LOWERED_IMAGE: ref('v3.8.3') }, /could not start Traefik under the lower patch/],
    [{ LOWERED_HEALTHY: null }, /could not start Traefik under the lower patch/],
    [{ PUT_BACK: '1' }, /left the lower patch/],
    [{ STARTED_AFTER: '2026-12-27T20:00:00Z' }, /did not start a new Traefik container/],
    [{ HISTORY: '' }, /history does not record the move \(no new line\)/],
    [{ HISTORY: `2026-12-27T20:00:55Z went-back traefik ${ref('v3.8.3')}` }, /history does not/],
  ])('fails on %j', (over, reason) => {
    expect(selfUpdateProblem(moved(over))).toMatch(reason);
  });
  it('a .0 patch has nothing below it: a clean run with the timer set is the proof', () => {
    const zero = ref('v3.9.0');
    const out = moved({
      WAS: zero,
      LOWER: zero,
      NOW: zero,
      IMAGE: zero,
      LOWERED_EXIT: null,
      LOWERED_HEALTHY: null,
      LOWERED_IMAGE: null,
      STARTED_AFTER: '2026-12-27T20:00:00Z',
      HISTORY: '',
    });
    expect(selfUpdateProblem(out)).toBeNull();
    expect(selfUpdateProblem(out.replace('RUN_EXIT=0', 'RUN_EXIT=1'))).toMatch(/exited 1/);
  });
  it('keeps the log lines in order and ignores anything that is not KEY=value', () => {
    const { values, log } = parseSelfUpdateProbe('noise\nLOG=one = 1\nA_B=x=y\nlower=no\nLOG=two');
    expect(values).toEqual({ A_B: 'x=y' });
    expect(log).toEqual(['one = 1', 'two']);
  });
});

describe('self_update: the check', () => {
  it('skips off compose, and while the CLI ships no key', async () => {
    const run = vi.fn();
    expect((await checkSelfUpdate({ ...base, mode: 'k8s', run })).status).toBe('skip');
    expect((await checkSelfUpdate({ ...base, keys: [], run })).status).toBe('skip');
    expect(run).not.toHaveBeenCalled();
  });
  it('fails, without trying, on a compose server it has no handle for', async () => {
    const run = vi.fn();
    expect((await checkSelfUpdate({ ...base, ip: null, run })).status).toBe('fail');
    expect((await checkSelfUpdate({ ...base, sshKeyPath: null, run })).status).toBe('fail');
    expect(run).not.toHaveBeenCalled();
  });
  it('passes on a server that moved, and runs one probe in the project directory', async () => {
    const run = vi.fn(async () => ({ ok: true, output: moved() }));
    const r = await checkSelfUpdate({ ...base, run });
    expect(r.status).toBe('pass');
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]).toEqual(['1.1.1.1', selfUpdateProbe('demo')]);
    expect(selfUpdateProbe('demo')).toMatch(/^cd '\/opt\/demo' \|\| exit 1\n/);
  });
  it('fails with what the updater said', async () => {
    const out = moved({ PUT_BACK: '1', LOG: '[self-update] the list is not reachable' });
    const r = await checkSelfUpdate({ ...base, run: async () => ({ ok: true, output: out }) });
    expect(r.status).toBe('fail');
    expect(r.errorMessage).toBe(
      'the updater left the lower patch in .env. The updater said: [self-update] the list is not reachable',
    );
  });
  it('fails when the probe did not run, and on an empty answer', async () => {
    const dead = await checkSelfUpdate({
      ...base,
      run: async () => ({ ok: false, output: '', error: '[ssh-transport] timed out' }),
    });
    expect(dead.errorMessage).toMatch(/probe did not run: \[ssh-transport\] timed out/);
    const empty = await checkSelfUpdate({ ...base, run: async () => ({ ok: true, output: '' }) });
    expect(empty.status).toBe('fail');
  });
});

describe('self_update: the probe, run against a stub server', () => {
  const WAS = ref('v3.8.3');
  /** Run the probe with the project and state directories moved, and every server tool stubbed. */
  function probe(updater: string) {
    const root = createTempDir('self-update-probe-');
    const dir = join(root, 'opt');
    const state = join(root, 'state');
    const bin = join(root, 'bin');
    for (const d of [dir, state, bin]) mkdirSync(d);
    writeFileSync(join(dir, '.env'), `DOMAIN=app.example.com\nTRAEFIK_IMAGE=${WAS}\n`);
    writeFileSync(join(root, 'image'), WAS);
    writeFileSync(join(root, 'started'), '1');
    // The container: its image is what compose resolved at the last `up`.
    writeFileSync(
      join(dir, 'vc-compose'),
      `case "$1" in ps) echo cid ;; up)
  echo "\${TRAEFIK_IMAGE:-$(sed -n 's/^TRAEFIK_IMAGE=//p' .env)}" > ${root}/image.new
  if ! cmp -s ${root}/image.new ${root}/image; then mv ${root}/image.new ${root}/image; echo "$(( $(cat ${root}/started) + 1 ))" > ${root}/started; fi ;;
esac\n`,
    );
    const stub = (name: string, body: string) => {
      writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    stub(
      'docker',
      `case "$3" in *StartedAt*) cat ${root}/started ;; *Config.Image*) cat ${root}/image ;; esac`,
    );
    stub('curl', 'printf 200');
    stub('journalctl', 'echo "[self-update] ran"');
    stub(
      'systemctl',
      `case "$1" in is-enabled) echo enabled ;; is-active) echo active ;; start) cd ${dir} && { ${updater}; } ;; esac`,
    );
    const script = selfUpdateProbe('demo')
      .replaceAll('/opt/demo', dir)
      .replaceAll('/var/lib/carbon8/self-update', state);
    const r = spawnSync('bash', ['-c', script], {
      encoding: 'utf-8',
      env: { PATH: `${bin}:${process.env.PATH}` },
    });
    expect(r.status, r.stderr).toBe(0);
    return { out: r.stdout, env: readFileSync(join(dir, '.env'), 'utf-8') };
  }
  /** What the shipped updater does on a move: the new image, then .env, then the history. */
  const MOVES = [
    `TRAEFIK_IMAGE=${WAS} sh vc-compose up -d --no-deps traefik`,
    `sed -i "s|^TRAEFIK_IMAGE=.*|TRAEFIK_IMAGE=${WAS}|" .env`,
    `echo "2026-12-27T20:00:55Z updated traefik ${WAS}" >> ../state/history`,
  ].join(' && ');

  it('reads a server whose updater moved as a pass, and leaves .env on the listed patch', () => {
    const { out, env } = probe(MOVES);
    expect(selfUpdateProblem(out), out).toBeNull();
    const { values, log } = parseSelfUpdateProbe(out);
    expect(values.LOWER).toBe(ref('v3.8.0'));
    expect(values.LOWERED_IMAGE).toBe(ref('v3.8.0'));
    expect([values.STARTED_BEFORE, values.STARTED_AFTER]).toEqual(['2', '3']);
    expect(log).toEqual(['[self-update] ran']);
    expect(env).toContain(`TRAEFIK_IMAGE=${WAS}\n`);
  });
  it('reads an updater that did nothing as a failure, and puts .env and Traefik back', () => {
    const { out, env } = probe('true');
    expect(selfUpdateProblem(out)).toMatch(/\.env names .*v3\.8\.0.* below/);
    expect(parseSelfUpdateProbe(out).values.PUT_BACK).toBe('1');
    expect(env).toContain(`TRAEFIK_IMAGE=${WAS}\n`);
  });
  it('reads an updater that failed as a failure', () => {
    expect(selfUpdateProblem(probe('exit 1').out)).toMatch(/run exited 1/);
  });
});
