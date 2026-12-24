import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { logger } from '../lib/logger';
import { consumeRateLimit } from '../lib/rate-limiter';

/**
 * Caps the auth emails sent to one address at 5 an hour, whatever IP asks
 * (the per-IP caps are in middleware/auth-rate-limits.ts), so a client
 * rotating IPs cannot flood one inbox. The bucket is per recipient and shared
 * with the newsletter confirmation (routes/v1/newsletter.ts).
 */

const EMAIL_PATHS = new Set([
  '/sign-in/magic-link',
  '/request-password-reset',
  '/send-verification-email',
]);

export const RECIPIENT_LIMIT = { windowMs: 60 * 60 * 1000, max: 5 };

/** Count one email to `email`; false once the hour's cap is passed. */
export function allowEmailTo(email: string): Promise<boolean> {
  return consumeRateLimit(
    `recipient:${email.toLowerCase()}`,
    RECIPIENT_LIMIT.windowMs,
    RECIPIENT_LIMIT.max
  );
}

export const recipientLimitBefore = createAuthMiddleware(async (ctx) => {
  const email = (ctx.body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string' || email.length === 0) return;
  if (await allowEmailTo(email)) return;
  // No address in the log: the path is enough to see the pattern.
  logger.warn({ path: ctx.path }, 'Recipient email limit exceeded');
  throw new APIError('TOO_MANY_REQUESTS', {
    message: 'Too many emails sent to this address. Please try again later.',
  });
});

export const recipientLimitPlugin = () =>
  ({
    id: 'recipient-email-limit',
    hooks: {
      before: [
        { matcher: (ctx) => EMAIL_PATHS.has(ctx.path ?? ''), handler: recipientLimitBefore },
      ],
    },
  }) satisfies BetterAuthPlugin;
