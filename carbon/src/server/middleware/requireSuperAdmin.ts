import type { Context, Next } from 'hono';
import { isSuperAdmin } from '../lib/auth';
import type { HonoVariables } from '../types';
import { checkAal2 } from './requireAal2';

type Ctx = Context<{ Variables: HonoVariables }>;

/**
 * Shared decision for super-admin routes. Returns a Response to short-circuit
 * with, or null when the request may proceed.
 *
 * Order: no user -> 401; not a super admin -> 403 (the server-controlled
 * `user.role` the session middleware read from the database, `isSuperAdmin`,
 * exact match); then aal2 whatever the global MFA setting: THIS session
 * must have verified a second factor (403 `mfa_required`; `mfa_enrolled:
 * false` sends the client to enroll, true to a step-up prompt), and an
 * impersonation session is refused. So a super admin without two-factor,
 * the first-boot ADMIN_EMAIL account included, reaches no admin route
 * until it enrolls; a stolen aal1 admin session reaches none either.
 *
 * Inline use, where a handler cannot take the middleware:
 *   const blocked = await checkSuperAdmin(c); if (blocked) return blocked;
 */
export async function checkSuperAdmin(c: Ctx): Promise<Response | null> {
  const user = c.get('user');
  if (!user) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  if (!isSuperAdmin(user)) {
    return c.json({ error: 'Super admin access required' }, 403);
  }
  return checkAal2(c, { always: true });
}

/**
 * Hono middleware: gate a route (or route group) behind the super_admin role
 * and a verified second factor (see
 * `checkSuperAdmin`).
 *
 * Usage:
 *   adminRoutes.use('*', requireSuperAdmin);
 */
export async function requireSuperAdmin(c: Ctx, next: Next): Promise<Response | undefined> {
  const blocked = await checkSuperAdmin(c);
  if (blocked) return blocked;
  await next();
}
