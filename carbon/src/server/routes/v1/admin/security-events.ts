import { and, count, desc, eq, gte, inArray, lt, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  SECURITY_EVENT_TYPES,
  type SecurityEventRow,
  type SecurityEventType,
} from '../../../../shared/security-events';
import { adminDb } from '../../../db/client';
import { securityEvents, user } from '../../../db/schema';
import { isoTimestamp, isUuid } from '../../../db/values';
import { sanitizeError } from '../../../lib/errors';
import { requireSuperAdmin } from '../../../middleware/requireSuperAdmin';
import type { HonoVariables } from '../../../types';

const adminSecurityEventsRoutes = new Hono<{ Variables: HonoVariables }>();

// Super admin plus a verified second factor while MFA is on (requireSuperAdmin).
adminSecurityEventsRoutes.use('*', requireSuperAdmin);

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  type: z.enum(SECURITY_EVENT_TYPES).optional(),
  /** An account id or an email: events it did or that were done to it. */
  user: z.string().trim().min(1).max(320).optional(),
  /** Inclusive start and exclusive end, ISO dates or timestamps. */
  from: z.iso
    .date()
    .or(z.iso.datetime({ offset: true }))
    .optional(),
  to: z.iso
    .date()
    .or(z.iso.datetime({ offset: true }))
    .optional(),
});

const actor = alias(user, 'actor');
const subject = alias(user, 'subject');

function userFilter(value: string): SQL | undefined {
  const email = value.toLowerCase();
  if (isUuid(value)) {
    return or(eq(securityEvents.actorUserId, value), eq(securityEvents.subjectUserId, value));
  }
  const ids = adminDb.select({ id: user.id }).from(user).where(eq(user.email, email));
  return or(
    inArray(securityEvents.actorUserId, ids),
    inArray(securityEvents.subjectUserId, ids),
    // A failed sign-in for an email with no account keeps the email only.
    sql`${securityEvents.metadata}->>'email' = ${email}`
  );
}

/** List events, newest first, filtered by user, type and date range. */
adminSecurityEventsRoutes.get('/', async (c) => {
  const parsed = querySchema.safeParse(c.req.query());
  if (!parsed.success) return c.json({ error: 'Invalid filter' }, 400);
  const q = parsed.data;

  const where = and(
    q.type ? eq(securityEvents.type, q.type) : undefined,
    q.user ? userFilter(q.user) : undefined,
    q.from ? gte(securityEvents.occurredAt, q.from) : undefined,
    q.to ? lt(securityEvents.occurredAt, q.to) : undefined
  );

  try {
    const [rows, [totals]] = await Promise.all([
      adminDb
        .select({
          event: securityEvents,
          actorEmail: actor.email,
          subjectEmail: subject.email,
        })
        .from(securityEvents)
        .leftJoin(actor, eq(actor.id, securityEvents.actorUserId))
        .leftJoin(subject, eq(subject.id, securityEvents.subjectUserId))
        .where(where)
        .orderBy(desc(securityEvents.occurredAt))
        .limit(q.limit)
        .offset((q.page - 1) * q.limit),
      adminDb.select({ total: count() }).from(securityEvents).where(where),
    ]);
    const total = totals?.total ?? 0;
    const events: SecurityEventRow[] = rows.map(({ event: e, actorEmail, subjectEmail }) => ({
      id: e.id,
      occurredAt: isoTimestamp(e.occurredAt),
      type: e.type as SecurityEventType,
      actorUserId: e.actorUserId,
      actorEmail,
      subjectUserId: e.subjectUserId,
      subjectEmail,
      organizationId: e.organizationId,
      ip: e.ip,
      userAgent: e.userAgent,
      metadata: e.metadata as Record<string, unknown>,
    }));
    return c.json({
      events,
      pagination: {
        page: q.page,
        limit: q.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / q.limit)),
      },
    });
  } catch (error) {
    return c.json({ error: sanitizeError(error, 'Failed to fetch security events') }, 500);
  }
});

export { adminSecurityEventsRoutes };
