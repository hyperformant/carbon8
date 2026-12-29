import type { Context, Next } from 'hono';
import Redis from 'ioredis';
import { redactPath } from '../middleware/access-log';
import { getClientIp, ipBucket } from './client-ip';
import { env } from './env';
import { logger } from './logger';

// =============================================================================
// RATE LIMIT STORE INTERFACE
// =============================================================================

interface RateLimitResult {
  count: number;
  resetTime: number;
  allowed: boolean;
}

interface RateLimitStore {
  increment(key: string, windowMs: number, max: number): Promise<RateLimitResult>;
  isHealthy(): boolean;
}

// =============================================================================
// IN-MEMORY STORE (fallback when Redis unavailable)
// =============================================================================

class InMemoryStore implements RateLimitStore {
  private store: Map<string, { count: number; resetTime: number }> = new Map();

  constructor() {
    // Clean up old entries every minute
    setInterval(() => {
      const now = Date.now();
      for (const [key, value] of this.store.entries()) {
        if (value.resetTime < now) {
          this.store.delete(key);
        }
      }
    }, 60000);
  }

  async increment(key: string, windowMs: number, max: number): Promise<RateLimitResult> {
    const now = Date.now();
    const entry = this.store.get(key);

    if (!entry || entry.resetTime < now) {
      const resetTime = now + windowMs;
      this.store.set(key, { count: 1, resetTime });
      return { count: 1, resetTime, allowed: true };
    }

    entry.count++;
    return {
      count: entry.count,
      resetTime: entry.resetTime,
      allowed: entry.count <= max,
    };
  }

  isHealthy(): boolean {
    return true;
  }
}

// =============================================================================
// REDIS STORE (for distributed rate limiting)
// =============================================================================

/** Reconnect forever, backing off to 5 s, so the shared count returns with Redis. */
export function redisRetryDelay(times: number): number {
  return Math.min(times * 200, 5000);
}

/**
 * Rejects when Redis has not answered for 250 ms. Every /api request waits for
 * its count, and the first paint waits for /api/theme.
 *
 * SECURITY: with setImmediate, an answer that is already here is read first. A
 * plain timer (or ioredis's commandTimeout) also fires when this process was
 * busy, and one large request body keeps it busy. The caller would then be
 * counted in memory, where every count starts at 0.
 */
function redisSilence(): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => setImmediate(reject, new Error('Redis did not answer in 250 ms')), 250);
  });
}

class RedisStore implements RateLimitStore {
  private client: Redis;
  private healthy = false;

  constructor(redisUrl: string) {
    this.client = new Redis(redisUrl, {
      maxRetriesPerRequest: 1,
      retryStrategy: redisRetryDelay,
      lazyConnect: true,
    });

    this.client.on('connect', () => {
      this.healthy = true;
      logger.info('Redis connected for rate limiting');
    });

    // Error level: while Redis is down each app copy counts alone, so a
    // limit is effectively multiplied by the number of copies.
    this.client.on('error', (err) => {
      this.healthy = false;
      logger.error({ err: err.message }, 'Redis error: rate limits counted in memory per app copy');
    });

    this.client.on('close', () => {
      this.healthy = false;
    });

    // Attempt connection
    this.client.connect().catch(() => {
      // Connection failed, will use fallback
    });
  }

  async increment(key: string, windowMs: number, max: number): Promise<RateLimitResult> {
    const now = Date.now();
    const windowKey = `ratelimit:${key}:${Math.floor(now / windowMs)}`;
    const resetTime = Math.ceil(now / windowMs) * windowMs + windowMs;

    try {
      // Use Redis MULTI for atomic increment and TTL set
      const results = await Promise.race([
        this.client
          .multi()
          .incr(windowKey)
          .pexpire(windowKey, windowMs + 1000) // Extra 1s buffer
          .exec(),
        redisSilence(),
      ]);

      if (!results || results[0][0]) {
        throw new Error('Redis transaction failed');
      }

      const count = results[0][1] as number;
      return {
        count,
        resetTime,
        allowed: count <= max,
      };
    } catch (err) {
      // Redis operation failed: count in memory until there is a new connection.
      // After a timeout the old one is still open, so the first request that
      // fails replaces it.
      if (this.healthy) this.client.disconnect(true);
      this.healthy = false;
      throw err;
    }
  }

  isHealthy(): boolean {
    return this.healthy;
  }

  /** The connection itself, for other short-lived shared counters. */
  get redis(): Redis {
    return this.client;
  }
}

// =============================================================================
// HYBRID STORE (Redis with in-memory fallback)
// =============================================================================

class HybridStore implements RateLimitStore {
  private redisStore: RedisStore | null = null;
  private memoryStore: InMemoryStore;

  constructor(redisUrl?: string) {
    this.memoryStore = new InMemoryStore();

    if (redisUrl) {
      this.redisStore = new RedisStore(redisUrl);
    } else if (env.NODE_ENV === 'production') {
      // Compose runs one app copy, where this is exact; every k8s deploy sets REDIS_URL.
      logger.info(
        'REDIS_URL not set: rate limits are counted in memory, exact while one app copy runs'
      );
    }
  }

  async increment(key: string, windowMs: number, max: number): Promise<RateLimitResult> {
    // Try Redis first if available
    if (this.redisStore?.isHealthy()) {
      try {
        return await this.redisStore.increment(key, windowMs, max);
      } catch (err) {
        logger.error(
          { err: (err as Error).message },
          'Redis unavailable, falling back to in-memory rate limiting'
        );
      }
    }

    // Use in-memory fallback
    return this.memoryStore.increment(key, windowMs, max);
  }

  isHealthy(): boolean {
    return this.redisStore?.isHealthy() || this.memoryStore.isHealthy();
  }

  /** The Redis connection while it is up, else null. */
  healthyRedis(): Redis | null {
    return this.redisStore?.isHealthy() ? this.redisStore.redis : null;
  }
}

// =============================================================================
// SINGLETON STORE INSTANCE
// =============================================================================

let store: HybridStore | null = null;

function getStore(): HybridStore {
  if (!store) {
    store = new HybridStore(env.REDIS_URL);
  }
  return store;
}

/** The rate limiter's Redis connection while it is up, else null (lib/security-events.ts). */
export function sharedRedis(): Redis | null {
  return getStore().healthyRedis();
}

// =============================================================================
// RATE LIMITER MIDDLEWARE
// =============================================================================

/**
 * Count one hit on `key` in its own bucket; false once the window's cap is
 * passed. For limits keyed by something other than the caller, such as the
 * recipient of an email.
 */
export async function consumeRateLimit(
  key: string,
  windowMs: number,
  max: number
): Promise<boolean> {
  const result = await getStore().increment(`${key}:${windowMs}:${max}`, windowMs, max);
  return result.allowed;
}

/**
 * `scope` gives the limiter one bucket per caller across every path it
 * covers (an app-wide budget); without it each path counts on its own (a
 * per-endpoint cap).
 */
export function createRateLimiter(options: { windowMs: number; max: number; scope?: string }) {
  return async (c: Context, next: Next) => {
    // SECURITY: prefer a per-user bucket for authenticated requests so a single
    // account behind a shared/NAT'd IP can't exhaust everyone else's budget (and
    // can't dodge its own limit by rotating IPs). Falls back to the trusted
    // client IP, resolved via getClientIp, which ignores attacker-supplied
    // X-Forwarded-For entries; IPv6 counts per /64 (ipBucket). The limiters in
    // index.ts that run before the session middleware key by IP.
    const user = c.get('user');
    const identifier = user?.id ? `user:${user.id}` : `ip:${ipBucket(getClientIp(c))}`;
    // The window and cap are part of the key: two limiters on one path (a
    // general budget and a strict cap) must each keep their own count.
    const key = `${identifier}:${options.scope ?? c.req.path}:${options.windowMs}:${options.max}`;
    const now = Date.now();

    const result = await getStore().increment(key, options.windowMs, options.max);
    const remaining = Math.max(0, options.max - result.count);
    const reset = Math.ceil(result.resetTime / 1000);

    c.res.headers.set('X-RateLimit-Limit', String(options.max));
    c.res.headers.set('X-RateLimit-Remaining', String(remaining));
    c.res.headers.set('X-RateLimit-Reset', String(reset));

    if (!result.allowed) {
      // Log rate limit violations for security monitoring
      logger.warn(
        { identifier, path: redactPath(c.req.path), count: result.count },
        'Rate limit exceeded'
      );
      return c.json(
        { error: 'Too many requests', retryAfter: Math.ceil((result.resetTime - now) / 1000) },
        429
      );
    }

    await next();
  };
}
