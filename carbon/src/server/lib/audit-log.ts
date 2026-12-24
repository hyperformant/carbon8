import { isIP } from 'node:net';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { AuditEventType } from '../../shared/audit-log';
import { adminDb } from '../db/client';
import { dbErrorForLog } from '../db/errors';
import { securityEvents, user } from '../db/schema';
import { accountAlertEmail, type SecurityAlertKind } from '../emails/templates';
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

export type AuditEvent = {
  type: AuditEventType;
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

export async function recordAuditEvent(e: AuditEvent): Promise<void> {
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

/**
 * Whether this device is new to the account. Finished sign-ins only: a
 * password alone does not make a device known, or a thief's would become so.
 */
async function fromNewDevice(userId: string, info: RequestInfo): Promise<boolean> {
  try {
    const previous = await adminDb
      .select({ ip: securityEvents.ip, userAgent: securityEvents.userAgent })
      .from(securityEvents)
      .where(and(eq(securityEvents.subjectUserId, userId), eq(securityEvents.type, 'sign_in')))
      .orderBy(desc(securityEvents.occurredAt))
      .limit(RECENT_SIGN_INS);
    return isNewDevice(info, previous);
  } catch (err) {
    logger.error({ err: dbErrorForLog(err) }, 'Could not read recent sign-ins');
    return false;
  }
}

/** Better Auth's two-factor challenge lifetime: the code comes at most this long after the password. */
const CHALLENGE_MINUTES = 10;

/**
 * Whether the owner already got the email for a password step this recent: at
 * the code, from any device; at another password try, from the same one.
 */
async function alertedAtPasswordStep(userId: string, device?: RequestInfo): Promise<boolean> {
  try {
    const [step] = await adminDb
      .select({ metadata: securityEvents.metadata })
      .from(securityEvents)
      .where(
        and(
          eq(securityEvents.subjectUserId, userId),
          eq(securityEvents.type, 'password_accepted'),
          sql`${securityEvents.occurredAt} > now() - make_interval(mins => ${CHALLENGE_MINUTES})`,
          device
            ? sql`host(${securityEvents.ip}) is not distinct from host(${device.ip}::inet)
                and ${securityEvents.userAgent} is not distinct from ${device.userAgent}::text`
            : undefined
        )
      )
      .orderBy(desc(securityEvents.occurredAt))
      .limit(1);
    return (step?.metadata as { newDevice?: unknown } | undefined)?.newDevice === true;
  } catch (err) {
    logger.error({ err: dbErrorForLog(err) }, 'Could not read the password step');
    return false;
  }
}

/** Record a finished sign-in, and alert the owner when it is from a new device. */
export async function recordSignInEvent(
  userId: string,
  info: RequestInfo,
  method: string | undefined
): Promise<void> {
  const alert =
    (await fromNewDevice(userId, info)) &&
    !(method?.startsWith('/two-factor/') && (await alertedAtPasswordStep(userId)));
  await recordAuditEvent({
    type: 'sign_in',
    actorUserId: userId,
    subjectUserId: userId,
    ...info,
    metadata: { method: method ?? null },
  });
  if (alert) await sendSecurityAlert('new sign-in', userId, info);
}

/**
 * Record a right password on an account whose two-factor code is still to
 * come. The new-device alert goes out here, not at the code: it is what tells
 * an owner their password was stolen. No actor: only the password is proven.
 */
export async function recordPasswordAccepted(email: string, info: RequestInfo): Promise<void> {
  let userId: string | undefined;
  try {
    const [owner] = await adminDb
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email.toLowerCase()))
      .limit(1);
    userId = owner?.id;
  } catch (err) {
    logger.error({ err: dbErrorForLog(err) }, 'Could not read the account of a password step');
  }
  const newDevice = userId ? await fromNewDevice(userId, info) : false;
  const alert = userId && newDevice && !(await alertedAtPasswordStep(userId, info));
  await recordAuditEvent({
    type: 'password_accepted',
    subjectUserId: userId,
    subjectEmail: email,
    ...info,
    metadata: { newDevice },
  });
  if (userId && alert) await sendSecurityAlert('password used', userId, info);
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
      ...accountAlertEmail(kind, { when: new Date(), ...info }),
    });
  } catch (err) {
    logger.error({ err: dbErrorForLog(err), kind, userId }, `The ${kind} alert could not be sent`);
  }
}
