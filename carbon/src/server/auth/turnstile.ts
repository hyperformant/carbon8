import { env } from '../lib/env';

/**
 * Cloudflare Turnstile, opt-in: on only with both keys set. The site key is
 * public (the client renders the widget with it, GET /api/v1/auth/settings);
 * the secret never leaves the server.
 */
export const turnstileSiteKey: string | null =
  env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? env.TURNSTILE_SITE_KEY : null;

/** Every endpoint a bot would script: new accounts, guesses and email sends. */
export const CAPTCHA_ENDPOINTS = [
  '/sign-up/email',
  '/sign-in/email',
  '/sign-in/magic-link',
  '/request-password-reset',
];
