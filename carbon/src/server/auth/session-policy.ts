/**
 * Session lifetimes (NIST SP 800-63B-4 2.1.3, AAL1; OWASP ASVS 7.3.1, 7.3.2,
 * 7.5.1): a session ends after 7 days without use (each day of use slides
 * it), and 30 days after sign-in whatever happens (capSessionExpiry in
 * auth/impersonation.ts). Changing how an account signs in, or deleting it,
 * needs a session at most 10 minutes old.
 * Why: docs/decisions/2026-12-23-auth-security-best-practices.md
 */
export const SESSION_IDLE_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_REFRESH_SECONDS = 24 * 60 * 60;
export const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const FRESH_AGE_SECONDS = 10 * 60;
