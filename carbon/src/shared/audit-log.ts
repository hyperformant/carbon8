/**
 * The security audit log's event types (table `security_events`). The
 * table's CHECK constraint (`security_events_type_check` in
 * src/server/db/schema.ts) lists the same names; tests/db/security-events.test.ts
 * inserts every one, so the two cannot drift apart.
 *
 * `password_accepted` is the first half of a two-factor sign-in: the password
 * was right and no code was entered yet. `sign_in` is always a finished one.
 *
 * Reserved, with no code path today: `email_changed` (Better Auth's
 * change-email is not enabled) and `user_banned` / `user_unbanned` (the ban
 * endpoints are disabled).
 */
export const AUDIT_EVENT_TYPES = [
  'sign_in',
  'password_accepted',
  'sign_in_failed',
  'account_locked',
  'sign_out',
  'password_changed',
  'password_reset_requested',
  'password_reset_completed',
  'email_changed',
  'two_factor_enabled',
  'two_factor_disabled',
  'backup_codes_regenerated',
  'passkey_added',
  'passkey_removed',
  'session_revoked',
  'role_changed',
  'user_banned',
  'user_unbanned',
  'impersonation_started',
  'impersonation_stopped',
  'org_invitation_created',
  'org_invitation_accepted',
  'org_invitation_declined',
  'org_invitation_cancelled',
  'org_member_removed',
  'account_deleted',
] as const;

export type AuditEventType = (typeof AUDIT_EVENT_TYPES)[number];

/** One event as GET /api/v1/admin/audit-log returns it. */
export type AuditEventRow = {
  id: string;
  occurredAt: string;
  type: AuditEventType;
  actorUserId: string | null;
  actorEmail: string | null;
  subjectUserId: string | null;
  subjectEmail: string | null;
  organizationId: string | null;
  ip: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
};
