import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { connectTestDb, dbTestsEnabled } from './_helpers';

/**
 * With SMTP set up, the auth endpoints answer the same for an email that has
 * an account and one that does not: sign-up, password reset and a wrong
 * sign-in. (Without SMTP, sign-up signs the new user straight in, so an
 * existing email is refused there; the rate limit is the control then.)
 */

const ORIGIN = 'http://app.test'; // SITE_URL in tests/_helpers/setup-db.ts
const PASSWORD = 'correct-horse-battery';

vi.mock('@server/lib/email', () => ({
  isEmailConfigured: () => true,
  sendEmail: async () => ({}),
}));

const { auth } = await import('@server/auth');

const post = (path: string, body: unknown) =>
  auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  );

/** The parts of a response a caller could compare: status, cookies, body shape. */
async function shape(res: Response) {
  const body = (await res.json()) as Record<string, unknown>;
  const user = body.user as Record<string, unknown> | undefined;
  return {
    status: res.status,
    cookies: res.headers.getSetCookie().length,
    keys: Object.keys(body).sort(),
    userKeys: user ? Object.keys(user).sort() : null,
    idIsUuid: user ? /^[0-9a-f-]{36}$/.test(String(user.id)) : null,
    message: body.message ?? body.code ?? null,
  };
}

describe.skipIf(!dbTestsEnabled)('auth endpoints are no account oracle (SMTP set up)', () => {
  let db: pg.Client;
  const emails: string[] = [];
  const fresh = () => {
    const email = `enum-${randomUUID()}@example.test`;
    emails.push(email);
    return email;
  };
  let existing: string;

  beforeAll(async () => {
    db = await connectTestDb();
    existing = fresh();
    expect((await post('/sign-up/email', { email: existing, password: PASSWORD, name: 'A' })).status).toBe(200);
  });

  afterAll(async () => {
    await db.query('delete from public."user" where email = any($1::text[])', [emails]);
    await db.query('delete from public.failed_login_attempts where email = any($1::text[])', [emails]);
    await db.end();
  });

  it('sign-up with a taken email looks like a new sign-up', async () => {
    const taken = await shape(
      await post('/sign-up/email', { email: existing, password: PASSWORD, name: 'B' })
    );
    const created = await shape(
      await post('/sign-up/email', { email: fresh(), password: PASSWORD, name: 'B' })
    );
    expect(taken).toEqual(created);
    expect(created.idIsUuid).toBe(true);
  });

  it('password reset answers the same for a known and an unknown email', async () => {
    const known = await shape(await post('/request-password-reset', { email: existing }));
    const unknown = await shape(await post('/request-password-reset', { email: fresh() }));
    expect(known).toEqual(unknown);
  });

  it('a wrong sign-in answers the same, and locks the same, for a known and an unknown email', async () => {
    const unknownEmail = fresh();
    for (let i = 0; i < 6; i++) {
      const known = await shape(await post('/sign-in/email', { email: existing, password: 'wrong-password' }));
      const unknown = await shape(
        await post('/sign-in/email', { email: unknownEmail, password: 'wrong-password' })
      );
      expect(known, `attempt ${i + 1}`).toEqual(unknown);
    }
  });
});
