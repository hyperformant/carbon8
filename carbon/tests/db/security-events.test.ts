import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { auth } from '@server/auth';
import { adminDb } from '@server/db/client';
import { recordAuditEvent } from '@server/lib/audit-log';
import { csrfProtection } from '@server/middleware/csrf';
import { sessionMiddleware } from '@server/middleware/session';
import { adminAuditLogRoutes } from '@server/routes/v1/admin/audit-log';
import { v1Routes } from '@server/routes/v1/index';
import type { HonoVariables } from '@server/types';
import { AUDIT_EVENT_TYPES } from '../../src/shared/audit-log';
import { appWithUser } from '../_helpers/app';
import { AAL2_SESSION } from '../_helpers/factories';
import { totpCode } from '../_helpers/totp';
import {
  asUser,
  CookieJar,
  cleanupTestData,
  connectTestDb,
  createOrgWithOwner,
  createTestUser,
  dbTestsEnabled,
  type TestUser,
} from './_helpers';

/**
 * The security audit log against the real engine: the table takes every
 * event type, it is append-only for the app's roles, only super admins read
 * it, metadata never keeps a secret, the auth flows write their events, and
 * the new-device alert goes out only for an unseen IP and user agent.
 */

// SMTP is off when the auth module loads (so sign-up needs no verified
// email) and switched on for the alert checks; sends are captured.
const mail = vi.hoisted(() => ({
  configured: false,
  sent: [] as { to: string; subject: string; html: string }[],
  authUrls: [] as string[],
}));
vi.mock('@server/lib/email', () => ({
  isEmailConfigured: () => mail.configured,
  sendEmail: async (o: { to: string; subject: string; html: string }) => {
    mail.sent.push(o);
    return {};
  },
}));
vi.mock('@server/auth/email', () => ({
  sendAuthEmail: async (_kind: string, _to: string, url: string) => {
    mail.authUrls.push(url);
  },
  magicLinkAvailable: () => false,
}));
vi.mock('@server/lib/mfa-settings', () => ({ isMfaGloballyEnabled: async () => false }));

// DELETE /me needs a session under 10 minutes old.
const FRESH_SESSION = { createdAt: new Date() } as unknown as HonoVariables['session'];
const ORIGIN = 'http://app.test';
const PASSWORD = 'correct-horse-battery';
const NEW_PASSWORD = 'correct-horse-battery-staple';
const UA = 'Mozilla/5.0 (security-events test)';

function buildApp() {
  const app = new Hono<{ Variables: HonoVariables }>();
  app.use('/api/*', csrfProtection());
  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));
  app.use('/api/*', sessionMiddleware);
  app.route('/api/v1/admin/audit-log', adminAuditLogRoutes);
  return app;
}

type EventRow = {
  type: string;
  actor_user_id: string | null;
  subject_user_id: string | null;
  ip: string | null;
  user_agent: string | null;
  metadata: Record<string, unknown>;
};

describe.skipIf(!dbTestsEnabled)('security_events (real database)', () => {
  let db: pg.Client;
  const userIds: string[] = [];
  const emails: string[] = [];
  let admin: TestUser;
  let member: TestUser;

  const eventsFor = async (userId: string, type?: string) =>
    (
      await db.query<EventRow>(
        `select type, actor_user_id, subject_user_id, host(ip) as ip, user_agent, metadata
         from public.security_events where subject_user_id = $1 ${type ? 'and type = $2' : ''}
         order by occurred_at`,
        type ? [userId, type] : [userId]
      )
    ).rows;

  beforeAll(async () => {
    db = await connectTestDb();
    admin = await createTestUser(db, { role: 'super_admin' });
    member = await createTestUser(db);
    userIds.push(admin.id, member.id);
  });

  afterAll(async () => {
    const { rows } = await db.query<{ id: string }>(
      'select id from public."user" where email = any($1::text[])',
      [emails]
    );
    const all = [...userIds, ...rows.map((r) => r.id)];
    await db.query(
      'delete from public.security_events where subject_user_id = any($1::uuid[]) or actor_user_id = any($1::uuid[]) or metadata->>$2 = any($3::text[])',
      [all, 'email', emails]
    );
    await db.query('delete from public.failed_login_attempts where email = any($1::text[])', [
      emails,
    ]);
    await cleanupTestData(db, { userIds: all, orgIds: [] });
    await db.end();
  });

  it('takes every event type the shared list names, through the app role', async () => {
    for (const type of AUDIT_EVENT_TYPES) {
      await recordAuditEvent({ type, actorUserId: admin.id, subjectUserId: member.id });
    }
    const types = (await eventsFor(member.id)).map((r) => r.type);
    expect(new Set(types)).toEqual(new Set(AUDIT_EVENT_TYPES));
    await expect(
      db.query("insert into public.security_events (type) values ('made_up')")
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('is append-only: the app role inserts and reads, never updates or deletes', async () => {
    await expect(
      adminDb.execute(`update public.security_events set type = 'sign_in'`)
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    await expect(adminDb.execute('delete from public.security_events')).rejects.toMatchObject({
      cause: { code: '42501' },
    });
    await expect(adminDb.execute('truncate public.security_events')).rejects.toMatchObject({
      cause: { code: '42501' },
    });
  });

  it('a user request cannot write it, and only a super admin reads it', async () => {
    for (const statement of [
      "insert into public.security_events (type) values ('sign_in')",
      "update public.security_events set type = 'sign_in'",
      'delete from public.security_events',
    ]) {
      await expect(asUser(db, admin.id, (c) => c.query(statement))).rejects.toMatchObject({
        code: '42501',
      });
    }
    const read = (userId: string | null) =>
      asUser(db, userId, async (c) => {
        const { rows } = await c.query(
          'select count(*)::int as n from public.security_events where subject_user_id = $1',
          [member.id]
        );
        return rows[0].n as number;
      });
    expect(await read(member.id)).toBe(0);
    expect(await read(null)).toBe(0);
    expect(await read(admin.id)).toBeGreaterThan(0);
  });

  it('never stores a metadata key that could hold a secret', async () => {
    // No foreign key: any id will do, and this one has no other events.
    const subject = randomUUID();
    userIds.push(subject);
    await recordAuditEvent({
      type: 'password_changed',
      subjectUserId: subject,
      metadata: {
        password: 'p',
        newPassword: 'p',
        token: 't',
        sessionToken: 't',
        totpSecret: 's',
        code: '123456',
        backupCodes: 'a,b',
        nested: { password: 'p' },
        kept: 'yes',
      },
    });
    const [row] = await eventsFor(subject, 'password_changed');
    expect(row.metadata).toEqual({ kept: 'yes' });
  });

  it('the retention job deletes events past 365 days and keeps newer ones', async () => {
    const { rows } = await db.query<{ command: string; schedule: string }>(
      "select command, schedule from cron.job where jobname = 'cleanup-security-events'"
    );
    expect(rows[0].command).toContain("interval '365 days'");
    const subject = randomUUID();
    userIds.push(subject);
    await db.query(
      `insert into public.security_events (type, subject_user_id, occurred_at) values
       ('sign_out', $1, now() - interval '366 days'), ('sign_out', $1, now() - interval '364 days')`,
      [subject]
    );
    await db.query(rows[0].command);
    expect(await eventsFor(subject, 'sign_out')).toHaveLength(1);
  });

  it('the organization and account routes record invites, roles, removals and deletion', async () => {
    mail.configured = false;
    const owner = await createTestUser(db);
    const joiner = await createTestUser(db);
    const decliner = await createTestUser(db);
    const cancelled = await createTestUser(db);
    userIds.push(owner.id, joiner.id, decliner.id, cancelled.id);
    const orgId = await createOrgWithOwner(db, owner);
    const as = (u: TestUser) =>
      appWithUser({ name: 'T', emailVerified: true, ...u }, '/api/v1', v1Routes, FRESH_SESSION);
    const send = (u: TestUser, method: string, path: string, body?: unknown) =>
      as(u).request(path, {
        method,
        headers: { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    const pendingId = async (u: TestUser) =>
      ((await (await as(u).request('/api/v1/invitations')).json()) as { invitations: { id: string }[] })
        .invitations[0].id;

    for (const u of [joiner, decliner, cancelled]) {
      expect(
        (await send(owner, 'POST', `/api/v1/organizations/${orgId}/members`, { email: u.email })).status
      ).toBe(202);
    }
    expect((await send(joiner, 'POST', `/api/v1/invitations/${await pendingId(joiner)}/accept`)).status).toBe(200);
    expect((await send(decliner, 'POST', `/api/v1/invitations/${await pendingId(decliner)}/decline`)).status).toBe(200);
    expect(
      (await send(owner, 'PATCH', `/api/v1/organizations/${orgId}/members/${joiner.id}`, { role: 'ADMIN' }))
        .status
    ).toBe(200);
    expect((await send(owner, 'DELETE', `/api/v1/organizations/${orgId}/members/${joiner.id}`)).status).toBe(200);
    const cancelPath = `/api/v1/organizations/${orgId}/invitations/${await pendingId(cancelled)}`;
    expect((await send(decliner, 'DELETE', cancelPath)).status).toBe(404);
    expect((await send(owner, 'DELETE', cancelPath)).status).toBe(204);
    expect((await send(joiner, 'DELETE', '/api/v1/me')).status).toBe(200);

    const types = async (u: TestUser) => {
      await vi.waitFor(async () => expect((await eventsFor(u.id)).length).toBeGreaterThan(0));
      return (await eventsFor(u.id)).map((r) => r.type);
    };
    await vi.waitFor(async () =>
      expect(await types(joiner)).toEqual([
        'org_invitation_created',
        'org_invitation_accepted',
        'role_changed',
        'org_member_removed',
        'account_deleted',
      ])
    );
    expect(await types(decliner)).toEqual(['org_invitation_created', 'org_invitation_declined']);
    await vi.waitFor(async () =>
      expect(await types(cancelled)).toEqual(['org_invitation_created', 'org_invitation_cancelled'])
    );
    const [cancel] = await eventsFor(cancelled.id, 'org_invitation_cancelled');
    expect(cancel).toMatchObject({
      actor_user_id: owner.id,
      metadata: { email: cancelled.email, role: 'MEMBER' },
    });
    const [role] = await eventsFor(joiner.id, 'role_changed');
    expect(role).toMatchObject({
      actor_user_id: owner.id,
      metadata: { scope: 'organization', from: 'MEMBER', to: 'ADMIN' },
    });
  });

  describe('the auth flows', () => {
    const app = buildApp();
    const email = `security-events-${randomUUID()}@example.test`;
    emails.push(email);
    const jar = new CookieJar();
    let userId = '';

    const post = (path: string, body: unknown, ip: string, cookie = '') =>
      app.request(path, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          'user-agent': UA,
          'x-forwarded-for': ip,
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      });

    const until = (fn: () => Promise<unknown>) => vi.waitFor(fn, { timeout: 5000, interval: 50 });

    it('records the first sign-in (sign-up) with its IP and agent, and sends no alert', async () => {
      mail.configured = true;
      mail.sent = [];
      const res = jar.take(
        await post('/api/auth/sign-up/email', { email, password: PASSWORD, name: 'SE' }, '203.0.113.50')
      );
      expect(res.status).toBe(200);
      const { rows } = await db.query<{ id: string }>('select id from public."user" where email = $1', [
        email,
      ]);
      userId = rows[0].id;
      await until(async () => expect(await eventsFor(userId, 'sign_in')).toHaveLength(1));
      const [event] = await eventsFor(userId, 'sign_in');
      expect(event).toMatchObject({ actor_user_id: userId, ip: '203.0.113.50', user_agent: UA });
      expect(event.metadata).toEqual({ method: '/sign-up/email' });
      expect(mail.sent).toEqual([]);
    });

    it('alerts on a sign-in from a new IP, not from a known one', async () => {
      mail.sent = [];
      await post('/api/auth/sign-in/email', { email, password: PASSWORD }, '203.0.113.50');
      await until(async () => expect(await eventsFor(userId, 'sign_in')).toHaveLength(2));
      expect(mail.sent).toEqual([]);

      jar.take(await post('/api/auth/sign-in/email', { email, password: PASSWORD }, '198.51.100.7'));
      await until(() => expect(mail.sent).toHaveLength(1));
      expect(mail.sent[0]).toMatchObject({ to: email, subject: expect.stringMatching(/New sign-in/) });
      expect(mail.sent[0].html).toContain('198.51.100.7');
      expect(mail.sent[0].html).not.toContain('\u2014');
    });

    it('records a wrong password with the account resolved, then the lockout', async () => {
      const ip = '192.0.2.77';
      for (let i = 0; i < 5; i++) {
        const res = await post('/api/auth/sign-in/email', { email, password: 'wrong-password' }, ip);
        expect(res.status).toBe(401);
      }
      await until(async () => expect(await eventsFor(userId, 'account_locked')).toHaveLength(1));
      const failed = await eventsFor(userId, 'sign_in_failed');
      expect(failed).toHaveLength(5);
      expect((await eventsFor(userId, 'account_locked'))[0].metadata).toEqual({
        email,
        reason: 'pair',
        remainingMinutes: 15,
      });
      expect(failed[0].metadata).toEqual({ email });
      expect(JSON.stringify(failed)).not.toContain('wrong-password');
    });

    it('records a failed sign-in for an email with no account, keeping only the email', async () => {
      const nobody = `nobody-${randomUUID()}@example.test`;
      emails.push(nobody);
      await post('/api/auth/sign-in/email', { email: nobody, password: 'whatever-pw' }, '192.0.2.78');
      await until(async () => {
        const { rows } = await db.query<EventRow>(
          "select subject_user_id from public.security_events where type = 'sign_in_failed' and metadata->>'email' = $1",
          [nobody]
        );
        expect(rows).toEqual([{ subject_user_id: null }]);
      });
    });

    it('records a password change and alerts the owner, without the passwords', async () => {
      mail.sent = [];
      const res = jar.take(
        await post(
          '/api/auth/change-password',
          { currentPassword: PASSWORD, newPassword: NEW_PASSWORD },
          '198.51.100.7',
          jar.header
        )
      );
      expect(res.status).toBe(200);
      await until(async () => expect(await eventsFor(userId, 'password_changed')).toHaveLength(1));
      await until(() => expect(mail.sent).toHaveLength(1));
      expect(mail.sent[0].subject).toMatch(/password was changed/);
      const all = JSON.stringify(await eventsFor(userId));
      expect(all).not.toContain(PASSWORD);
      expect(all).not.toContain(NEW_PASSWORD);
    });

    it('the admin route finds the account by email, failed sign-ins included', async () => {
      const admins = appWithUser(
        { id: admin.id, role: 'super_admin' },
        '/api/v1/admin/audit-log',
        adminAuditLogRoutes,
        AAL2_SESSION
      );
      const list = async (query: string) => {
        const res = await admins.request(`/api/v1/admin/audit-log?${query}`);
        expect(res.status).toBe(200);
        return (await res.json()) as {
          events: { type: string; subjectEmail: string | null }[];
          pagination: { total: number };
        };
      };
      const byEmail = await list(`user=${encodeURIComponent(email.toUpperCase())}`);
      expect(byEmail.events.every((e) => e.subjectEmail === email)).toBe(true);
      expect(new Set(byEmail.events.map((e) => e.type))).toEqual(
        new Set(['sign_in', 'sign_in_failed', 'account_locked', 'password_changed'])
      );
      const failed = await list(`user=${userId}&type=sign_in_failed`);
      expect(failed.pagination.total).toBe(5);
      const future = await list(`user=${userId}&from=2999-01-01`);
      expect(future.events).toEqual([]);
    });

    describe('an account with two-factor', () => {
      const HOME = '203.0.113.60';
      const second = `security-events-2fa-${randomUUID()}@example.test`;
      emails.push(second);
      let id = '';
      let totpURI = '';
      let backupCodes: string[] = [];

      const password = async (ip: string, browser = new CookieJar()) => {
        const res = browser.take(
          await post(
            '/api/auth/sign-in/email',
            { email: second, password: PASSWORD },
            ip,
            browser.header
          )
        );
        expect(res.status).toBe(200);
        return { browser, body: (await res.json()) as { twoFactorRedirect?: boolean } };
      };
      const finish = async (browser: CookieJar, ip: string, trustDevice = false) => {
        const path = '/api/auth/two-factor/verify-backup-code';
        const code = backupCodes.pop();
        const res = await post(path, { code, trustDevice }, ip, browser.header);
        expect(browser.take(res).status).toBe(200);
      };
      const steps = async () =>
        (await eventsFor(id))
          .filter((e) => e.type === 'sign_in' || e.type === 'password_accepted')
          .map((e) => e.type);
      const lastSignIn = async () =>
        (
          await db.query<{ at: Date }>('select last_sign_in_at as at from public."user" where id = $1', [id])
        ).rows[0].at.getTime();
      const reset = async () => {
        mail.sent = [];
        await db.query(
          "delete from public.security_events where subject_user_id = $1 and type = 'password_accepted'",
          [id]
        );
      };

      it('enrolling records no second sign-in', async () => {
        mail.configured = false;
        const browser = new CookieJar();
        browser.take(
          await post('/api/auth/sign-up/email', { email: second, password: PASSWORD, name: 'S' }, HOME)
        );
        const enable = browser.take(
          await post('/api/auth/two-factor/enable', { password: PASSWORD }, HOME, browser.header)
        );
        ({ totpURI, backupCodes } = (await enable.json()) as {
          totpURI: string;
          backupCodes: string[];
        });
        const confirm = await post(
          '/api/auth/two-factor/verify-totp',
          { code: totpCode(totpURI) },
          HOME,
          browser.header
        );
        expect(confirm.status).toBe(200);
        const { rows } = await db.query<{ id: string }>('select id from public."user" where email = $1', [
          second,
        ]);
        id = rows[0].id;
        await until(async () => expect(await eventsFor(id, 'two_factor_enabled')).toHaveLength(1));
        expect(await steps()).toEqual(['sign_in']);
        mail.configured = true;
      });

      it('a password alone is password_accepted: no sign-in, and no new last sign-in time', async () => {
        await reset();
        const before = await lastSignIn();
        const { browser, body } = await password(HOME);
        expect(body.twoFactorRedirect).toBe(true);
        await until(async () => expect(await steps()).toEqual(['sign_in', 'password_accepted']));
        expect((await eventsFor(id, 'password_accepted'))[0]).toMatchObject({
          actor_user_id: null,
          ip: HOME,
          user_agent: UA,
          metadata: { newDevice: false },
        });
        expect(await lastSignIn()).toBe(before);

        await finish(browser, HOME);
        await until(async () =>
          expect(await steps()).toEqual(['sign_in', 'password_accepted', 'sign_in'])
        );
        expect((await eventsFor(id, 'sign_in'))[1]).toMatchObject({
          actor_user_id: id,
          metadata: { method: '/two-factor/verify-backup-code' },
        });
        expect(await lastSignIn()).toBeGreaterThan(before);
        expect(mail.sent).toEqual([]);
      });

      it('a new device alerts at the password, truthfully, and not again at the code', async () => {
        await reset();
        const { browser } = await password('198.51.100.61');
        await until(() => expect(mail.sent).toHaveLength(1));
        expect(mail.sent[0]).toMatchObject({
          to: second,
          subject: expect.stringMatching(/password was used on a new device/),
        });
        expect(mail.sent[0].html).toContain('had not been entered');
        // The same person starting over is still the same sign-in.
        await password('198.51.100.61', browser);
        await until(async () => expect(await eventsFor(id, 'password_accepted')).toHaveLength(2));

        const before = (await eventsFor(id, 'sign_in')).length;
        await finish(browser, '198.51.100.61');
        await until(async () => expect(await eventsFor(id, 'sign_in')).toHaveLength(before + 1));
        await new Promise((r) => setTimeout(r, 200));
        expect(mail.sent).toHaveLength(1);
      });

      it('a password alone never makes a device known', async () => {
        await reset();
        const thief = '198.51.100.62';
        await password(thief);
        await until(() => expect(mail.sent).toHaveLength(1));
        await db.query(
          "update public.security_events set occurred_at = now() - interval '1 day' where subject_user_id = $1 and type = 'password_accepted'",
          [id]
        );
        await password(thief);
        await until(() => expect(mail.sent).toHaveLength(2));
      });

      it('a code entered from another network than a known password step alerts', async () => {
        await reset();
        const { browser } = await password(HOME);
        await until(async () => expect(await eventsFor(id, 'password_accepted')).toHaveLength(1));
        await finish(browser, '198.51.100.63', true);
        await until(() => expect(mail.sent).toHaveLength(1));
        expect(mail.sent[0].subject).toMatch(/New sign-in/);

        // A trusted browser is asked for no code, so its password finishes the sign-in.
        await reset();
        const before = (await eventsFor(id, 'sign_in')).length;
        expect((await password(HOME, browser)).body.twoFactorRedirect).toBeUndefined();
        await until(async () => expect(await eventsFor(id, 'sign_in')).toHaveLength(before + 1));
        expect(await eventsFor(id, 'password_accepted')).toEqual([]);
      });
    });

    it('records sign-out', async () => {
      const res = await post('/api/auth/sign-out', {}, '198.51.100.7', jar.header);
      expect(res.status).toBe(200);
      await until(async () => expect(await eventsFor(userId, 'sign_out')).toHaveLength(1));
    });

    it('a password reset records both steps, alerts the owner and forgets the failures', async () => {
      const failures = async () =>
        (await db.query('select 1 from public.failed_login_attempts where email = $1', [email]))
          .rowCount;
      await post('/api/auth/sign-in/email', { email, password: 'wrong-password' }, '192.0.2.79');
      expect(await failures()).toBeGreaterThan(0);

      mail.sent = [];
      mail.authUrls = [];
      const ask = (to: string) =>
        post('/api/auth/request-password-reset', { email: to }, '198.51.100.7');
      const known = await ask(email);
      const unknown = await ask(`nobody-${randomUUID()}@example.test`);
      expect(known.status).toBe(200);
      expect([unknown.status, await unknown.json()]).toEqual([200, await known.json()]);
      await until(async () =>
        expect(await eventsFor(userId, 'password_reset_requested')).toHaveLength(1)
      );

      const token = new URL(mail.authUrls[0]).pathname.split('/').pop() as string;
      const newPassword = 'another-correct-horse-battery';
      const res = await post('/api/auth/reset-password', { token, newPassword }, '198.51.100.7');
      expect(res.status).toBe(200);
      expect(await failures()).toBe(0);
      await until(async () =>
        expect(await eventsFor(userId, 'password_reset_completed')).toHaveLength(1)
      );
      await until(() => expect(mail.sent).toHaveLength(1));
      expect(mail.sent[0].subject).toMatch(/password was changed/);
      const all = JSON.stringify(await eventsFor(userId));
      expect(all).not.toContain(token);
      expect(all).not.toContain(newPassword);
    });
  });
});
