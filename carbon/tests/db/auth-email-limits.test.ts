import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { auth } from '@server/auth';
import { connectTestDb, dbTestsEnabled } from './_helpers';

/**
 * The limits an attacker spreading requests over many IPs still hits: the
 * account-wide throttle (from the 10th consecutive failure a wait of 30 s
 * doubling to 1 hour, a stop at 100; check_account_lockout) and the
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

  type Lockout = { locked: boolean; reason?: string; retry_after_seconds?: number };
  const lockout = async (email: string, ip = '203.0.113.200') =>
    (
      await db.query<{ lockout: Lockout }>(
        'select public.check_account_lockout($1, $2::inet) as lockout',
        [email, ip],
      )
    ).rows[0].lockout;

  /** `n` failures from n different IPs, the latest `agoSeconds` ago. */
  const failFromManyIps = async (email: string, n: number, agoSeconds = 0) => {
    await db.query(
      `insert into public.failed_login_attempts (email, ip_address, attempted_at)
       select $1, ('198.51.' || (i / 250) || '.' || (i % 250 + 1))::inet,
              now() - make_interval(secs => $3 + ($2 - i))
       from generate_series(1, $2) as i`,
      [email, n, agoSeconds],
    );
  };

  it('9 failures across IPs pass; the 10th starts a 30 s wait for every IP', async () => {
    const email = newEmail();
    await failFromManyIps(email, 9);
    expect((await lockout(email)).locked).toBe(false);
    await db.query('select public.record_failed_login($1, $2::inet)', [email, '198.51.100.250']);
    const held = await lockout(email);
    expect(held).toMatchObject({ locked: true, reason: 'throttled' });
    expect(held.retry_after_seconds).toBeGreaterThan(25);
    expect(held.retry_after_seconds).toBeLessThanOrEqual(30);
  });

  it('the wait passes on its own: a throttle, not a lock', async () => {
    const email = newEmail();
    await failFromManyIps(email, 10, 31);
    expect((await lockout(email)).locked).toBe(false);
  });

  it('the wait doubles per failure and stops growing at an hour', async () => {
    const email = newEmail();
    await failFromManyIps(email, 12, 100);
    // 30 * 2^2 = 120 s after the latest failure.
    expect(await lockout(email)).toMatchObject({ locked: true, reason: 'throttled' });

    const capped = newEmail();
    await failFromManyIps(capped, 40, 3500);
    expect((await lockout(capped)).locked).toBe(true);
    const past = newEmail();
    await failFromManyIps(past, 40, 3601);
    expect((await lockout(past)).locked).toBe(false);
  });

  it('100 consecutive failures stop password sign-in however old they are', async () => {
    const email = newEmail();
    await failFromManyIps(email, 100, 7 * 24 * 3600);
    expect(await lockout(email)).toMatchObject({ locked: true, reason: 'disabled' });
    await db.query('select public.admin_unlock_account($1)', [email]);
    expect((await lockout(email)).locked).toBe(false);
  });

  it('a stopped account answers PASSWORD_SIGN_IN_DISABLED, even to the right password', async () => {
    const email = newEmail();
    await failFromManyIps(email, 100, 60);
    const res = await auth.handler(
      new Request(`${ORIGIN}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          'x-forwarded-for': '203.0.113.201',
        },
        body: JSON.stringify({ email, password: 'any-password-here' }),
      }),
    );
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe('PASSWORD_SIGN_IN_DISABLED');
  });

  it('the cleanup keeps 30 days of failures', async () => {
    const email = newEmail();
    await failFromManyIps(email, 2, 29 * 24 * 3600);
    await failFromManyIps(email, 1, 31 * 24 * 3600);
    await db.query('select public.cleanup_old_login_attempts()');
    const { rows } = await db.query<{ n: number }>(
      'select count(*)::int as n from public.failed_login_attempts where email = $1',
      [email],
    );
    expect(rows[0].n).toBe(2);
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
