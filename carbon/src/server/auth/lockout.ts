import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import { eq, sql } from 'drizzle-orm';
import { adminDb } from '../db/client';
import { dbErrorForLog } from '../db/errors';
import { user as userTable } from '../db/schema';
import { recordAuditEvent, requestInfo } from '../lib/audit-log';
import { getClientIp, lockoutIp } from '../lib/client-ip';
import { logger } from '../lib/logger';
import { recordSecurityEvent } from '../lib/security-events';

/**
 * Password sign-in throttling on the failed_login_attempts SQL functions
 * (check_account_lockout in db/migrations/0002_baseline_post.sql):
 * - 5 failures for one (email, client IP) pair in 15 minutes lock that pair;
 * - every IP together: from the 10th consecutive failure each attempt waits
 *   30 s doubling to 1 hour, and at 100 password sign-in stops until a reset
 *   or a sign-in link. Any new session for the account, or a password reset,
 *   forgets its failures (forgetFailedLogins). A refused attempt gets 429,
 *   even with the right password. Why: docs/decisions/2026-12-23-auth-security-best-practices.md
 *
 * A plugin, not the top-level `hooks` option: Better Auth runs the top-level
 * after hook BEFORE every plugin's, and twoFactor's after hook is what turns
 * a correct password into a pending challenge. The lockout must run after
 * it, so auth/index.ts lists this after twoFactor.
 */

const SIGN_IN_PATH = '/sign-in/email';

type Lockout = {
  locked?: boolean;
  reason?: 'pair' | 'throttled' | 'disabled';
  remaining_minutes?: number;
  retry_after_seconds?: number;
};

/** The client IP the lockout keys on, from the request Better Auth received. */
function clientIp(headers: Headers | undefined): string {
  return lockoutIp(getClientIp({ req: { header: (name) => headers?.get(name) ?? undefined } }));
}

function emailOf(body: unknown): string | null {
  const email = (body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' && email.length > 0 ? email.toLowerCase() : null;
}

export async function checkLockout(email: string, ip: string): Promise<Lockout | null> {
  const { rows } = await adminDb.execute<{ lockout: Lockout }>(
    sql`select check_account_lockout(${email}, ${ip}::inet) as lockout`
  );
  return rows[0]?.lockout ?? null;
}

/** Throws the 429 while `email` is locked for this client. Also for passkeys (auth/passkey.ts). */
export async function refuseWhileLocked(
  email: string,
  headers: Headers | undefined
): Promise<void> {
  let lockout: Lockout | null = null;
  try {
    lockout = await checkLockout(email, clientIp(headers));
  } catch (err) {
    // Fail open on a lockout-table outage: the password check still runs,
    // and the per-IP rate limit on /api/auth/sign-in still applies.
    logger.error({ err: dbErrorForLog(err) }, 'Failed to check lockout status');
  }
  if (!lockout?.locked) return;
  if (lockout.reason === 'disabled') {
    throw new APIError('TOO_MANY_REQUESTS', {
      code: 'PASSWORD_SIGN_IN_DISABLED',
      message:
        'Too many failed attempts. Reset your password or use a sign-in link to get back in.',
    });
  }
  const minutes = Math.max(1, lockout.remaining_minutes ?? 15);
  throw new APIError(
    'TOO_MANY_REQUESTS',
    {
      code: 'ACCOUNT_LOCKED',
      message: `Too many failed attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      remainingMinutes: minutes,
    },
    { 'Retry-After': String(lockout.retry_after_seconds ?? minutes * 60) }
  );
}

export const lockoutBefore = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== SIGN_IN_PATH) return;
  const email = emailOf(ctx.body);
  if (email) await refuseWhileLocked(email, ctx.headers);
});

export const lockoutAfter = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== SIGN_IN_PATH) return;
  const email = emailOf(ctx.body);
  if (!email) return;
  const ip = clientIp(ctx.headers);
  const returned = ctx.context.returned;

  if (isAPIError(returned)) {
    // Only a wrong email/password counts. A locked refusal (429), an
    // unverified email (403, right password) or a malformed request does not.
    if (returned.body?.code !== 'INVALID_EMAIL_OR_PASSWORD') return;
    recordSecurityEvent('failed_login');
    try {
      await adminDb.execute(sql`select record_failed_login(${email}, ${ip}::inet)`);
      logger.warn({ email, ip }, 'Failed login attempt recorded');
    } catch (err) {
      logger.error({ err: dbErrorForLog(err) }, 'Failed to record login attempt');
    }
    void auditFailure(email, ip, requestInfo(ctx.headers));
    return;
  }

  // A 2FA challenge answers success without a session (twoFactor drops
  // `newSession`), so only a real new session ends the run of failures.
  if (ctx.context.newSession) await forgetFailedLogins(email);
});

/**
 * Forget an account's failures: a new session for it (any sign-in method) or
 * a password reset ends the run of consecutive failures. Never throws.
 */
export async function forgetFailedLogins(email: string | null | undefined): Promise<void> {
  if (!email) return;
  try {
    await adminDb.execute(sql`select admin_unlock_account(${email.toLowerCase()})`);
  } catch (err) {
    logger.error({ err: dbErrorForLog(err) }, 'Failed to clear lockout records');
  }
}

/** forgetFailedLogins for the user a new session belongs to. */
export async function forgetFailedLoginsOf(userId: string): Promise<void> {
  try {
    const [row] = await adminDb
      .select({ email: userTable.email })
      .from(userTable)
      .where(eq(userTable.id, userId))
      .limit(1);
    await forgetFailedLogins(row?.email);
  } catch (err) {
    logger.error({ err: dbErrorForLog(err) }, 'Failed to clear lockout records');
  }
}

/**
 * The audit log's side of a wrong password: the failure, and the lockout
 * when this failure locked the pair, started a wait for every IP or stopped
 * password sign-in (`reason`). Not awaited, and done the same way whether or
 * not the email has an account.
 */
async function auditFailure(email: string, ip: string, info: ReturnType<typeof requestInfo>) {
  await recordAuditEvent({
    type: 'sign_in_failed',
    subjectEmail: email,
    ...info,
    metadata: { email },
  });
  let lockout: Lockout | null = null;
  try {
    lockout = await checkLockout(email, ip);
  } catch (err) {
    logger.error({ err: dbErrorForLog(err) }, 'Failed to check lockout status');
  }
  if (lockout?.locked) {
    await recordAuditEvent({
      type: 'account_locked',
      subjectEmail: email,
      ...info,
      metadata: {
        email,
        reason: lockout.reason ?? null,
        remainingMinutes: lockout.remaining_minutes ?? null,
      },
    });
  }
}

/** The lockout hooks as a plugin. Register it AFTER twoFactor (see above). */
export const lockoutPlugin = () =>
  ({
    id: 'account-lockout',
    hooks: {
      before: [{ matcher: (ctx) => ctx.path === SIGN_IN_PATH, handler: lockoutBefore }],
      after: [{ matcher: (ctx) => ctx.path === SIGN_IN_PATH, handler: lockoutAfter }],
    },
  }) satisfies BetterAuthPlugin;
