import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { auth } from '@server/auth';
import { sessionMiddleware } from '@server/middleware/session';
import type { HonoVariables } from '@server/types';
import { CookieJar, connectTestDb, dbTestsEnabled } from './_helpers';

/**
 * How long a session lasts (auth/session-policy.ts), through the app's own
 * session middleware and a real database, with the clock moved: 7 days
 * without use end it, and 30 days after sign-in end it however much it is used.
 */

const ORIGIN = 'http://app.test'; // SITE_URL in tests/_helpers/setup-db.ts
const PASSWORD = 'correct-horse-battery';
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

describe.skipIf(!dbTestsEnabled)('session limits (real database)', () => {
  let db: pg.Client;
  const emails: string[] = [];

  const app = new Hono<{ Variables: HonoVariables }>();
  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));
  app.use('/api/*', sessionMiddleware);
  app.get('/api/v1/whoami', (c) => c.json({ signedIn: c.get('user') !== null }));

  /** Sign up at the current time; returns what "signed in after this long" answers. */
  const signUp = async () => {
    const start = Date.now();
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    const email = `session-limits-${randomUUID()}@example.test`;
    emails.push(email);
    const jar = new CookieJar();
    const res = jar.take(
      await app.request('/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({ email, password: PASSWORD, name: 'S' }),
      })
    );
    expect(res.status).toBe(200);
    return async (path: '/api/v1/whoami' | '/api/auth/get-session', after: number) => {
      vi.setSystemTime(start + after);
      const answer = await app.request(path, { headers: { cookie: jar.header } });
      jar.take(answer);
      const body = (await answer.json()) as { signedIn?: boolean; user?: unknown } | null;
      return body?.signedIn ?? Boolean(body?.user);
    };
  };

  beforeAll(async () => {
    db = await connectTestDb();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  afterAll(async () => {
    await db.query('delete from public."user" where email = any($1::text[])', [emails]);
    await db.end();
  });

  // The app's API, and the endpoint the browser client polls.
  describe.each(['/api/v1/whoami', '/api/auth/get-session'] as const)('%s', (path) => {
    it('ends a session after 7 days without use, counted from the last use', async () => {
      const signedIn = await signUp();
      expect(await signedIn(path, 7 * DAY - MINUTE)).toBe(true);
      expect(await signedIn(path, 14 * DAY - 2 * MINUTE)).toBe(true);
      expect(await signedIn(path, 21 * DAY)).toBe(false);
    });

    it('ends a session 30 days after sign-in, however much it is used', async () => {
      const signedIn = await signUp();
      for (let day = 1; day < 30; day++) expect(await signedIn(path, day * DAY)).toBe(true);
      expect(await signedIn(path, 30 * DAY - MINUTE)).toBe(true);
      expect(await signedIn(path, 30 * DAY + MINUTE)).toBe(false);
    });
  });
});
