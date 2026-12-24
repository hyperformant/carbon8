import { eq } from 'drizzle-orm';
import { adminDb } from '../db/client';
import { dbErrorForLog } from '../db/errors';
import { appSettings } from '../db/schema';
import { logger } from './logger';

// Shorter TTL than the MFA gate (60s): flipping docs visibility is an
// interactive admin action, and an operator who turns the API surface off
// expects to see it gone rather than to wait out a cache.
const TTL_MS = 30_000;
let cache: { value: boolean; expiresAt: number } | null = null;

/** Test-only: clear the cached api-docs flag. */
export function __resetDocsSettingsCache(): void {
  cache = null;
}

/**
 * Whether the API docs are on when no super admin has set them: off in
 * production (OWASP API9:2023, a published map of every route helps whoever
 * walks the API), on in development.
 */
export function apiDocsDefault(): boolean {
  return process.env.NODE_ENV !== 'production';
}

/**
 * Whether the API documentation surface is enabled application-wide
 * (app_settings.api_docs_enabled.enabled, else apiDocsDefault()).
 *
 * Governs the Scalar reference (/api/docs), the raw spec
 * (/api/openapi.json), and the dev-only Swagger UI (/api/swagger) as one
 * unit: the spec is what the other two render, so serving it while hiding
 * the viewers would not actually take the documentation down.
 *
 * Cached for 30s to keep the DB off these request paths. A read failure
 * FAILS CLOSED (false): an outage never publishes docs an admin turned off.
 */
export async function isApiDocsEnabled(): Promise<boolean> {
  if (cache && cache.expiresAt > Date.now()) {
    return cache.value;
  }
  try {
    const [row] = await adminDb
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, 'api_docs_enabled'))
      .limit(1);
    const value = (row?.value ?? null) as { enabled?: boolean } | null;
    const enabled = typeof value?.enabled === 'boolean' ? value.enabled : apiDocsDefault();
    cache = { value: enabled, expiresAt: Date.now() + TTL_MS };
    return enabled;
  } catch (err) {
    logger.warn(
      { err: dbErrorForLog(err) },
      'docs-settings: failed to read app_settings.api_docs_enabled; failing closed'
    );
    return false;
  }
}
