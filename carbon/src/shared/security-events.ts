/**
 * The security audit log's event types (table `security_events`). The
 * table's CHECK constraint (`security_events_type_check` in
 * src/server/db/schema.ts) lists the same names; tests/db/security-events.test.ts
 * inserts every one, so the two cannot drift apart.
 *
 * Reserved, with no code path today: `email_changed` (Better Auth's
 * change-email is not enabled), `user_banned` / `user_unbanned` (the ban
 * endpoints are disabled) and `org_invitation_cancelled` (no cancel route).
 */
export const SECURITY_EVENT_TYPES = [
  'sign_in',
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

export type SecurityEventType = (typeof SECURITY_EVENT_TYPES)[number];

/** One event as GET /api/v1/admin/security-events returns it. */
export type SecurityEventRow = {
  id: string;
  occurredAt: string;
  type: SecurityEventType;
  actorUserId: string | null;
  actorEmail: string | null;
  subjectUserId: string | null;
  subjectEmail: string | null;
  organizationId: string | null;
  ip: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
};
