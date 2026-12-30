import { Worker } from 'node:worker_threads';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * createRateLimiter when the answer from Redis is late, for two reasons that
 * need opposite results. The fake Redis is a worker, so it can answer while
 * this process is busy.
 */

const logger = vi.hoisted(() => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() }));
vi.mock('@server/lib/logger', () => ({ logger }));

/** Counts every hit in one counter. Silent: takes a count and never answers it. */
const redis = new Worker(
  `const { parentPort } = require('node:worker_threads');
  let hits = 0;
  let silent = false;
  parentPort.on('message', (value) => { silent = value; parentPort.postMessage('done'); });
  require('node:net').createServer((socket) => {
    socket.on('error', () => {});
    socket.on('data', (data) => {
      const counts = String(data).match(/multi/gi);
      if (!counts) socket.write('+OK\\r\\n'.repeat(String(data).match(/^\\*/gm).length));
      else if (!silent) for (const _ of counts) socket.write('+OK\\r\\n+QUEUED\\r\\n+QUEUED\\r\\n*2\\r\\n:' + ++hits + '\\r\\n:1\\r\\n');
    });
  }).listen(0, '127.0.0.1', function () { parentPort.postMessage(this.address().port); });`,
  { eval: true }
);
const message = () => new Promise((resolve) => redis.once('message', resolve));
// Asked for at once: a message that nobody listens for yet is lost.
const port = message();

let sharedRedis: typeof import('@server/lib/rate-limiter').sharedRedis;
const app = new Hono();
const get = async (ip: string) =>
  (await app.request('/x', { headers: { 'x-forwarded-for': ip } })).status;
const connected = () =>
  vi.waitFor(() => expect(sharedRedis()).not.toBeNull(), { timeout: 3000 });

beforeAll(async () => {
  vi.stubEnv('REDIS_URL', `redis://127.0.0.1:${await port}`);
  const limiter = await import('@server/lib/rate-limiter');
  sharedRedis = limiter.sharedRedis;
  app.use('*', limiter.createRateLimiter({ windowMs: 60_000, max: 1 }));
  app.get('*', (c) => c.text('ok'));
  await get('198.51.100.1'); // opens the connection
  await connected();
});
afterAll(async () => {
  sharedRedis()?.disconnect();
  await redis.terminate();
  vi.unstubAllEnvs();
});

describe('a late answer from Redis', () => {
  it('SECURITY: counts when this process was too busy to read it', async () => {
    expect(await get('198.51.100.2')).toBe(200);
    const second = get('198.51.100.2');
    // As one large JSON body does.
    for (const end = performance.now() + 400; performance.now() < end; );
    expect(await second).toBe(429);
    expect(sharedRedis(), 'still on the shared count').not.toBeNull();
  });

  it('does not hold requests when Redis went silent: they count in memory until it is back', async () => {
    const warnings: string[] = [];
    process.on('warning', (warning) => warnings.push(warning.message));
    redis.postMessage(true);
    await message();

    const visitors = Array.from({ length: 20 }, (_, i) => `198.51.100.${10 + i}`);
    const start = performance.now();
    expect(await Promise.all(visitors.map(get))).toEqual(visitors.map(() => 200));
    const waited = performance.now() - start;
    expect(waited).toBeGreaterThan(200);
    expect(waited).toBeLessThan(1000);
    expect(await get(visitors[0]), 'the hit counted').toBe(429);

    await connected();
    // Twenty requests gave up on one connection: it is replaced once.
    expect(logger.info.mock.calls).toEqual([['Redis connected for rate limiting']]);
    expect(warnings).toEqual([]);
  });
});
