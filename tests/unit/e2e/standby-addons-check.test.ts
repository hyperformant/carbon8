/**
 * Add-on e2e checks: the lists read from the standby declarations, and
 * skip-when-nothing-is-enabled (no SSH is involved, the remote is injected).
 */
import { describe, expect, it } from 'vitest';
import { withBuiltInRedis } from '../../e2e/checks/feature-redis.js';
import type { RemoteRun } from '../../e2e/checks/ha-integrity.js';
import {
  checkPromotedAddonsReady,
  enabledAddons,
  parseReadyDeployments,
} from '../../e2e/checks/standby-addons.js';

const KEY = '/tmp/key';
const IP = '203.0.113.20';
const P = 'quorum';
const FEATURES = ['observability', 'redis'];

function runner(output: string, ok = true): RemoteRun & { calls: string[] } {
  const calls: string[] = [];
  const run = (async (_ip: string, remote: string) => {
    calls.push(remote);
    return ok ? { ok: true, output } : { ok: false, output: '', error: 'boom' };
  }) as RemoteRun & { calls: string[] };
  run.calls = calls;
  return run;
}
const base = { mode: 'compose-ha' as const, projectName: P, sshKeyPath: KEY, features: FEATURES };

describe('feature selection', () => {
  it('enabledAddons keeps only declared add-ons', () => {
    expect(enabledAddons(['redis', 'bogus'])).toEqual(['redis']);
  });
  it('the stock set enables no add-on', () => {
    expect(enabledAddons([])).toEqual([]);
  });
  it('every k8s deploy runs Redis, and compose only with `--features redis`', () => {
    for (const mode of ['k8s', 'k8s-ha'] as const) {
      expect(withBuiltInRedis(mode, [])).toEqual(['redis']);
      expect(withBuiltInRedis(mode, ['redis', 'observability'])).toEqual([
        'redis',
        'observability',
      ]);
    }
    for (const mode of ['compose', 'compose-ha'] as const) {
      expect(withBuiltInRedis(mode, [])).toEqual([]);
      expect(withBuiltInRedis(mode, ['redis'])).toEqual(['redis']);
    }
  });
});

describe('promoted_addons_ready', () => {
  const deployments = (...items: Array<[string, number | undefined]>) =>
    JSON.stringify({
      items: items.map(([name, readyReplicas]) => ({
        metadata: { name },
        status: readyReplicas === undefined ? {} : { readyReplicas },
      })),
    });
  const k8s = { ...base, mode: 'k8s-ha' as const };
  it('parses ready deployments, null when unparseable', () => {
    expect([
      ...(parseReadyDeployments(deployments(['redis', 1], ['x', 0])) as Set<string>),
    ]).toEqual(['redis']);
    expect(parseReadyDeployments('nope')).toBeNull();
    expect(parseReadyDeployments('{}')).toBeNull();
  });
  /** A fake clock: sleep advances it, so the deadline is reached without waiting. */
  const clock = () => {
    let t = 0;
    const sleeps: number[] = [];
    return {
      now: () => t,
      sleep: async (ms: number) => {
        sleeps.push(ms);
        t += ms;
      },
      sleeps,
    };
  };
  /** Answers each read with the next output in turn (the last one repeats). */
  const sequence = (...outputs: string[]): RemoteRun & { calls: string[] } => {
    const calls: string[] = [];
    const run = (async (_ip: string, remote: string) => {
      calls.push(remote);
      return { ok: true, output: outputs[Math.min(calls.length - 1, outputs.length - 1)] };
    }) as RemoteRun & { calls: string[] };
    run.calls = calls;
    return run;
  };
  it('passes when every carbon8 add-on deployment is ready', async () => {
    const run = runner(deployments(['redis', 1], ['app', 2]));
    const c = clock();
    expect((await checkPromotedAddonsReady({ ...k8s, primaryIp: IP, run, ...c })).status).toBe(
      'pass',
    );
    expect(c.sleeps).toEqual([]);
  });
  it('waits for a slow add-on to become ready within the deadline', async () => {
    const run = sequence(
      deployments(['redis', 0]),
      deployments(['redis', 0]),
      deployments(['redis', 1]),
    );
    const c = clock();
    const r = await checkPromotedAddonsReady({ ...k8s, primaryIp: IP, run, ...c });
    expect(r.status).toBe('pass');
    expect(run.calls).toHaveLength(3);
  });
  it('fails at the single 600s deadline naming a status-less deployment', async () => {
    const run = sequence(deployments(['redis', undefined]));
    const c = clock();
    const r = await checkPromotedAddonsReady({ ...k8s, primaryIp: IP, run, ...c });
    expect(r.status).toBe('fail');
    expect(r.errorMessage).toContain('redis');
    expect(r.errorMessage).toContain('600s');
    expect(c.now()).toBeGreaterThanOrEqual(600_000);
    // One deadline: the polling stops at it, it never grows.
    expect(c.now()).toBeLessThan(600_000 + 15_000);
  });
  it('a failed or unreadable read fails at once, it does not keep polling', async () => {
    const c = clock();
    const bad = await checkPromotedAddonsReady({
      ...k8s,
      primaryIp: IP,
      run: sequence(deployments(['redis', 0]), 'garbage'),
      ...c,
    });
    expect(bad.status).toBe('fail');
    expect(bad.errorMessage).toContain('unreadable');
    expect(c.sleeps).toHaveLength(1);
  });
  it('checks the built-in Redis on k8s-ha with no add-on enabled', async () => {
    const stock = { ...k8s, features: [], primaryIp: IP, ...clock() };
    const ready = await checkPromotedAddonsReady({
      ...stock,
      run: runner(deployments(['redis', 1])),
    });
    expect(ready).toMatchObject({ status: 'pass', details: { deployments: ['redis'] } });
    const down = await checkPromotedAddonsReady({
      ...stock,
      run: runner(deployments(['redis', 0])),
    });
    expect(down.status).toBe('fail');
    expect(down.errorMessage).toContain('redis');
  });
  it('skips with no add-on enabled off k8s and fails without a handle or on bad reads', async () => {
    expect((await checkPromotedAddonsReady({ ...base, features: [], primaryIp: IP })).status).toBe(
      'skip',
    );
    expect((await checkPromotedAddonsReady({ ...k8s, primaryIp: null })).status).toBe('fail');
    expect(
      (await checkPromotedAddonsReady({ ...k8s, primaryIp: IP, run: runner('', false) })).status,
    ).toBe('fail');
    expect(
      (await checkPromotedAddonsReady({ ...k8s, primaryIp: IP, run: runner('garbage') })).status,
    ).toBe('fail');
  });
});
