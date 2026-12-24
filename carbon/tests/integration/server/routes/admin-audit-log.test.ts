import type { AuthUser as User } from '@server/auth';
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HonoVariables } from '@server/types';
import { queryChain } from '../../../_helpers/drizzle-mock';
import { AAL2_SESSION } from '../../../_helpers/factories';

const db = vi.hoisted(() => ({
  pages: [] as unknown[],
  totals: [] as unknown[],
  fail: false,
  selects: 0,
}));

// The route runs two selects per request: the page of rows, then the count.
vi.mock('@server/db/client', () => ({
  adminDb: {
    select: () => {
      const n = db.selects++;
      return queryChain(() => {
        if (db.fail) throw new Error('db down');
        return n % 2 === 0 ? db.pages : db.totals;
      });
    },
  },
}));
vi.mock('@server/lib/mfa-settings', () => ({ isMfaGloballyEnabled: async () => false }));
vi.mock('@server/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const { adminAuditLogRoutes } = await import('@server/routes/v1/admin/audit-log');

function appWithUser(user: Partial<User> | null, session = AAL2_SESSION) {
  const app = new Hono<{ Variables: HonoVariables }>();
  app.use('*', async (c, next) => {
    // biome-ignore lint/suspicious/noExplicitAny: minimal injected user
    c.set('user', (user as any) ?? null);
    c.set('session', session);
    await next();
  });
  app.route('/api/v1/admin/audit-log', adminAuditLogRoutes);
  return app;
}

const superAdmin = { id: 'a1', role: 'super_admin' };
const PATH = '/api/v1/admin/audit-log';

const row = {
  event: {
    id: 'e1',
    occurredAt: '2026-12-23 10:00:00+00',
    type: 'sign_in',
    actorUserId: 'u1',
    subjectUserId: 'u1',
    organizationId: null,
    ip: '203.0.113.5',
    userAgent: 'UA',
    metadata: { method: '/sign-in/email' },
  },
  actorEmail: 'u1@example.test',
  subjectEmail: 'u1@example.test',
};

beforeEach(() => {
  db.pages = [];
  db.totals = [{ total: 0 }];
  db.fail = false;
  db.selects = 0;
});

describe('GET /api/v1/admin/audit-log', () => {
  it('needs a session, then the super admin role', async () => {
    expect((await appWithUser(null).request(PATH)).status).toBe(401);
    expect((await appWithUser({ id: 'u1', role: 'user' }).request(PATH)).status).toBe(403);
  });

  it('refuses a super admin session without a second factor, MFA setting off or not', async () => {
    const aal1 = { twoFactorVerified: false } as unknown as HonoVariables['session'];
    const res = await appWithUser(superAdmin, aal1).request(PATH);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: 'mfa_required' });
    expect(db.selects).toBe(0);
  });

  it('lists events with their emails and the page count', async () => {
    db.pages = [row];
    db.totals = [{ total: 120 }];
    const res = await appWithUser(superAdmin).request(`${PATH}?limit=50&page=2`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      events: [
        {
          id: 'e1',
          occurredAt: '2026-12-23T10:00:00+00:00',
          type: 'sign_in',
          actorUserId: 'u1',
          actorEmail: 'u1@example.test',
          subjectUserId: 'u1',
          subjectEmail: 'u1@example.test',
          organizationId: null,
          ip: '203.0.113.5',
          userAgent: 'UA',
          metadata: { method: '/sign-in/email' },
        },
      ],
      pagination: { page: 2, limit: 50, total: 120, totalPages: 3 },
    });
  });

  // The email form of `user` runs a subquery: tests/db/security-events.test.ts.
  it('takes the user id, type and date filters', async () => {
    const res = await appWithUser(superAdmin).request(
      `${PATH}?user=7d3f8a52-1c2b-4d5e-9f60-0a1b2c3d4e5f&type=sign_in_failed&from=2026-12-01&to=2026-12-24T00:00:00Z`
    );
    expect(res.status).toBe(200);
  });

  it.each([
    'type=made_up',
    'from=yesterday',
    'limit=1000',
    'page=0',
  ])('refuses an invalid filter (%s)', async (query) => {
    const res = await appWithUser(superAdmin).request(`${PATH}?${query}`);
    expect(res.status).toBe(400);
  });

  it('answers 500 when the read fails', async () => {
    db.fail = true;
    const res = await appWithUser(superAdmin).request(PATH);
    expect(res.status).toBe(500);
  });
});
