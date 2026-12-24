# 2026-12-23: The production CSP allows no inline script, and uses no nonce

`script-src` in the generated app's production CSP no longer has
`'unsafe-inline'` (OWASP ASVS 5.0 V3), and `base-uri 'self'` is new. The
policy moved from `carbon/src/server/index.ts` to `buildCsp` in
`carbon/src/server/lib/csp.ts`, where a test can read it.

**Why:** `'unsafe-inline'` lets any script an attacker gets into a page run,
which is most of what a CSP is there to stop. Nothing used it: the built
page has one module script and, when set up, the Plausible tag, both loaded
by URL. Turnstile adds its own by URL. JSON-LD is a data block, which CSP
does not check.

**Why no nonce:** a nonce must differ on every response, but the HTML is
rendered once per route, kept in memory and answered with an ETag and 304
(`lib/seo.ts`). Nonces would cost that cache to allow inline scripts the
app does not have.

**One policy for every route:** the API reference at `/api/docs` is part of
the client bundle in production and needs no exception. The Scalar and
Swagger pages that do write inline scripts exist only outside production.

**Left out:** `style-src` keeps `'unsafe-inline'`, since `index.html`, the
charts and UI libraries write inline styles.

**Do not undo:** do not add `'unsafe-inline'` back for one script. Put it in
a file.

**Guard:** `carbon/tests/unit/server/csp.test.ts`.
