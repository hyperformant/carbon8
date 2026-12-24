import { passkey as passkeyPlugin } from '@better-auth/passkey';
import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthMiddleware, isAPIError } from 'better-auth/api';
import { and, eq } from 'drizzle-orm';
import { adminDb } from '../db/client';
import { passkey, session, twoFactor, user } from '../db/schema';
import { recordAuditEvent, requestInfo } from '../lib/audit-log';
import { isSuperAdmin } from '../lib/auth';
import { isEmailConfigured } from '../lib/email';
import { env } from '../lib/env';
import { logger } from '../lib/logger';
import { allowedOrigins } from '../lib/origins';
import { PASSKEY_SIGN_IN } from './assurance';
import { refuseWhileLocked } from './lockout';

/**
 * Passkeys (WebAuthn), optional for every user. The relying party id and the
 * accepted origins come from SITE_URL and lib/origins.ts, never the request.
 * User verification (the device's PIN or biometric) is required, so a passkey
 * is a multi-factor authenticator and its sign-in is aal2 (NIST SP 800-63B-4
 * 3.1.7); auth/assurance.ts marks the session and gates adding and removing.
 * Why: docs/decisions/2026-12-23-passkeys.md
 */

const VERIFY_REGISTRATION = '/passkey/verify-registration';

/** One answer for every failed sign-in: an unknown passkey looks like a bad signature. */
function signInRefused(): APIError {
  return new APIError('UNAUTHORIZED', {
    code: 'AUTHENTICATION_FAILED',
    message: 'Passkey sign-in failed',
  });
}

/**
 * Account rules for a passkey sign-in, after its signature is proven and
 * before the session exists. A banned user is refused by the admin plugin
 * when the session is created.
 */
async function checkAccount(
  credentialID: string,
  userVerified: boolean,
  headers: Headers | undefined
): Promise<void> {
  // SECURITY: aal2 rests on this. The plugin checks it too (userVerification
  // 'required'); without it a passkey is only something you have.
  if (userVerified !== true) throw signInRefused();
  const [owner] = await adminDb
    .select({
      email: user.email,
      emailVerified: user.emailVerified,
      codesLockedUntil: twoFactor.lockedUntil,
    })
    .from(passkey)
    .innerJoin(user, eq(user.id, passkey.userId))
    .leftJoin(twoFactor, eq(twoFactor.userId, user.id))
    .where(eq(passkey.credentialID, credentialID));
  if (!owner) throw signInRefused();
  await refuseWhileLocked(owner.email, headers);
  if (owner.codesLockedUntil && owner.codesLockedUntil.getTime() > Date.now()) {
    throw new APIError('TOO_MANY_REQUESTS', {
      code: 'ACCOUNT_TEMPORARILY_LOCKED',
      message: 'Too many wrong codes. Try again in a few minutes.',
    });
  }
  // The rule password sign-in follows (requireEmailVerification).
  if (isEmailConfigured() && !owner.emailVerified) {
    throw new APIError('FORBIDDEN', {
      code: 'EMAIL_NOT_VERIFIED',
      message: 'Email not verified',
    });
  }
}

export const passkeys = () =>
  passkeyPlugin({
    rpID: new URL(env.SITE_URL).hostname,
    rpName: '{{PROJECT_DISPLAY_NAME}}',
    origin: allowedOrigins(),
    // residentKey: sign-in asks for no email, so the device must find the passkey itself.
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    authentication: {
      afterVerification: ({ ctx, verification, clientData }) =>
        checkAccount(clientData.id, verification.authenticationInfo.userVerified, ctx.headers),
    },
  });

/**
 * Session create hook: a sign-in that raced the removal of its passkey (the
 * owner removing it, a password reset, auth/account-linking.ts) gets no
 * session.
 */
export async function rejectOrphanedPasskeySession(
  created: { id: string; userId: string },
  path: string | undefined,
  body: unknown
): Promise<void> {
  if (path !== PASSKEY_SIGN_IN) return;
  const credentialID = (body as { response?: { id?: string } } | undefined)?.response?.id ?? '';
  const [row] = await adminDb
    .select({ id: passkey.id })
    .from(passkey)
    .where(and(eq(passkey.credentialID, credentialID), eq(passkey.userId, created.userId)));
  if (row) return;
  await adminDb.delete(session).where(eq(session.id, created.id));
  logger.warn({ userId: created.userId }, 'Passkey removed during its sign-in: session deleted');
  throw signInRefused();
}

/**
 * A password reset takes a compromised account back, so passkeys go with the
 * sessions: one a thief added would outlive the new password. It is also how
 * an owner who lost their only passkey starts over. Returns how many went.
 *
 * SECURITY: a super admin whose only second factor is a passkey keeps it.
 * Otherwise a read mailbox alone would lead to the admin pages.
 */
export async function dropPasskeysOnReset(userId: string): Promise<number> {
  const [owner] = await adminDb
    .select({ role: user.role, twoFactorEnabled: user.twoFactorEnabled })
    .from(user)
    .where(eq(user.id, userId));
  if (!owner || (isSuperAdmin(owner) && !owner.twoFactorEnabled)) return 0;
  const removed = await adminDb
    .delete(passkey)
    .where(eq(passkey.userId, userId))
    .returning({ id: passkey.id });
  return removed.length;
}

const after = createAuthMiddleware(async (ctx) => {
  const returned = ctx.context.returned;
  if (ctx.path === PASSKEY_SIGN_IN) {
    if (!isAPIError(returned)) return;
    const code = returned.body?.code;
    if (code !== 'PASSKEY_NOT_FOUND' && code !== 'AUTHENTICATION_FAILED') return;
    void recordAuditEvent({
      type: 'sign_in_failed',
      ...requestInfo(ctx.headers),
      metadata: { method: ctx.path },
    });
    throw signInRefused();
  }
  // Registration. The session may have been ended while the passkey was being
  // written (a reset, or a cleanup in auth/account-linking.ts that had already
  // removed the account's passkeys): then the new one goes too.
  if (isAPIError(returned) || !returned) return;
  const current = ctx.context.session?.session;
  const [live] = current
    ? await adminDb.select({ id: session.id }).from(session).where(eq(session.id, current.id))
    : [];
  if (live) return;
  await adminDb.delete(passkey).where(eq(passkey.id, (returned as { id: string }).id));
  throw new APIError('UNAUTHORIZED', {
    code: 'SESSION_EXPIRED',
    message: 'Your session has ended. Please sign in again.',
  });
});

/** Register before auditLogPlugin, so a refused registration is not recorded as added. */
export const passkeyGuard = () =>
  ({
    id: 'passkey-guard',
    // SECURITY: an after hook changes the body but not the status, and the
    // plugin answers 400 or 401 depending on whether it knows the passkey.
    onResponse: async (response) => {
      if (response.status !== 400) return;
      const body = (await response
        .clone()
        .json()
        .catch(() => null)) as { code?: string } | null;
      if (body?.code !== 'AUTHENTICATION_FAILED') return;
      return { response: new Response(response.body, { status: 401, headers: response.headers }) };
    },
    hooks: {
      after: [
        {
          matcher: (ctx) => ctx.path === PASSKEY_SIGN_IN || ctx.path === VERIFY_REGISTRATION,
          handler: after,
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
