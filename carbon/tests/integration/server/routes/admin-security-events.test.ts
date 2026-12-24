import type { AuthUser as User } from '@server/auth';
import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';
import type { HonoVariables } from '@server/types';

vi.mock('@server/lib/rate-limiter', () => ({ sharedRedis: () => null }));

const { securityEventsRoutes } = await import('@server/routes/v1/admin/security-events');
const { securityEvents } = await import('@server/middleware/security-events');

function appAs(role: string | null) {
  const app = new Hono<{ Variables: HonoVariables }>();
  app.use('*', securityEvents());
  app.use('*', async (c, next) => {
    if (role) c.set('user', { id: 'u1', role } as unknown as User);
    c.set('session', { twoFactorVerified: true } as unknown as HonoVariables['session']);
    await next();
  });
  app.route('/api/v1/admin/security-events', securityEventsRoutes);
  return app;
}

const PATH = '/api/v1/admin/security-events';

describe('GET /api/v1/admin/security-events', () => {
  it('is for super admins only, and counts the refusals it gives', async () => {
    expect((await appAs(null).request(PATH)).status).toBe(401);
    expect((await appAs('user').request(PATH)).status).toBe(403);

    const res = await appAs('super_admin').request(PATH);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.minutes).toHaveLength(61);
    const total = (kind: string) => body.counts[kind].reduce((a: number, b: number) => a + b, 0);
    expect(total('unauthorized')).toBe(1);
    expect(total('forbidden')).toBe(1);
    expect(total('rate_limited')).toBe(0);
  });
});
