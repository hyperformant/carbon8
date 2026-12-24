import { isIP } from 'node:net';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { SecurityEventType } from '../../shared/security-events';
import { adminDb } from '../db/client';
import { dbErrorForLog } from '../db/errors';
import { securityEvents, user } from '../db/schema';
import { type SecurityAlertKind, securityAlertEmail } from '../emails/templates';
import { getClientIp } from './client-ip';
import { isEmailConfigured, sendEmail } from './email';
import { logger } from './logger';

/**
 * The security audit log (`security_events`, OWASP ASVS V16) and the alert
 * emails to account owners (ASVS V6). Everything here is best effort and
 * never throws: a failed write is logged and the user's request goes on.
 * Auth hooks call these without awaiting (`void`), so recording adds no
 * time to a response and no timing difference between accounts that exist
 * and accounts that do not.
 */

export type SecurityEvent = {
  type: SecurityEventType;
  actorUserId?: string | null;
  subjectUserId?: string | null;
  /**
   * The subject when only an email is known (a failed sign-in). The insert
   * resolves it to the account id, if there is one, in the same statement.
   */
  subjectEmail?: string | null;
  organizationId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
};

export type RequestInfo = { ip: string | null; userAgent: string | null };

type MetadataValue = string | number | boolean | null;

// SECURITY: a key that could name a credential is dropped whatever its value.
const SECRET_KEY = /pass|token|secret|otp|totp|backup|code|cookie|hash|key/i;

/**
 * Metadata as stored: flat, primitives only (strings capped at 500), and
 * never a key that could hold a password, token, TOTP secret or code.
 */
export function scrubMetadata(
  metadata: Record<string, unknown> = {}
): Record<string, MetadataValue> {
  const out: Record<string, MetadataValue> = {};
  for (const [k, v] of Object.entries(metadata)) {
    if (SECRET_KEY.test(k)) continue;
    if (typeof v === 'string') out[k] = v.slice(0, 500);
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v;
  }
  return out;
}

/** The client IP (the trusted-proxy way, lib/client-ip.ts) and user agent of a request. */
export function requestInfo(
  headers: { get(name: string): string | null } | undefined
): RequestInfo {
  const ip = getClientIp({ req: { header: (name) => headers?.get(name) ?? undefined } });
  const ua = headers?.get('user-agent');
  return { ip: isIP(ip) ? ip : null, userAgent: ua ? ua.slice(0, 500) : null };
}

export async function recordSecurityEvent(e: SecurityEvent): Promise<void> {
  try {
    const email = e.subjectEmail?.toLowerCase();
    await adminDb.insert(securityEvents).values({
      type: e.type,
      actorUserId: e.actorUserId ?? null,
      subjectUserId:
        e.subjectUserId ??
        (email ? sql`(select ${user.id} from ${user} where ${user.email} = ${email})` : null),
      organizationId: e.organizationId ?? null,
      ip: e.ip ?? null,
      userAgent: e.userAgent ?? null,
      metadata: scrubMetadata(e.metadata),
    });
  } catch (err) {
    logger.error({ err: dbErrorForLog(err), type: e.type }, 'Could not record a security event');
  }
}

/**
 * Whether a sign-in comes from a device the account has not used: no recent
 * sign-in has the same IP and user agent. The first sign-in ever (nothing to
 * compare with) is not new, so a fresh account gets no alert.
 */
export function isNewDevice(current: RequestInfo, previous: RequestInfo[]): boolean {
  if (previous.length === 0) return false;
  return !previous.some((p) => p.ip === current.ip && p.userAgent === current.userAgent);
}

/** How many of the account's latest sign-ins a new one is compared with. */
const RECENT_SIGN_INS = 50;

/** Record a sign-in, and alert the owner when it is from a new device. */
export async function recordSignInEvent(
  userId: string,
  info: RequestInfo,
  method: string | undefined
): Promise<void> {
  let previous: RequestInfo[] = [];
  try {
    previous = await adminDb
      .select({ ip: securityEvents.ip, userAgent: securityEvents.userAgent })
      .from(securityEvents)
      .where(and(eq(securityEvents.subjectUserId, userId), eq(securityEvents.type, 'sign_in')))
      .orderBy(desc(securityEvents.occurredAt))
      .limit(RECENT_SIGN_INS);
  } catch (err) {
    logger.error({ err: dbErrorForLog(err) }, 'Could not read recent sign-ins');
  }
  await recordSecurityEvent({
    type: 'sign_in',
    actorUserId: userId,
    subjectUserId: userId,
    ...info,
    metadata: { method: method ?? null },
  });
  if (isNewDevice(info, previous)) await sendSecurityAlert('new sign-in', userId, info);
}

/** Email the account owner about a security change. Never throws. */
export async function sendSecurityAlert(
  kind: SecurityAlertKind,
  userId: string,
  info: RequestInfo
): Promise<void> {
  if (!isEmailConfigured()) {
    logger.warn({ kind, userId }, `SMTP is not configured, so the ${kind} alert was not sent`);
    return;
  }
  try {
    const [owner] = await adminDb
      .select({ email: user.email })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    if (!owner) return;
    await sendEmail({
      to: owner.email,
      ...securityAlertEmail(kind, { when: new Date(), ...info }),
    });
  } catch (err) {
    logger.error({ err: dbErrorForLog(err), kind, userId }, `The ${kind} alert could not be sent`);
  }
}
