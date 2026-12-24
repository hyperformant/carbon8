import type { BetterAuthPlugin } from 'better-auth';
import { createAuthMiddleware, getAuthoritativeSessionFromCtx, isAPIError } from 'better-auth/api';
import type { SecurityEventType } from '../../shared/security-events';
import { dbErrorForLog } from '../db/errors';
import { logger } from '../lib/logger';
import { recordSecurityEvent, requestInfo, sendSecurityAlert } from '../lib/security-events';

/**
 * Audit-log events for the Better Auth endpoints that act on a signed-in
 * user (lib/security-events.ts). Sign-ins are recorded by the session create
 * hook, failures and lockouts by auth/lockout.ts, 2FA on/off and password
 * resets by the hooks in auth/index.ts, impersonation by
 * auth/impersonation.ts. Nothing here is awaited on the response path past
 * the one session read sign-out needs, and nothing changes a response.
 */

const AFTER: ReadonlyMap<string, SecurityEventType> = new Map([
  ['/change-password', 'password_changed'],
  ['/revoke-session', 'session_revoked'],
  ['/revoke-sessions', 'session_revoked'],
  ['/revoke-other-sessions', 'session_revoked'],
  ['/two-factor/generate-backup-codes', 'backup_codes_regenerated'],
]);

const SIGN_OUT = '/sign-out';

type Signed = { user: { id: string }; session: { impersonatedBy?: string | null } };

// Sign-out deletes the session, so who signed out is read before it runs.
const before = createAuthMiddleware(async (ctx) => {
  let current: Signed | null = null;
  try {
    current = (await getAuthoritativeSessionFromCtx(ctx)) as Signed | null;
  } catch (err) {
    logger.warn({ err: dbErrorForLog(err) }, 'Could not read the session being signed out');
  }
  if (!current) return;
  void recordSecurityEvent({
    type: 'sign_out',
    actorUserId: current.session.impersonatedBy ?? current.user.id,
    subjectUserId: current.user.id,
    ...requestInfo(ctx.headers),
  });
});

const after = createAuthMiddleware(async (ctx) => {
  const type = AFTER.get(ctx.path ?? '');
  const returned = ctx.context.returned;
  if (!type || isAPIError(returned) || returned === undefined || returned === null) return;
  const userId = (ctx.context.session as Signed | null)?.user?.id;
  if (!userId) return;
  const info = requestInfo(ctx.headers);
  void recordSecurityEvent({
    type,
    actorUserId: userId,
    subjectUserId: userId,
    ...info,
    metadata: type === 'session_revoked' ? { endpoint: ctx.path } : undefined,
  });
  if (type === 'password_changed') void sendSecurityAlert('password changed', userId, info);
});

export const securityEventsPlugin = () =>
  ({
    id: 'security-events',
    hooks: {
      before: [{ matcher: (ctx) => ctx.path === SIGN_OUT, handler: before }],
      after: [{ matcher: (ctx) => AFTER.has(ctx.path ?? ''), handler: after }],
    },
  }) satisfies BetterAuthPlugin;
