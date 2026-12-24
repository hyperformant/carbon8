import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@server/auth';
import { appWithUser } from '../_helpers/app';
import {
  addMembership,
  asUser,
  cleanupTestData,
  connectTestDb,
  createOrgWithOwner,
  createTestUser,
  dbTestsEnabled,
  type TestUser,
} from './_helpers';

/**
 * Organization invitations against a real database: the invite route is no
 * account oracle, an invitee joins only by accepting as the owner of the
 * (verified) email, re-invites are idempotent, expired ones are dead, and RLS
 * keeps invitations to the org's owners and admins.
 */

const mail = vi.hoisted(() => ({ smtp: true, sendEmail: vi.fn(async () => ({})) }));
vi.mock('@server/lib/email', () => ({
  isEmailConfigured: () => mail.smtp,
  sendEmail: mail.sendEmail,
}));

const { v1Routes } = await import('@server/routes/v1/index');

describe.skipIf(!dbTestsEnabled)('organization invitations (real database)', () => {
  let db: pg.Client;
  const userIds: string[] = [];
  const orgIds: string[] = [];
  let owner: TestUser;
  let orgId: string;

  const newUser = async (verified = true) => {
    const u = await createTestUser(db);
    userIds.push(u.id);
    await db.query('update public."user" set email_verified = $2 where id = $1', [u.id, verified]);
    return { ...u, emailVerified: verified };
  };
  const as = (u: (TestUser & { emailVerified?: boolean }) | null) =>
    appWithUser(u ? ({ name: 'Tester', emailVerified: true, ...u } as Partial<AuthUser>) : null, '/api/v1', v1Routes);
  const post = (u: TestUser, path: string, body?: unknown) =>
    as(u).request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const invite = (email: string, role = 'MEMBER', by: TestUser = owner) =>
    post(by, `/api/v1/organizations/${orgId}/members`, { email, role });
  const invitationsOf = async (u: TestUser) =>
    (await (await as(u).request('/api/v1/invitations')).json()) as {
      invitations: Array<{ id: string; role: string; organizationName: string }>;
      verifyEmail: boolean;
    };
  const isMember = async (u: TestUser) =>
    (
      await db.query('select 1 from public.memberships where organization_id = $1 and user_id = $2', [
        orgId,
        u.id,
      ])
    ).rowCount === 1;

  beforeAll(async () => {
    db = await connectTestDb();
  });

  beforeEach(async () => {
    mail.smtp = true;
    mail.sendEmail.mockClear();
    owner = await newUser();
    orgId = await createOrgWithOwner(db, owner);
    orgIds.push(orgId);
  });

  afterAll(async () => {
    await cleanupTestData(db, { userIds, orgIds });
    await db.end();
  });

  it('answers the same for an email with an account and one without, and adds nobody', async () => {
    const existing = await newUser();
    const known = await invite(existing.email.toUpperCase());
    const unknown = await invite(`nobody-${randomUUID()}@example.test`);
    expect([known.status, unknown.status]).toEqual([202, 202]);
    expect(await known.json()).toEqual(await unknown.json());
    expect(await isMember(existing)).toBe(false);
    // Two emails, with the wording for each case.
    expect(mail.sendEmail).toHaveBeenCalledTimes(2);
  });

  it('a re-invite while pending is a no-op: no second row, no second email', async () => {
    const email = `again-${randomUUID()}@example.test`;
    expect((await invite(email)).status).toBe(202);
    expect((await invite(email, 'ADMIN')).status).toBe(202);
    const { rows } = await db.query(
      'select role from public.organization_invitations where organization_id = $1 and email = $2',
      [orgId, email]
    );
    expect(rows).toEqual([{ role: 'MEMBER' }]);
    expect(mail.sendEmail).toHaveBeenCalledTimes(1);
  });

  it('the invitee accepts as the owner of the verified email and joins with the invited role', async () => {
    const invitee = await newUser();
    await invite(invitee.email, 'ADMIN');
    const { invitations } = await invitationsOf(invitee);
    expect(invitations).toHaveLength(1);
    expect(invitations[0].role).toBe('ADMIN');

    // Someone else cannot take it, even knowing the id.
    const other = await newUser();
    expect((await post(other, `/api/v1/invitations/${invitations[0].id}/accept`)).status).toBe(404);

    const res = await post(invitee, `/api/v1/invitations/${invitations[0].id}/accept`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ organizationId: orgId });
    const { rows } = await db.query(
      'select role from public.memberships where organization_id = $1 and user_id = $2',
      [orgId, invitee.id]
    );
    expect(rows).toEqual([{ role: 'ADMIN' }]);
    expect((await invitationsOf(invitee)).invitations).toEqual([]);
  });

  it('an unverified email cannot see or accept invitations while SMTP is set up', async () => {
    const invitee = await newUser(false);
    await invite(invitee.email);
    const [{ id }] = (
      await db.query('select id from public.organization_invitations where email = $1', [invitee.email])
    ).rows;
    expect(await invitationsOf(invitee)).toEqual({ invitations: [], verifyEmail: true });
    const res = await as(invitee).request(`/api/v1/invitations/${id}/accept`, { method: 'POST' });
    expect(res.status).toBe(403);
    expect(await isMember(invitee)).toBe(false);

    // Without SMTP nobody can verify, so the email alone is enough (documented trade-off).
    mail.smtp = false;
    expect((await as(invitee).request(`/api/v1/invitations/${id}/accept`, { method: 'POST' })).status).toBe(200);
  });

  it('declining removes the invitation without joining', async () => {
    const invitee = await newUser();
    await invite(invitee.email);
    const [{ id }] = (await invitationsOf(invitee)).invitations;
    expect((await post(invitee, `/api/v1/invitations/${id}/decline`)).status).toBe(200);
    expect(await isMember(invitee)).toBe(false);
    expect((await invitationsOf(invitee)).invitations).toEqual([]);
  });

  it('an admin cancels a pending invitation; a member or another org cannot, and it cannot be accepted after', async () => {
    const admin = await newUser();
    await addMembership(db, orgId, admin, 'ADMIN');
    const member = await newUser();
    await addMembership(db, orgId, member, 'MEMBER');
    const otherOwner = await newUser();
    const otherOrg = await createOrgWithOwner(db, otherOwner);
    orgIds.push(otherOrg);
    const invitee = await newUser();
    await invite(invitee.email);
    const [{ id }] = (await invitationsOf(invitee)).invitations;
    const cancel = (u: TestUser, org = orgId, inv = id) =>
      as(u).request(`/api/v1/organizations/${org}/invitations/${inv}`, { method: 'DELETE' });

    // One answer for a member, another org's owner (by either path) and a made-up id.
    const denied = [
      await cancel(member),
      await cancel(otherOwner),
      await cancel(otherOwner, otherOrg),
      await cancel(admin, orgId, randomUUID()),
    ];
    expect(denied.map((r) => r.status)).toEqual([404, 404, 404, 404]);
    expect(new Set(await Promise.all(denied.map((r) => r.text()))).size).toBe(1);
    expect((await invitationsOf(invitee)).invitations).toHaveLength(1);

    mail.sendEmail.mockClear();
    const res = await cancel(admin);
    expect(res.status).toBe(204);
    expect(mail.sendEmail).not.toHaveBeenCalled();
    expect((await invitationsOf(invitee)).invitations).toEqual([]);
    expect((await post(invitee, `/api/v1/invitations/${id}/accept`)).status).toBe(404);
    expect(await isMember(invitee)).toBe(false);
  });

  it('an expired invitation cannot be accepted, and the next invite refreshes it', async () => {
    const invitee = await newUser();
    await invite(invitee.email);
    const [{ id }] = (await invitationsOf(invitee)).invitations;
    await db.query(
      "update public.organization_invitations set expires_at = now() - interval '1 second' where id = $1",
      [id]
    );
    expect((await invitationsOf(invitee)).invitations).toEqual([]);
    expect((await post(invitee, `/api/v1/invitations/${id}/accept`)).status).toBe(404);

    mail.sendEmail.mockClear();
    await invite(invitee.email);
    expect(mail.sendEmail).toHaveBeenCalledTimes(1);
    expect((await post(invitee, `/api/v1/invitations/${id}/accept`)).status).toBe(200);
  });

  it('admins see pending invitations in the members list; members do not', async () => {
    const member = await newUser();
    await addMembership(db, orgId, member, 'MEMBER');
    const email = `listed-${randomUUID()}@example.test`;
    await invite(email);
    const asOwner = await (await as(owner).request(`/api/v1/organizations/${orgId}/members`)).json();
    expect(asOwner.invitations.map((i: { email: string }) => i.email)).toEqual([email]);
    const asMember = await (await as(member).request(`/api/v1/organizations/${orgId}/members`)).json();
    expect(asMember.invitations).toEqual([]);
  });

  describe('RLS', () => {
    const insert = (by: TestUser, org: string, role: string, invitedBy = by.id) =>
      asUser(db, by.id, (c) =>
        c.query(
          `insert into public.organization_invitations (organization_id, email, role, invited_by, expires_at)
           values ($1, $2, $3, $4, now() + interval '7 days')`,
          [org, `rls-${randomUUID()}@example.test`, role, invitedBy]
        )
      );

    it('a member, or an admin of another org, cannot invite', async () => {
      const member = await newUser();
      await addMembership(db, orgId, member, 'MEMBER');
      await expect(insert(member, orgId, 'MEMBER')).rejects.toThrow(/row-level security/);
      const otherOwner = await newUser();
      orgIds.push(await createOrgWithOwner(db, otherOwner));
      await expect(insert(otherOwner, orgId, 'MEMBER')).rejects.toThrow(/row-level security/);
    });

    it('nobody invites an OWNER, or in someone else\'s name', async () => {
      await expect(insert(owner, orgId, 'OWNER')).rejects.toThrow();
      const other = await newUser();
      await expect(insert(owner, orgId, 'MEMBER', other.id)).rejects.toThrow(/row-level security/);
      await expect(insert(owner, orgId, 'ADMIN')).resolves.toBeDefined();
    });

    it('a member cannot read the org\'s invitations', async () => {
      await invite(`hidden-${randomUUID()}@example.test`);
      const member = await newUser();
      await addMembership(db, orgId, member, 'MEMBER');
      const { rows } = await asUser(db, member.id, (c) =>
        c.query('select * from public.organization_invitations where organization_id = $1', [orgId])
      );
      expect(rows).toEqual([]);
    });
  });
});
