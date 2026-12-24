import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * createRateLimiter (src/server/lib/rate-limiter.ts) over its in-memory store
 * (no REDIS_URL in tests): the count per window, the window reset, and the
 * X-RateLimit headers and 429 body a client sees. The clock is fake so the
 * window is exact; each test uses its own client IP, so buckets never leak.
 */

vi.mock('@server/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const { consumeRateLimit, createRateLimiter, redisRetryDelay } = await import(
  '@server/lib/rate-limiter'
);

const WINDOW_MS = 60_000;
const START = new Date('2026-01-01T00:00:00.000Z').getTime();

function appWith(max: number, windowMs = WINDOW_MS) {
  const app = new Hono();
  app.use('*', createRateLimiter({ windowMs, max }));
  app.get('/x', (c) => c.text('ok'));
  return app;
}

function from(app: Hono, ip: string) {
  return app.request(new Request('http://local.test/x', { headers: { 'x-forwarded-for': ip } }));
}

function headers(res: Response) {
  return {
    limit: res.headers.get('X-RateLimit-Limit'),
    remaining: res.headers.get('X-RateLimit-Remaining'),
    reset: res.headers.get('X-RateLimit-Reset'),
  };
}

beforeAll(() => {
  vi.useFakeTimers();
});
afterAll(() => {
  vi.useRealTimers();
});
beforeEach(() => {
  vi.setSystemTime(START);
});

describe('rate limiter: the count in one window', () => {
  it('lets the first request through with max - 1 remaining', async () => {
    const res = await from(appWith(10), '198.51.100.1');
    expect(res.status).toBe(200);
    expect(headers(res)).toMatchObject({ limit: '10', remaining: '9' });
  });

  it('counts each further request', async () => {
    const app = appWith(10);
    await from(app, '198.51.100.2');
    const res = await from(app, '198.51.100.2');
    expect(res.status).toBe(200);
    expect(headers(res).remaining).toBe('8');
  });

  it('lets requests through up to the limit', async () => {
    const app = appWith(3);
    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await from(app, '198.51.100.3')).status);
    expect(statuses).toEqual([200, 200, 200]);
  });

  it('refuses the request over the limit with 429', async () => {
    const app = appWith(3);
    for (let i = 0; i < 3; i++) await from(app, '198.51.100.4');
    expect((await from(app, '198.51.100.4')).status).toBe(429);
  });

  it('keeps a separate count per client', async () => {
    const app = appWith(10);
    await from(app, '198.51.100.5');
    await from(app, '198.51.100.5');
    expect(headers(await from(app, '198.51.100.6')).remaining).toBe('9');
    expect(headers(await from(app, '198.51.100.5')).remaining).toBe('7');
  });

  it('keeps one reset time for the whole window', async () => {
    const app = appWith(10);
    const first = headers(await from(app, '198.51.100.7')).reset;
    vi.setSystemTime(START + 30_000);
    expect(headers(await from(app, '198.51.100.7')).reset).toBe(first);
  });

  it('starts a fresh count once the window has passed', async () => {
    const app = appWith(2, 100);
    await from(app, '198.51.100.8');
    await from(app, '198.51.100.8');
    vi.setSystemTime(START + 110);
    const res = await from(app, '198.51.100.8');
    expect(res.status).toBe(200);
    expect(headers(res).remaining).toBe('1');
  });
});

describe('rate limiter: what the client sees', () => {
  it('sends the reset time as Unix seconds', async () => {
    const res = await from(appWith(10), '198.51.100.9');
    expect(headers(res).reset).toBe(String(Math.ceil((START + WINDOW_MS) / 1000)));
  });

  it('sends all three headers on an allowed request, and the handler’s body', async () => {
    const res = await from(appWith(10), '198.51.100.10');
    expect(headers(res)).toEqual({
      limit: '10',
      remaining: '9',
      reset: String(Math.ceil((START + WINDOW_MS) / 1000)),
    });
    expect(await res.text()).toBe('ok');
  });

  it('sends all three headers on a refused request, remaining 0 and never negative', async () => {
    const app = appWith(1);
    await from(app, '198.51.100.11');
    await from(app, '198.51.100.11');
    const res = await from(app, '198.51.100.11');
    expect(res.status).toBe(429);
    expect(headers(res)).toEqual({
      limit: '1',
      remaining: '0',
      reset: String(Math.ceil((START + WINDOW_MS) / 1000)),
    });
  });

  it('answers 429 with the error and the seconds until the window resets', async () => {
    const app = appWith(1);
    await from(app, '198.51.100.12');
    vi.setSystemTime(START + 15_000);
    const res = await from(app, '198.51.100.12');
    expect(await res.json()).toEqual({ error: 'Too many requests', retryAfter: 45 });
  });

  it('rounds retryAfter up to the next whole second', async () => {
    const app = appWith(1);
    await from(app, '198.51.100.13');
    vi.setSystemTime(START + 14_500);
    const res = await from(app, '198.51.100.13');
    expect(((await res.json()) as { retryAfter: number }).retryAfter).toBe(46);
  });
});

describe('rate limiter: buckets', () => {
  function twoPaths(scope?: string) {
    const app = new Hono();
    app.use('*', createRateLimiter({ windowMs: WINDOW_MS, max: 2, scope }));
    app.get('*', (c) => c.text('ok'));
    return (path: string, ip: string) =>
      app.request(new Request(`http://local.test${path}`, { headers: { 'x-forwarded-for': ip } }));
  }

  it('a scoped limiter counts every path in one bucket', async () => {
    const get = twoPaths('app-wide');
    await get('/a/1', '198.51.100.20');
    await get('/a/2', '198.51.100.20');
    expect((await get('/a/3', '198.51.100.20')).status).toBe(429);
  });

  it('an unscoped limiter counts each path on its own', async () => {
    const get = twoPaths();
    await get('/a/1', '198.51.100.21');
    await get('/a/1', '198.51.100.21');
    expect((await get('/a/2', '198.51.100.21')).status).toBe(200);
  });

  it('IPv6 clients in one /64 share a bucket', async () => {
    const get = twoPaths('v6');
    await get('/x', '2001:db8:7:7::1');
    await get('/x', '2001:db8:7:7::2');
    expect((await get('/x', '2001:db8:7:7::3')).status).toBe(429);
    expect((await get('/x', '2001:db8:7:8::1')).status).toBe(200);
  });

  it('a signed-in caller is counted by user id, whatever the IP', async () => {
    const app = new Hono<{ Variables: { user: { id: string } } }>();
    app.use('*', async (c, next) => {
      c.set('user', { id: 'u-1' });
      await next();
    });
    app.use('*', createRateLimiter({ windowMs: WINDOW_MS, max: 1, scope: 'per-user' }));
    app.get('*', (c) => c.text('ok'));
    const get = (ip: string) =>
      app.request(new Request('http://local.test/x', { headers: { 'x-forwarded-for': ip } }));
    expect((await get('198.51.100.22')).status).toBe(200);
    expect((await get('198.51.100.23')).status).toBe(429);
  });

  it('consumeRateLimit counts a key of its own choosing', async () => {
    const results = [];
    for (let i = 0; i < 3; i++) results.push(await consumeRateLimit('recipient:t@x.test', WINDOW_MS, 2));
    expect(results).toEqual([true, true, false]);
  });
});

describe('redis reconnect delay', () => {
  it('backs off by 200 ms a try and never gives up, capped at 5 s', () => {
    expect([1, 2, 10, 25, 1000].map(redisRetryDelay)).toEqual([200, 400, 2000, 5000, 5000]);
  });
});
