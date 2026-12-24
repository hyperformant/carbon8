/** What GET /api/v1/admin/security-events answers (server/lib/security-events.ts). */
export const SECURITY_EVENT_KINDS = [
  'failed_login',
  'rate_limited',
  'unauthorized',
  'forbidden',
] as const;
export type SecurityEventKind = (typeof SECURITY_EVENT_KINDS)[number];

export type SecurityEventSeries = {
  /** Start of each minute, oldest first (ISO); the last one is still running. */
  minutes: string[];
  counts: Record<SecurityEventKind, number[]>;
};
