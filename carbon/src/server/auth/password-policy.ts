import { createHash } from 'node:crypto';
import type { BetterAuthPlugin } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { env } from '../lib/env';
import { logger } from '../lib/logger';

/**
 * NIST SP 800-63B-4 3.1.1.2: at least 15 characters (a password can be the
 * only factor here), up to 128, no composition rules, and never a password
 * on a breached-password list. Why: docs/decisions/2026-12-23-auth-security-best-practices.md
 */
export const MIN_PASSWORD_LENGTH = 15;
export const MAX_PASSWORD_LENGTH = 128;

/** The endpoints that set a password, and the body field that carries it. */
const PASSWORD_FIELD: Record<string, string> = {
  '/sign-up/email': 'password',
  '/change-password': 'newPassword',
  '/reset-password': 'newPassword',
};

const RANGE_URL = 'https://api.pwnedpasswords.com/range/';
const TIMEOUT_MS = 2_000;

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Whether Have I Been Pwned lists `password`. Only the first 5 hex characters
 * of its SHA-1 are sent (k-anonymity), with Add-Padding so the response size
 * says nothing either. null when the service could not answer in time: the
 * caller fails open, so an outage never blocks sign-up or a reset.
 */
export async function isBreachedPassword(
  password: string,
  fetchImpl: Fetch = fetch
): Promise<boolean | null> {
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  try {
    const res = await fetchImpl(`${RANGE_URL}${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'password-check' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    for (const line of (await res.text()).split('\n')) {
      const [candidate, count] = line.trim().split(':');
      if (candidate === suffix && Number(count) > 0) return true;
    }
    return false;
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'breached-password check unavailable, allowing');
    return null;
  }
}

export const passwordPolicyPlugin = (
  options: { breachCheck: boolean } = { breachCheck: env.PASSWORD_BREACH_CHECK }
) =>
  ({
    id: 'password-policy',
    hooks: {
      before: [
        {
          matcher: (ctx) => options.breachCheck && Object.hasOwn(PASSWORD_FIELD, ctx.path ?? ''),
          handler: createAuthMiddleware(async (ctx) => {
            const field = PASSWORD_FIELD[ctx.path];
            const password = (ctx.body as Record<string, unknown> | undefined)?.[field];
            if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) return;
            if ((await isBreachedPassword(password)) === true) {
              throw new APIError('BAD_REQUEST', {
                code: 'PASSWORD_COMPROMISED',
                message: 'This password appears in a known data breach. Choose a different one.',
              });
            }
          }),
        },
      ],
    },
  }) satisfies BetterAuthPlugin;
