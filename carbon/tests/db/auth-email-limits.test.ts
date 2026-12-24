import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth } from '@server/auth';
import { connectTestDb, dbTestsEnabled } from './_helpers';

/**
 * The limits an attacker spreading requests over many IPs still hits: the
 * email-wide account lockout (20 failures in 15 minutes, any IP) and the
 * per-recipient cap on auth emails (5 an hour, auth/recipient-limit.ts).
 */

const ORIGIN = 'http://app.test';

describe.skipIf(!dbTestsEnabled)('limits across IPs (real database)', () => {
  let db: pg.Client;
  const emails: string[] = [];
  const newEmail = () => {
    const email = `email-limits-${randomUUID()}@example.test`;
    emails.push(email);
    return email;
  };

  beforeAll(async () => {
    db = await connectTestDb();
  });

  afterAll(async () => {
    await db.query('delete from public.failed_login_attempts where email = any($1::text[])', [
      emails,
    ]);
    await db.end();
  });

  const locked = async (email: string, ip: string) =>
    (
      await db.query<{ lockout: { locked: boolean } }>(
        'select public.check_account_lockout($1, $2::inet) as lockout',
        [email, ip],
      )
    ).rows[0].lockout.locked;

  it('20 failures from 20 IPs lock the email for every IP, 19 do not', async () => {
    const email = newEmail();
    for (let i = 1; i <= 19; i++) {
      await db.query('select public.record_failed_login($1, $2::inet)', [email, `198.51.100.${i}`]);
    }
    expect(await locked(email, '203.0.113.200')).toBe(false);
    await db.query('select public.record_failed_login($1, $2::inet)', [email, '198.51.100.20']);
    expect(await locked(email, '203.0.113.200')).toBe(true);
  });

  it('a sixth password reset email to one address in an hour is refused, whatever the IP', async () => {
    const email = newEmail();
    const statuses: number[] = [];
    for (let i = 1; i <= 6; i++) {
      const res = await auth.handler(
        new Request(`${ORIGIN}/api/auth/request-password-reset`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: ORIGIN,
            'x-forwarded-for': `203.0.113.${100 + i}`,
          },
          body: JSON.stringify({ email: email.toUpperCase(), redirectTo: '/reset-password' }),
        }),
      );
      statuses.push(res.status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
  });
});
