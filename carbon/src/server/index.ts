import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createMiddleware } from 'hono/factory';
import { secureHeaders } from 'hono/secure-headers';
import { timeout } from 'hono/timeout';
import { auth } from './auth';
import { turnstileSiteKey } from './auth/turnstile';
import { pool } from './db/client';
import { startDatabase } from './db/startup';
import { startHostMaintenanceEmails } from './jobs/host-maintenance-email';
import { startSecurityAlerts } from './jobs/security-alert-email';
import { clientSettingsFromEnv } from './lib/client-settings';
import { buildCsp } from './lib/csp';
import { isApiDocsEnabled } from './lib/docs-settings';
import { env } from './lib/env';
import { handleAppError } from './lib/errors';
import { logger } from './lib/logger';
import { createRateLimiter } from './lib/rate-limiter';
import { serveClient } from './lib/seo';
import { accessLog } from './middleware/access-log';
import { applyAuthRateLimits } from './middleware/auth-rate-limits';
import { apiCors } from './middleware/cors';
import { crawlerTracking } from './middleware/crawler-tracking';
import { csrfProtection } from './middleware/csrf';
import { migrationsGate } from './middleware/migrations-gate';
import { securityEvents } from './middleware/security-events';
import { sessionMiddleware } from './middleware/session';
import { openApiSpec } from './openapi';
import { servicesStatusRoutes } from './routes/_internal/services-status';
import { verifyRoleRoutes } from './routes/_internal/verify-role';
import { healthRoutes } from './routes/health';
import { v1Routes } from './routes/v1';
import { adminAuditLogRoutes } from './routes/v1/admin/audit-log';
import { adminContactRoutes } from './routes/v1/admin/contact';
import { crawlerRoutes } from './routes/v1/admin/crawlers';
import { hostMaintenanceRoutes } from './routes/v1/admin/host-maintenance';
import { jobsRoutes } from './routes/v1/admin/jobs';
import { adminNewsletterRoutes } from './routes/v1/admin/newsletter';
import { securityEventsRoutes } from './routes/v1/admin/security-events';
import { authRoutes } from './routes/v1/auth';
import { billingRoutes } from './routes/v1/billing';
import { contactRoutes } from './routes/v1/contact';
import { fileReadRoutes, filesRoutes } from './routes/v1/files';
import { newsletterRoutes } from './routes/v1/newsletter';
import { performanceRoutes } from './routes/v1/performance';
import { statsRoutes } from './routes/v1/stats';
import { themeRoutes, themeStylesheet } from './routes/v1/theme';
import { billingWebhookRoutes } from './routes/webhooks/billing';
import type { HonoVariables } from './types';

const app = new Hono<{ Variables: HonoVariables }>();

// Anything a route throws without catching: generic 500 for the client, the
// error (database params stripped) for the log. Hono's default handler would
// console.error the raw error, and a Drizzle error's message carries every
// bound value of the failed query.
app.onError(handleAppError);

// ============================================================================
// SECURITY MIDDLEWARE
// ============================================================================

// Analytics (Plausible) CSP allowance. `configure analytics` sets
// PLAUSIBLE_* in .env; the tag the server renders into index.html
// (lib/client-settings.ts) can only load its script and POST /api/event if
// the CSP allows that origin. Derived from the configured script URL so
// Plausible Cloud and self-hosted instances both work, and from the same
// settings that render the tag, so an unconfigured project opens nothing.
// Without this the tag renders and every pageview is silently blocked
// (carbon8.dev, 2026-08-23: 0 visitors under a perfectly rendered tag).
const plausibleOrigin = clientSettingsFromEnv(process.env).plausible?.origin ?? null;

// Security headers (X-Content-Type-Options, X-Frame-Options, etc.)
app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy:
      process.env.NODE_ENV === 'production'
        ? buildCsp({
            siteUrl: env.SITE_URL,
            s3Endpoint: env.S3_ENDPOINT,
            plausibleOrigin,
            turnstile: Boolean(turnstileSiteKey),
          })
        : undefined,
    // HSTS: Force HTTPS for 1 year, include subdomains (production only)
    strictTransportSecurity:
      process.env.NODE_ENV === 'production' ? 'max-age=31536000; includeSubDomains' : false,
    xFrameOptions: 'DENY',
    xContentTypeOptions: 'nosniff',
    referrerPolicy: 'strict-origin-when-cross-origin',
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: 'same-origin',
  })
);

// Request timeout (30 seconds)
app.use('*', timeout(30000));

// Request logging
app.use('*', accessLog());

// 401/403/429 per minute for the admin dashboard and the spike alert.
app.use('*', securityEvents());

// Nothing but /api/health is served until the database migrations are
// applied (db/startup.ts verifyMigrationsAtStartup). Before every middleware that
// touches the database (crawler tracking, sessions).
app.use('*', migrationsGate());

// AI Visibility: record AI/search-crawler document fetches (fire-and-forget,
// never awaited). Deliberately registered here (on '*' and BEFORE the /api/*
// limiters) because crawlers fetch '/', '/docs/*', '/llms.txt' and the .md
// mirrors, never the API. The middleware itself filters out API/asset paths.
app.use('*', crawlerTracking);

// Rate limiting for API routes: 100 requests per minute per IP across all of
// /api/v1 (scoped, so walking many paths or ids buys no fresh budget).
app.use('/api/v1/*', createRateLimiter({ windowMs: 60 * 1000, max: 100, scope: 'api-v1' }));
// Both the exact liveness path AND the sub-paths: `/api/health` is an EXACT
// Hono match, so a bare `/api/health` rule would leave `/api/health/ready`
// (which does a DB round-trip) unlimited: an unauthenticated DB-amplification
// vector. Cover the bare path and the glob.
app.use('/api/health', createRateLimiter({ windowMs: 60 * 1000, max: 100 }));
app.use('/api/health/*', createRateLimiter({ windowMs: 60 * 1000, max: 100 }));

// The saved theme as CSS. The first paint of every page waits for it, so it is
// answered here, ahead of CORS, CSRF and the session lookup in the database.
// No .css in the path: a CDN that caches by file extension could keep old colors.
app.get('/api/theme', createRateLimiter({ windowMs: 60 * 1000, max: 100 }), themeStylesheet);

// Auth endpoints: a general budget plus strict per-IP caps on sign-in,
// sign-up, password reset, verification email and second factor (see
// middleware/auth-rate-limits.ts for each cap and why).
applyAuthRateLimits(app);

// Rate limiting for internal endpoints (higher threshold for infrastructure)
// These are called by Traefik for auth verification on each request
app.use('/api/_internal/*', createRateLimiter({ windowMs: 60 * 1000, max: 1000 }));

// Rate limiting for webhooks (higher threshold for external services)
// Stripe may send bursts of events (e.g., during subscription changes)
app.use('/api/webhooks/*', createRateLimiter({ windowMs: 60 * 1000, max: 500 }));

// CORS for SPA - restrict to allowed origins
app.use('/api/*', apiCors());

// Request body size limit. bodyLimit enforces the cap while READING the stream,
// not just by trusting the Content-Length header (which a client can under-state
// or omit with chunked transfer-encoding to smuggle an oversized body past a
// header-only check).
app.use(
  '/api/*',
  bodyLimit({
    maxSize: 10 * 1024 * 1024, // 10MB
    onError: (c) => c.json({ error: 'Request body too large' }, 413),
  })
);

// CSRF origin check on cookie-authenticated mutating requests, every content
// type (see middleware/csrf.ts; skips /api/auth, /api/webhooks, /api/_internal/verify-role).
app.use('/api/*', csrfProtection());

// Auth endpoints (sign-up, sign-in, sign-out, sessions, OAuth callbacks,
// email verification, password reset, magic link, admin plugin). Mounted
// before the session middleware: Better Auth reads its own cookies.
app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

// Session middleware: put the signed-in user (or null) on the context.
app.use('/api/*', sessionMiddleware);

// Per-account budget on /api/v1 (300 per minute per signed-in user), so one
// account spread over many IPs is still bounded. After the session middleware,
// which the limiter needs to key by user id.
app.use('/api/v1/*', createRateLimiter({ windowMs: 60 * 1000, max: 300, scope: 'api-v1-user' }));

// ============================================================================
// ROUTES
// ============================================================================

// Health check (public, used by load balancers)
app.route('/api/health', healthRoutes);

// Internal endpoints (for infrastructure, e.g., Traefik ForwardAuth)
// Rate-limited at higher threshold (1000/min) to allow infrastructure calls
app.route('/api/_internal/verify-role', verifyRoleRoutes);
app.route('/api/_internal/services/status', servicesStatusRoutes);

// Versioned API endpoints (authenticated)
app.route('/api/v1', v1Routes);
app.route('/api/v1/auth', authRoutes);
app.route('/api/v1/billing', billingRoutes);
app.route('/api/v1/admin/theme', themeRoutes);
app.route('/api/v1/admin/stats', statsRoutes);
app.route('/api/v1/admin/performance', performanceRoutes);

app.route('/api/v1/admin/jobs', jobsRoutes);
app.route('/api/v1/admin/host-maintenance', hostMaintenanceRoutes);
app.route('/api/v1/admin/security-events', securityEventsRoutes);
app.route('/api/v1/admin/crawlers', crawlerRoutes);
app.route('/api/v1/admin/contact', adminContactRoutes);
app.route('/api/v1/admin/newsletter', adminNewsletterRoutes);
app.route('/api/v1/admin/audit-log', adminAuditLogRoutes);
app.route('/api/v1/contact', contactRoutes);
app.route('/api/v1/newsletter', newsletterRoutes);
app.route('/api/v1/files', filesRoutes);
app.route('/api/files', fileReadRoutes);

// Webhooks (no auth required, signature verified internally)
// Note: Must receive raw body for signature verification
app.route('/api/webhooks/billing', billingWebhookRoutes);

// Backwards compatibility: redirect old /api/* to /api/v1/*
app.get('/api/me', (c) => c.redirect('/api/v1/me', 301));
app.get('/api/organizations', (c) => c.redirect('/api/v1/organizations', 301));
app.post('/api/organizations', (c) => c.redirect('/api/v1/organizations', 307));

// ============================================================================
// API DOCUMENTATION
// ============================================================================

// The API documentation surface (spec + both viewers) is gated on a runtime
// setting a super admin can flip, so the check has to happen per request
// rather than at mount time. isApiDocsEnabled() is cached and fails closed.
const requireApiDocsEnabled = createMiddleware(async (c, next) => {
  if (!(await isApiDocsEnabled())) {
    return c.notFound();
  }
  await next();
});

// Serve OpenAPI spec under /api so Vite proxy works
app.get('/api/openapi.json', requireApiDocsEnabled, (c) => c.json(openApiSpec));

// API docs (dev-only dependencies, conditionally loaded)
if (process.env.NODE_ENV !== 'production') {
  const [{ apiReference }, { swaggerUI }] = await Promise.all([
    import('@scalar/hono-api-reference'),
    import('@hono/swagger-ui'),
  ]);
  app.get(
    '/api/docs',
    requireApiDocsEnabled,
    apiReference({
      url: '/api/openapi.json',
      pageTitle: '{{PROJECT_DISPLAY_NAME}} API',
      theme: 'default',
      // Scalar's own toolbar, hosting invitation and AI chat: on by default
      // on localhost, and they advertise Scalar's products on your docs.
      showDeveloperTools: 'never',
      agent: { disabled: true },
    })
  );
  app.get('/api/swagger', requireApiDocsEnabled, swaggerUI({ url: '/api/openapi.json' }));
}

// ============================================================================
// STATIC FILE SERVING (Production) / API Docs redirect (Development)
// ============================================================================

if (process.env.NODE_ENV === 'production') {
  // The SPA shell, the files that name the public origin and the static
  // files, each environment's values filled in (lib/seo.ts serveClient).
  serveClient(app);
} else {
  // Development: redirect root to API docs (frontend served by Vite dev server).
  // With the API docs turned off there is nothing to redirect to, so say so
  // rather than bouncing the developer into a 404.
  app.get('/', async (c) => {
    if (!(await isApiDocsEnabled())) {
      return c.text('API documentation is disabled in admin settings.', 404);
    }
    return c.redirect('/api/docs');
  });
}

// ============================================================================
// SERVER STARTUP
// ============================================================================

const port = env.DEV_API_PORT ?? env.PORT + env.DEV_PORT_OFFSET;

// Login attempt cleanup is handled by pg_cron (db/migrations/0002_baseline_post.sql)

logger.info({ port }, 'Starting server');

const server = serve({
  fetch: app.fetch,
  port,
});

// Not awaited: the server must come up even while Postgres is still starting
// (readiness reports it down meanwhile, and the migrations gate answers 503).
// Once the database answers: wait until the migrate step has applied every
// migration (the app applies none: db/migrate-cli.ts runs them as the owner),
// confirm the connection role (the process exits if it does not bypass RLS,
// or, in production, is a superuser or owns a table), then ensure the
// ADMIN_EMAIL super admin exists (db/startup.ts startDatabase).
void startDatabase();

// Daily 09:00 UTC email to the super admins when servers need a restart.
const stopHostMaintenanceEmails = startHostMaintenanceEmails();
const stopSecurityAlerts = startSecurityAlerts();

// Graceful shutdown handler - drain in-flight requests before exiting
let isShuttingDown = false;
const SHUTDOWN_TIMEOUT_MS = 10000;

const shutdown = (signal: string) => {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info({ signal }, 'Shutting down gracefully...');
  stopHostMaintenanceEmails();
  stopSecurityAlerts();

  // Stop accepting new connections and wait for in-flight requests to finish
  server.close(() => {
    logger.info('All connections closed');
    pool.end().finally(() => process.exit(0));
  });

  // Force exit if draining takes too long
  setTimeout(() => {
    logger.warn('Shutdown timeout reached, forcing exit');
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS).unref();
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

export default app;
