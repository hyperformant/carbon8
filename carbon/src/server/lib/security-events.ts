import {
  SECURITY_EVENT_KINDS,
  type SecurityEventKind,
  type SecurityEventSeries,
} from '../../shared/security-events';
import { logger } from './logger';
import { sharedRedis } from './rate-limiter';

export { SECURITY_EVENT_KINDS, type SecurityEventKind, type SecurityEventSeries };

/**
 * Per-minute counts of the signals an attack shows first: wrong passwords,
 * rate-limit refusals, 401s and 403s. Kept two hours. In Redis when the rate
 * limiter has it (every app copy adds to one count), else in this process.
 * The admin dashboard reads them (GET /api/v1/admin/security-events) and
 * jobs/security-alert-email.ts emails the super admins on a spike.
 */

const MINUTE_MS = 60_000;
const KEEP_MINUTES = 120;
const memory = new Map<string, number>();

const minuteOf = (ms: number) => Math.floor(ms / MINUTE_MS);
const keyOf = (kind: SecurityEventKind, minute: number) => `secevents:${kind}:${minute}`;

function pruneMemory(now: number): void {
  const oldest = minuteOf(now) - KEEP_MINUTES;
  for (const key of memory.keys()) {
    if (Number(key.slice(key.lastIndexOf(':') + 1)) < oldest) memory.delete(key);
  }
}

/** Count one event now. Fire and forget: never throws, never waits on Redis. */
export function recordSecurityEvent(kind: SecurityEventKind, now = Date.now()): void {
  const key = keyOf(kind, minuteOf(now));
  const redis = sharedRedis();
  if (redis) {
    redis
      .multi()
      .incr(key)
      .expire(key, KEEP_MINUTES * 60)
      .exec()
      .catch((err: Error) => logger.warn({ err: err.message }, 'security event not counted'));
    return;
  }
  memory.set(key, (memory.get(key) ?? 0) + 1);
  if (memory.size > SECURITY_EVENT_KINDS.length * KEEP_MINUTES * 2) pruneMemory(now);
}

/** The last `span` whole minutes plus the current one, per kind. */
export async function readSecurityEvents(
  span = 60,
  now = Date.now()
): Promise<SecurityEventSeries> {
  const last = minuteOf(now);
  const minuteList = Array.from({ length: span + 1 }, (_, i) => last - span + i);
  const counts = {} as Record<SecurityEventKind, number[]>;
  const redis = sharedRedis();
  for (const kind of SECURITY_EVENT_KINDS) {
    const keys = minuteList.map((m) => keyOf(kind, m));
    const values = redis ? await redis.mget(keys) : keys.map((k) => memory.get(k) ?? 0);
    counts[kind] = values.map((v) => Number(v ?? 0));
  }
  return { minutes: minuteList.map((m) => new Date(m * MINUTE_MS).toISOString()), counts };
}

/** Test-only: forget the in-process counts. */
export function __resetSecurityEvents(): void {
  memory.clear();
}
