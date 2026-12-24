import { isIP } from 'node:net';
import { env } from './env';
import { logger } from './logger';

// Minimal shape so both Hono's full `Context` and lightweight test doubles work.
type HasHeader = { req: { header: (name: string) => string | undefined } };

const ipv4Regex = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const ipv6Regex = /^[a-fA-F0-9:]+$/;

export function isValidIp(ip: string): boolean {
  return ipv4Regex.test(ip) || ipv6Regex.test(ip);
}

// Log the "no trusted IP" warning at most once per process to avoid log spam.
let warnedAboutMissingIP = false;

/**
 * Resolve the client IP from a trusted reverse proxy.
 *
 * SECURITY: `X-Forwarded-For` is an ordered list where each proxy APPENDS the
 * address of the host it received the connection from. With N trusted proxy
 * hops in front of this server (`TRUSTED_PROXY_HOPS`, default 1 = Traefik), the
 * real client IP is the Nth entry counted from the RIGHT. Every entry to the
 * left of that is attacker-supplied and MUST be ignored. Trusting the leftmost
 * value (as the previous implementations did) lets a client spoof an arbitrary
 * IP and mint fresh rate-limit / login-lockout buckets at will.
 *
 * We deliberately do NOT fall back to `x-real-ip` / `cf-connecting-ip`: Traefik
 * does not set those, so an attacker could forge them. When a trusted IP can't
 * be derived we return a shared sentinel ('unknown') so those requests share a
 * single, more-restrictive bucket (fail closed).
 */
export function getClientIp(c: HasHeader, hops: number = env.TRUSTED_PROXY_HOPS): string {
  const xff = c.req.header('x-forwarded-for');

  if (xff && hops > 0) {
    const ips = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    // Need at least `hops` entries for the depth-from-right index to land on a
    // proxy-written value rather than an attacker-supplied one.
    if (ips.length >= hops) {
      const candidate = ips[ips.length - hops];
      if (isValidIp(candidate)) {
        return candidate;
      }
    }
  }

  // In development there is typically no reverse proxy in front of the server.
  if (env.NODE_ENV === 'development') {
    return 'localhost';
  }

  if (!warnedAboutMissingIP) {
    warnedAboutMissingIP = true;
    logger.warn(
      'Could not determine a trusted client IP from X-Forwarded-For. Ensure the reverse ' +
        'proxy (Traefik) sets X-Forwarded-For and that TRUSTED_PROXY_HOPS matches the number ' +
        'of trusted proxies in front of this server. Requests without a trusted IP share a ' +
        'single rate-limit bucket.'
    );
  }

  return 'unknown';
}

/** Shared bucket for clients whose address could not be resolved. */
export const UNRESOLVED_LOCKOUT_IP = '0.0.0.0';

/**
 * The address to hand the login-lockout SQL functions, whose `ip_address`
 * parameter is a Postgres `inet`. `getClientIp` can return 'localhost'
 * (development, no proxy) or 'unknown' (no trusted proxy header); neither
 * casts to `inet`, which made the lockout calls fail. Unresolvable clients
 * share one bucket instead, the same fail-closed choice `getClientIp` makes
 * for rate limiting, so the lockout still works for them.
 */
export function lockoutIp(ip: string): string {
  return isIP(ip) !== 0 ? ip : UNRESOLVED_LOCKOUT_IP;
}

/**
 * The rate-limit bucket for a client address: IPv6 by its /64, the block one
 * host or customer usually gets, so rotating addresses inside it buys no new
 * budget. Anything else is returned as is.
 */
export function ipBucket(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const groups = (s: string | undefined) => (s ? s.split(':') : []);
  const h = groups(head);
  const t = groups(tail);
  const full = tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  return `${full
    .slice(0, 4)
    .map((g) => Number.parseInt(g, 16).toString(16))
    .join(':')}::/64`;
}
