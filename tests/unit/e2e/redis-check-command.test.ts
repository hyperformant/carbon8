/**
 * The Redis check's command runs as written, and never carries the password.
 *
 * It was built for a shell that no longer runs it: `\$(…)` reached the server's
 * `bash -c` with the backslash, a syntax error, so redis_ping and redis_set_get
 * failed on every k8s deploy (CI run 52169788060), and the failure printed the
 * password in the run's log.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTempDir } from '../../_shared/temp-dir.js';

const sshRun = vi.fn();
vi.mock('../../../src/lib/ssh.js', async (original) => ({
  ...(await original<object>()),
  sshRun,
}));

const { checkRedisPing, checkRedisSetGet, redisCommand } = await import(
  '../../e2e/checks/feature-redis.js'
);

const PASSWORD = 'p\'w $(id) "x"';

describe('redisCommand, run by a real bash with the server tools stubbed', () => {
  const bin = join(createTempDir('redis-check-'), 'bin');
  mkdirSync(bin);
  // Each stub prints its arguments one a line, then the variable it was given.
  for (const tool of ['docker', 'kubectl']) {
    writeFileSync(
      join(bin, tool),
      '#!/bin/sh\nif [ "$1" = ps ]; then echo cid123; exit 0; fi\nfor a in "$@"; do echo "arg:$a"; done\necho "env:$REDISCLI_AUTH"\n',
    );
    chmodSync(join(bin, tool), 0o755);
  }
  const run = (isCompose: boolean, args: string) => {
    const r = spawnSync('bash', ['-c', redisCommand(isCompose, args)], {
      encoding: 'utf-8',
      input: `${PASSWORD}\n`,
      env: { PATH: `${bin}:${process.env.PATH}` },
    });
    expect(r.status, r.stderr).toBe(0);
    return r.stdout.trim().split('\n');
  };

  it('compose: execs redis-cli in the Redis container, the password in its environment', () => {
    expect(run(true, 'SET e2e_test hello')).toEqual([
      'arg:exec',
      'arg:-e',
      'arg:REDISCLI_AUTH',
      'arg:cid123',
      'arg:redis-cli',
      'arg:--no-auth-warning',
      'arg:SET',
      'arg:e2e_test',
      'arg:hello',
      `env:${PASSWORD}`,
    ]);
  });
  it('k8s: execs redis-cli in the Redis pod, the password in its environment', () => {
    expect(run(false, 'PING')).toEqual([
      'arg:exec',
      'arg:-n',
      'arg:carbon8',
      'arg:deploy/redis',
      'arg:--',
      'arg:env',
      `arg:REDISCLI_AUTH=${PASSWORD}`,
      'arg:redis-cli',
      'arg:--no-auth-warning',
      'arg:PING',
      `env:${PASSWORD}`,
    ]);
  });
  it.each([true, false])('holds no backslash-escaped substitution (compose=%s)', (isCompose) => {
    expect(redisCommand(isCompose, 'PING')).not.toContain('\\$');
  });
});

describe('the checks send the password on stdin only', () => {
  beforeEach(() => {
    sshRun.mockReset();
  });
  const calls = () =>
    sshRun.mock.calls.map(([ip, key, argv, opts]) => ({ ip, key, argv, input: opts.input }));

  it.each([true, false])('redis_ping passes on PONG (compose=%s)', async (isCompose) => {
    sshRun.mockResolvedValue('PONG\n');
    const r = await checkRedisPing('1.1.1.1', '/k', PASSWORD, isCompose);
    expect(r.status).toBe('pass');
    expect(calls()).toEqual([
      {
        ip: '1.1.1.1',
        key: '/k',
        argv: ['bash', '-c', redisCommand(isCompose, 'PING')],
        input: `${PASSWORD}\n`,
      },
    ]);
    expect(JSON.stringify(sshRun.mock.calls[0][2])).not.toContain('$(id)');
  });
  it('redis_set_get sets, reads back and deletes', async () => {
    sshRun.mockResolvedValueOnce('OK').mockResolvedValueOnce('hello').mockResolvedValueOnce('1');
    const r = await checkRedisSetGet('1.1.1.1', '/k', PASSWORD, false);
    expect(r.status).toBe('pass');
    expect(calls().map((c) => c.argv[2])).toEqual(
      ['SET e2e_test hello', 'GET e2e_test', 'DEL e2e_test'].map((a) => redisCommand(false, a)),
    );
    expect(calls().every((c) => c.input === `${PASSWORD}\n`)).toBe(true);
  });
  it('redis_set_get fails on a wrong value, and still deletes the key', async () => {
    sshRun.mockResolvedValueOnce('OK').mockResolvedValueOnce('other').mockResolvedValueOnce('1');
    const r = await checkRedisSetGet('1.1.1.1', '/k', PASSWORD, true);
    expect(r.status).toBe('fail');
    expect(r.errorMessage).toMatch(/GET returned unexpected result: other/);
    expect(calls()).toHaveLength(3);
  });
  it('a failed command names itself without the password', async () => {
    // The runner's error quotes the whole remote command.
    sshRun.mockImplementation(async (_ip, _key, argv: string[]) => {
      throw new Error(`Command failed: ssh -- root@1.1.1.1 ${argv.join(' ')}`);
    });
    const r = await checkRedisSetGet('1.1.1.1', '/k', 'hunter2-secret', false);
    expect(r.status).toBe('fail');
    expect(r.errorMessage).toContain('redis-cli');
    expect(r.errorMessage).not.toContain('hunter2-secret');
  });
});
