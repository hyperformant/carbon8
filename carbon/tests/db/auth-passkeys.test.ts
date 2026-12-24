import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { auth } from '@server/auth';
import { dropUnprovenSecondFactor, secureSocialLink } from '@server/auth/account-linking';
import { csrfProtection } from '@server/middleware/csrf';
import { requireSuperAdmin } from '@server/middleware/requireSuperAdmin';
import { sessionMiddleware } from '@server/middleware/session';
import type { HonoVariables } from '@server/types';
import { totpCode } from '../_helpers/totp';
import { SoftwarePasskey } from '../_helpers/webauthn';
import { CookieJar, connectTestDb, dbTestsEnabled } from './_helpers';

/**
 * Passkeys against the app's real auth instance and a real database, with a
 * software authenticator: what a sign-in is worth (aal2, and enough for a
 * super admin), what the server refuses, who may add or remove one, and what
 * takes them away.
 */

const mail = vi.hoisted(() => ({ configured: false, subjects: [] as string[], urls: [] as string[] }));
vi.mock('@server/lib/email', () => ({
  isEmailConfigured: () => mail.configured,
  sendEmail: async (o: { subject: string }) => {
    mail.subjects.push(o.subject);
    return {};
  },
}));
vi.mock('@server/auth/email', () => ({
  sendAuthEmail: async (_kind: string, _to: string, url: string) => {
    mail.urls.push(url);
  },
  magicLinkAvailable: () => true,
}));

const ORIGIN = 'http://app.test'; // SITE_URL in tests/_helpers/setup-db.ts
const PASSWORD = 'correct-horse-battery';

function buildApp() {
  const app = new Hono<{ Variables: HonoVariables }>();
  app.use('/api/*', csrfProtection());
  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));
  app.use('/api/*', sessionMiddleware);
  app.get('/api/v1/whoami', (c) => {
    const session = c.get('session');
    return c.json(session ? { id: session.id, aal2: session.twoFactorVerified === true } : null);
  });
  app.get('/api/v1/admin/thing', requireSuperAdmin, (c) => c.json({ ok: true }));
  return app;
}

type User = { id: string; email: string; jar: CookieJar };

describe.skipIf(!dbTestsEnabled)('passkeys (real database)', () => {
  let db: pg.Client;
  const app = buildApp();
  const emails: string[] = [];

  const post = async (path: string, body: unknown, jar = new CookieJar()) =>
    jar.take(
      await app.request(`/api/auth${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: jar.header },
        body: JSON.stringify(body),
      })
    );
  const get = async (path: string, jar: CookieJar) =>
    jar.take(await app.request(`/api/auth${path}`, { headers: { cookie: jar.header } }));

  const whoami = async (jar: CookieJar) =>
    (await (
      await app.request('/api/v1/whoami', { headers: { cookie: jar.header } })
    ).json()) as { id: string; aal2: boolean } | null;
  const adminStatus = async (jar: CookieJar) =>
    (await app.request('/api/v1/admin/thing', { headers: { cookie: jar.header } })).status;

  const newUser = async (role: string | null = null): Promise<User> => {
    const email = `passkey-${randomUUID()}@example.test`;
    emails.push(email);
    const jar = new CookieJar();
    const res = await post('/sign-up/email', { email, password: PASSWORD, name: 'P' }, jar);
    expect(res.status).toBe(200);
    const { rows } = await db.query<{ id: string }>(
      'update public."user" set email_verified = true, role = coalesce($2, role) where email = $1 returning id',
      [email, role]
    );
    return { id: rows[0].id, email, jar };
  };

  /** Both halves of adding a passkey. Returns the last response. */
  const add = async (
    jar: CookieJar,
    key = new SoftwarePasskey(ORIGIN),
    extra: Record<string, unknown> = {},
    breaks: Parameters<SoftwarePasskey['register']>[1] = {}
  ) => {
    const options = await get('/passkey/generate-register-options', jar);
    if (options.status !== 200) return options;
    const response = key.register((await options.json()) as { challenge: string }, breaks);
    return post('/passkey/verify-registration', { response, name: 'Laptop', ...extra }, jar);
  };

  const withPasskey = async (role: string | null = null) => {
    const user = await newUser(role);
    const key = new SoftwarePasskey(ORIGIN);
    const res = await add(user.jar, key);
    expect(res.status).toBe(200);
    return { ...user, key, passkeyId: ((await res.json()) as { id: string }).id };
  };

  const signIn = async (
    key: SoftwarePasskey,
    breaks: Parameters<SoftwarePasskey['signIn']>[1] = {},
    jar = new CookieJar()
  ) => {
    const options = await get('/passkey/generate-authenticate-options', jar);
    const response = key.signIn((await options.json()) as { challenge: string }, breaks);
    return { jar, response, res: await post('/passkey/verify-authentication', { response }, jar) };
  };

  const passwordSignIn = async (email: string) => {
    const jar = new CookieJar();
    expect((await post('/sign-in/email', { email, password: PASSWORD }, jar)).status).toBe(200);
    return jar;
  };

  const enrollTotp = async (jar: CookieJar) => {
    const enable = await post('/two-factor/enable', { password: PASSWORD }, jar);
    expect(enable.status).toBe(200);
    const { totpURI } = (await enable.json()) as { totpURI: string };
    expect((await post('/two-factor/verify-totp', { code: totpCode(totpURI) }, jar)).status).toBe(
      200
    );
  };

  const age = (jar: CookieJar) =>
    whoami(jar).then((s) =>
      db.query("update public.session set created_at = now() - interval '11 minutes' where id = $1", [
        s?.id,
      ])
    );

  const passkeyCount = async (userId: string) =>
    (await db.query('select 1 from public.passkey where user_id = $1', [userId])).rows.length;

  /** Events are written without awaiting, so wait for them. */
  const expectEvent = (where: string, values: unknown[], n = 1) =>
    vi.waitFor(async () => {
      const { rows } = await db.query(`select 1 from public.security_events where ${where}`, values);
      expect(rows).toHaveLength(n);
    });

  const code = async (res: Response) => ((await res.json()) as { code: string }).code;

  beforeAll(async () => {
    db = await connectTestDb();
  });
  afterEach(() => {
    mail.configured = false;
    mail.subjects = [];
  });
  afterAll(async () => {
    const mine = 'select id from public."user" where email = any($1::text[])';
    await db.query(`delete from public.security_events where subject_user_id in (${mine})`, [emails]);
    await db.query('delete from public.failed_login_attempts where email = any($1::text[])', [
      emails,
    ]);
    await db.query('delete from public."user" where email = any($1::text[])', [emails]);
    await db.end();
  });

  describe('what a passkey sign-in is worth', () => {
    it('is aal2 on its own, while the password alone stays aal1', async () => {
      const { key, email, id } = await withPasskey();
      const { res, jar } = await signIn(key);
      expect(res.status).toBe(200);
      expect(JSON.stringify(await res.json())).not.toContain('"token"');
      expect(await whoami(jar)).toMatchObject({ aal2: true });
      expect(await whoami(await passwordSignIn(email))).toMatchObject({ aal2: false });
      await expectEvent(
        "subject_user_id = $1 and type = 'sign_in' and metadata->>'method' = '/passkey/verify-authentication'",
        [id]
      );
      // Sign-up, the passkey, the password: one finished sign-in each.
      await expectEvent("subject_user_id = $1 and type = 'sign_in'", [id], 3);
      await expectEvent("subject_user_id = $1 and type = 'password_accepted'", [id], 0);
    });

    it('opens the admin pages for a super admin with no authenticator app; a password does not', async () => {
      const { key, email, jar } = await withPasskey('super_admin');
      // The session that added it proved no second factor.
      expect(await adminStatus(jar)).toBe(403);
      expect(await adminStatus(await passwordSignIn(email))).toBe(403);
      expect(await adminStatus((await signIn(key)).jar)).toBe(200);
    });

    it('does not make a regular user an admin', async () => {
      const { key } = await withPasskey();
      expect(await adminStatus((await signIn(key)).jar)).toBe(403);
    });
  });

  describe('what the server asks for and refuses', () => {
    it('asks for user verification and a discoverable passkey on SITE_URL, named after the email', async () => {
      const { jar, email } = await newUser();
      const res = await get('/passkey/generate-register-options?name=Laptop', jar);
      expect(await res.json()).toMatchObject({
        rp: { id: 'app.test' },
        user: { name: email },
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      });
      const anonymous = await get('/passkey/generate-authenticate-options', new CookieJar());
      const options = (await anonymous.json()) as Record<string, unknown>;
      expect(options).toMatchObject({ rpId: 'app.test', userVerification: 'required' });
      expect(options.allowCredentials ?? []).toEqual([]);
    });

    it.each([
      ['no user verification', { userVerified: false }],
      ['another origin', { origin: 'https://evil.test' }],
      ['another relying party', { rpId: 'evil.test' }],
      ['another challenge', { challenge: 'AAAA' }],
    ])('refuses %s, adding and signing in', async (_what, breaks) => {
      const { jar, id } = await newUser();
      expect((await add(jar, undefined, {}, breaks)).status).toBe(400);
      expect(await passkeyCount(id)).toBe(0);

      const { key } = await withPasskey();
      const attempt = await signIn(key, breaks);
      expect(attempt.res.status).toBe(401);
      expect(await code(attempt.res)).toBe('AUTHENTICATION_FAILED');
      expect(await whoami(attempt.jar)).toBeNull();
    });

    it('takes a challenge once: a replayed response is refused', async () => {
      const { key } = await withPasskey();
      const jar = new CookieJar();
      await get('/passkey/generate-authenticate-options', jar);
      const challengeCookies = jar.header;
      const { response, res } = await signIn(key, {}, jar);
      expect(res.status).toBe(200);
      const replay = await app.request('/api/auth/passkey/verify-authentication', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: jar.header },
        body: JSON.stringify({ response }),
      });
      expect(replay.status).toBe(400);
      expect(replay.headers.getSetCookie().join()).not.toContain('session_token');
      // Nor under a challenge it did not answer.
      const other = await app.request('/api/auth/passkey/verify-authentication', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: challengeCookies },
        body: JSON.stringify({ response }),
      });
      expect(other.status).toBe(401);
    });

    it('answers an unknown passkey exactly like a bad signature', async () => {
      const { key } = await withPasskey();
      const unknown = (await signIn(new SoftwarePasskey(ORIGIN))).res;
      const answer = [unknown.status, await unknown.json()];
      const malformed = (await signIn(key, { userVerified: false })).res;
      expect([malformed.status, await malformed.json()]).toEqual(answer);
      // Everything right but the signature: another key under this passkey's id.
      const forged = new SoftwarePasskey(ORIGIN, key.id);
      const bad = (await signIn(forged)).res;
      expect([bad.status, await bad.json()]).toEqual(answer);
    });

    it('a banned user gets no session', async () => {
      const { key, id } = await withPasskey();
      await db.query('update public."user" set banned = true where id = $1', [id]);
      const { res, jar } = await signIn(key);
      expect(res.status).toBe(403);
      expect(await whoami(jar)).toBeNull();
    });

    it('an unverified address gets no session once email can be sent', async () => {
      const { key, id } = await withPasskey();
      await db.query('update public."user" set email_verified = false where id = $1', [id]);
      mail.configured = true;
      const { res, jar } = await signIn(key);
      expect(res.status).toBe(403);
      expect(await code(res)).toBe('EMAIL_NOT_VERIFIED');
      expect(await whoami(jar)).toBeNull();
    });

    it('a locked account stays locked: password failures, and wrong codes', async () => {
      const { key, id, email } = await withPasskey();
      await db.query(
        "insert into public.failed_login_attempts (email, ip_address, attempted_at) select $1, '203.0.113.9', now() from generate_series(1, 100)",
        [email]
      );
      const disabled = await signIn(key);
      expect(disabled.res.status).toBe(429);
      expect(await code(disabled.res)).toBe('PASSWORD_SIGN_IN_DISABLED');
      expect(await whoami(disabled.jar)).toBeNull();
      const { rows } = await db.query(
        'select count(*)::int as n from public.failed_login_attempts where email = $1',
        [email]
      );
      expect(rows[0].n).toBe(100); // a refused passkey does not clear them
      await db.query('delete from public.failed_login_attempts where email = $1', [email]);

      await db.query(
        "insert into public.two_factor (secret, backup_codes, user_id, locked_until) values ('s', 'b', $1, now() + interval '5 minutes')",
        [id]
      );
      const locked = await signIn(key);
      expect(await code(locked.res)).toBe('ACCOUNT_TEMPORARILY_LOCKED');
      await db.query("update public.two_factor set locked_until = now() - interval '1 minute' where user_id = $1", [id]);
      expect((await signIn(key)).res.status).toBe(200);
    });

    it('a passkey removed while it signs in gets no session', async () => {
      const { key, id } = await withPasskey();
      const fn = `passkey_race_${randomUUID().slice(0, 8)}`;
      await db.query(`create function public.${fn}() returns trigger language plpgsql security definer as
        $$ begin delete from public.passkey where user_id = '${id}'; return new; end $$`);
      await db.query(
        `create trigger ${fn} after insert on public.session for each row when (new.user_id = '${id}') execute function public.${fn}()`
      );
      try {
        const { res, jar } = await signIn(key);
        expect(res.status).toBe(401);
        expect(await whoami(jar)).toBeNull();
      } finally {
        await db.query(`drop function public.${fn}() cascade`);
      }
    });
  });

  describe('adding and removing', () => {
    it('are recorded, and the owner is told', async () => {
      const user = await newUser();
      mail.configured = true;
      const res = await add(user.jar);
      expect(res.status).toBe(200);
      const { id } = (await res.json()) as { id: string };
      await expectEvent("subject_user_id = $1 and type = 'passkey_added'", [user.id]);
      await vi.waitFor(() => expect(mail.subjects.join()).toContain('A passkey was added'));

      // The account has a second factor now, so removing it takes aal2.
      const refused = await post('/passkey/delete-passkey', { id }, user.jar);
      expect(refused.status).toBe(403);
      expect(await code(refused)).toBe('MFA_REQUIRED');
      await db.query('update public.session set two_factor_verified = true where user_id = $1', [
        user.id,
      ]);
      expect((await post('/passkey/delete-passkey', { id }, user.jar)).status).toBe(200);
      expect(await passkeyCount(user.id)).toBe(0);
      await expectEvent("subject_user_id = $1 and type = 'passkey_removed'", [user.id]);
      await vi.waitFor(() => expect(mail.subjects.join()).toContain('A passkey was removed'));
    });

    it('need a sign-in under 10 minutes old, even at aal2', async () => {
      const { key, passkeyId, id } = await withPasskey();
      const { jar } = await signIn(key);
      await age(jar);
      for (const res of [
        await add(jar),
        await post('/passkey/verify-registration', { response: {} }, jar),
        await post('/passkey/delete-passkey', { id: passkeyId }, jar),
      ]) {
        expect(res.status).toBe(403);
        expect(await code(res)).toBe('REAUTH_REQUIRED');
      }
      expect(await passkeyCount(id)).toBe(1);
    });

    it('an aal1 session cannot add one past an authenticator app, or past another passkey', async () => {
      const withApp = await newUser();
      await enrollTotp(withApp.jar);
      expect((await add(withApp.jar)).status).toBe(200); // aal2: the owner can
      const only = await withPasskey();
      await db.query('update public.session set two_factor_verified = false where user_id = $1', [
        withApp.id,
      ]);
      for (const jar of [withApp.jar, only.jar]) expect(await code(await add(jar))).toBe('MFA_REQUIRED');
      const { jar } = await signIn(only.key);
      expect((await add(jar)).status).toBe(200);
      expect(await passkeyCount(only.id)).toBe(2);
    });

    it('a password alone cannot enroll an authenticator app past a passkey', async () => {
      const { id, key, email } = await withPasskey('super_admin');
      const thief = await passwordSignIn(email);
      const enable = await post('/two-factor/enable', { password: PASSWORD }, thief);
      expect(await code(enable)).toBe('MFA_REQUIRED');
      // Nor finish one it started before the passkey was there.
      await db.query(
        "insert into public.two_factor (secret, backup_codes, user_id, verified) values ('s', 'b', $1, false)",
        [id]
      );
      const confirm = await post('/two-factor/verify-totp', { code: '123456' }, thief);
      expect(await code(confirm)).toBe('MFA_REQUIRED');
      await db.query('delete from public.two_factor where user_id = $1', [id]);
      await enrollTotp((await signIn(key)).jar);
    });

    it('an impersonation session can do neither', async () => {
      const admin = await newUser('super_admin');
      const { jar, passkeyId } = await withPasskey();
      await db.query(
        'update public.session set impersonated_by = $1, two_factor_verified = true where id = $2',
        [admin.id, (await whoami(jar))?.id]
      );
      expect(await code(await add(jar))).toBe('IMPERSONATION_NOT_ALLOWED');
      const res = await post('/passkey/delete-passkey', { id: passkeyId }, jar);
      expect(await code(res)).toBe('IMPERSONATION_NOT_ALLOWED');
    });

    it('adding starts no session, caps the name, and needs one', async () => {
      const { jar, id } = await newUser();
      expect(await code(await add(jar, undefined, { createSession: true }))).toBe(
        'CREATE_SESSION_NOT_ALLOWED'
      );
      expect(await code(await add(jar, undefined, { name: 'x'.repeat(101) }))).toBe(
        'PASSKEY_NAME_TOO_LONG'
      );
      expect((await add(new CookieJar())).status).toBe(401);
      expect(await passkeyCount(id)).toBe(0);
    });

    it("cannot remove another user's passkey, or claim it", async () => {
      const victim = await withPasskey();
      const other = await withPasskey();
      const { jar } = await signIn(other.key);
      const res = await post('/passkey/delete-passkey', { id: victim.passkeyId }, jar);
      expect(res.status).toBe(401);
      expect((await add(jar, victim.key)).status).toBe(500);
      const { rows } = await db.query('select user_id from public.passkey where id = $1', [
        victim.passkeyId,
      ]);
      expect(rows).toEqual([{ user_id: victim.id }]);
    });

    it('a session ended while it adds a passkey leaves none behind', async () => {
      const { jar, id } = await newUser();
      const fn = `passkey_race_${randomUUID().slice(0, 8)}`;
      await db.query(`create function public.${fn}() returns trigger language plpgsql security definer as
        $$ begin delete from public.session where user_id = '${id}'; return new; end $$`);
      await db.query(
        `create trigger ${fn} after insert on public.passkey for each row when (new.user_id = '${id}') execute function public.${fn}()`
      );
      try {
        const res = await add(jar);
        expect(res.status).toBe(401);
        expect(await code(res)).toBe('SESSION_EXPIRED');
        expect(await passkeyCount(id)).toBe(0);
      } finally {
        await db.query(`drop function public.${fn}() cascade`);
      }
    });
  });

  describe('what takes them away', () => {
    const reset = async (email: string) => {
      mail.urls = [];
      expect((await post('/request-password-reset', { email })).status).toBe(200);
      await vi.waitFor(() => expect(mail.urls).toHaveLength(1));
      const token = new URL(mail.urls[0]).pathname.split('/').pop();
      const res = await post('/reset-password', { newPassword: `${PASSWORD}-2`, token });
      expect(res.status).toBe(200);
    };

    it('a password reset, except the only second factor of a super admin', async () => {
      const user = await withPasskey();
      await reset(user.email);
      expect((await signIn(user.key)).res.status).toBe(401);
      expect(await passkeyCount(user.id)).toBe(0);
      await expectEvent("subject_user_id = $1 and type = 'passkey_removed'", [user.id]);

      const admin = await withPasskey('super_admin');
      await reset(admin.email);
      expect(await passkeyCount(admin.id)).toBe(1);
      // With an authenticator app as well, the app still guards the account.
      await enrollAfterReset(admin.key);
      await reset(admin.email);
      expect(await passkeyCount(admin.id)).toBe(0);
    });

    /** Enroll an app from a passkey session, with the password the reset set. */
    const enrollAfterReset = async (key: SoftwarePasskey) => {
      const { jar } = await signIn(key);
      const enable = await post('/two-factor/enable', { password: `${PASSWORD}-2` }, jar);
      const { totpURI } = (await enable.json()) as { totpURI: string };
      expect((await post('/two-factor/verify-totp', { code: totpCode(totpURI) }, jar)).status).toBe(
        200
      );
    };

    it('deleting the account', async () => {
      const { id } = await withPasskey();
      await db.query('delete from public."user" where id = $1', [id]);
      expect(await passkeyCount(id)).toBe(0);
    });

    it('the real owner proving an address nobody had verified', async () => {
      for (const prove of [
        (u: User) => dropUnprovenSecondFactor(u.email),
        (u: User) => secureSocialLink({ userId: u.id, providerId: 'google' }),
      ]) {
        const squatter = await withPasskey();
        await db.query('update public."user" set email_verified = false where id = $1', [
          squatter.id,
        ]);
        await prove(squatter);
        expect(await passkeyCount(squatter.id)).toBe(0);
      }
    });
  });
});
