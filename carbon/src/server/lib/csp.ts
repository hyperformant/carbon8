/** Origin of a URL, or null when it is missing or unparseable. */
function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/**
 * Production CSP `connect-src` list.
 *
 * Production serves ONE origin: the SPA and the Hono API (auth included) both
 * live on SITE_URL, so 'self' + SITE_URL covers every first-party call.
 *
 * The S3 endpoint origin is needed because the browser PUTs uploads straight to
 * the presigned URL. The S3 client uses `forcePathStyle: true`, so presigned
 * URLs are `<endpoint>/<bucket>/<key>`, on the endpoint's own origin (never the
 * virtual-hosted `<bucket>.<host>` form).
 */
export function buildConnectSrc(opts: {
  siteUrl: string;
  s3Endpoint: string | undefined;
  plausibleOrigin: string | null;
}): string[] {
  return [
    "'self'",
    opts.siteUrl,
    'https://cloudflareinsights.com',
    'https://api.github.com',
    opts.plausibleOrigin,
    originOf(opts.s3Endpoint),
  ].filter(Boolean) as string[];
}

/** Cloudflare Turnstile's script and widget frame, only while it is set up. */
const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

/**
 * The production Content-Security-Policy (secureHeaders in src/server/index.ts).
 *
 * SECURITY: script-src has no 'unsafe-inline', so an injected inline script or
 * event handler never runs. The app serves no inline script of its own, so it
 * needs no nonce, which the cached, ETagged HTML of lib/seo.ts could not carry.
 * Put a new script in a file. Adding 'unsafe-inline' back undoes the protection
 * (tests/unit/server/csp.test.ts). JSON-LD is a data block: CSP ignores it.
 */
export function buildCsp(opts: {
  siteUrl: string;
  s3Endpoint: string | undefined;
  plausibleOrigin: string | null;
  turnstile: boolean;
}) {
  return {
    defaultSrc: ["'self'"],
    scriptSrc: [
      "'self'",
      'https://static.cloudflareinsights.com',
      ...(opts.plausibleOrigin ? [opts.plausibleOrigin] : []),
      ...(opts.turnstile ? [TURNSTILE_ORIGIN] : []),
    ],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:', 'https:'],
    // 'self' + SITE_URL, analytics, and the S3 endpoint origin (the browser
    // PUTs uploads straight to the presigned URL).
    connectSrc: buildConnectSrc(opts),
    fontSrc: ["'self'", 'data:'],
    objectSrc: ["'none'"],
    // An injected <base> would point every relative script URL at another origin.
    baseUri: ["'self'"],
    // The Turnstile widget is an iframe (default-src 'self' otherwise).
    ...(opts.turnstile ? { frameSrc: ["'self'", TURNSTILE_ORIGIN] } : {}),
    frameAncestors: ["'none'"],
  };
}
