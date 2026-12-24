import type { MiddlewareHandler } from 'hono';
import { recordSecurityEvent, type SecurityEventKind } from '../lib/security-events';

const KIND_OF_STATUS: Record<number, SecurityEventKind> = {
  401: 'unauthorized',
  403: 'forbidden',
  429: 'rate_limited',
};

/** Counts every 401, 403 and 429 the app answers (lib/security-events.ts). */
export function securityEvents(): MiddlewareHandler {
  return async (c, next) => {
    await next();
    const kind = KIND_OF_STATUS[c.res.status];
    if (kind) recordSecurityEvent(kind);
  };
}
