import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { describe, expect, it, vi } from 'vitest';
import { clientSettingsFromEnv } from '@server/lib/client-settings';
import { buildConnectSrc, buildCsp } from '@server/lib/csp';

// lib/seo.ts imports the logger, which validates the environment at import.
vi.mock('@server/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
const { serveClient } = await import('@server/lib/seo');

const SRC = join(import.meta.dirname, '../../../src');

const base = {
  siteUrl: 'https://app.example.com',
  s3Endpoint: undefined,
  plausibleOrigin: null,
};

describe('buildConnectSrc', () => {
  it('includes the S3 endpoint origin when S3_ENDPOINT is set', () => {
    const src = buildConnectSrc({ ...base, s3Endpoint: 'https://fsn1.your-objectstorage.com/' });
    expect(src).toContain('https://fsn1.your-objectstorage.com');
  });

  it('uses the origin only, dropping any path on the endpoint', () => {
    const src = buildConnectSrc({ ...base, s3Endpoint: 'https://s3.example.com:9000/some/path' });
    expect(src).toContain('https://s3.example.com:9000');
    expect(src.some((s) => s.includes('/some/path'))).toBe(false);
  });

  it('omits any S3 origin when S3_ENDPOINT is unset', () => {
    expect(buildConnectSrc(base)).toEqual([
      "'self'",
      'https://app.example.com',
      'https://cloudflareinsights.com',
      'https://api.github.com',
    ]);
  });

  it('ignores an unparseable S3 endpoint instead of throwing', () => {
    expect(buildConnectSrc({ ...base, s3Endpoint: 'not a url' })).toHaveLength(4);
  });

  it('appends the plausible origin', () => {
    const src = buildConnectSrc({ ...base, plausibleOrigin: 'https://plausible.io' });
    expect(src).toContain('https://plausible.io');
  });
});

describe('buildCsp', () => {
  it('allows no inline script, with every optional integration off or on', () => {
    const on = { ...base, plausibleOrigin: 'https://plausible.io', turnstile: true };
    for (const opts of [{ ...base, turnstile: false }, on]) {
      const { scriptSrc } = buildCsp(opts);
      expect(scriptSrc).toContain("'self'");
      expect(scriptSrc.filter((s) => s.startsWith("'unsafe") || s === 'data:')).toEqual([]);
    }
  });

  it('opens an integration only while it is set up', () => {
    const off = buildCsp({ ...base, turnstile: false });
    expect(off.scriptSrc).toEqual(["'self'", 'https://static.cloudflareinsights.com']);
    expect(off.frameSrc).toBeUndefined();

    const on = buildCsp({ ...base, plausibleOrigin: 'https://p.example', turnstile: true });
    expect(on.scriptSrc).toContain('https://p.example');
    expect(on.connectSrc).toContain('https://p.example');
    expect(on.scriptSrc).toContain('https://challenges.cloudflare.com');
    expect(on.frameSrc).toContain('https://challenges.cloudflare.com');
  });

  it('is the policy src/server/index.ts sends in production', () => {
    const index = readFileSync(join(SRC, 'server/index.ts'), 'utf-8');
    expect(index).toMatch(
      /contentSecurityPolicy:\s*process\.env\.NODE_ENV === 'production'\s*\? buildCsp\(/
    );
  });
});

/**
 * What script-src blocks in `html`: script elements with no src (data blocks
 * such as JSON-LD are not scripts to CSP), inline event handlers and
 * javascript: URLs.
 */
function inlineScripts(html: string): string[] {
  const elements = [...html.matchAll(/<script\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)]
    .filter(([, attrs]) => !/\ssrc\s*=/i.test(attrs))
    .filter(([, attrs]) => !/\stype\s*=\s*["']?application\/(?:ld\+)?json\b/i.test(attrs));
  const handlers = [...html.matchAll(/<[a-z][^>]*\s(?:on[a-z]+\s*=\s*["']|href\s*=\s*["']?javascript:)[^>]*>/gi)];
  return [...elements, ...handlers].map(([tag]) => tag);
}

describe('no inline script: the CSP would block it, so put it in a file', () => {
  it('the check finds inline scripts, handlers and javascript: URLs', () => {
    for (const html of [
      '<script>x()</script>',
      '<script type="module">x()</script>',
      '<script data-src="a">x()</script>',
      '<img src="a" onerror="x()">',
      '<a href="javascript:x()">',
    ]) {
      expect(inlineScripts(html), html).toHaveLength(1);
    }
    for (const html of [
      '<script type="module" src="/main.tsx"></script>',
      '<script type="application/ld+json">{}</script>',
    ]) {
      expect(inlineScripts(html), html).toEqual([]);
    }
  });

  it('nothing under src/server or in an .html file under src writes one', () => {
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf-8' }).filter(
      (f) => f.endsWith('.html') || (f.startsWith('server') && /\.tsx?$/.test(f))
    );
    expect(files).toContain('client/index.html');
    expect(files).toContain('server/lib/seo.ts');
    const found = files.flatMap((f) =>
      inlineScripts(readFileSync(join(SRC, f), 'utf-8')).map((tag) => `${f}: ${tag}`)
    );
    expect(found).toEqual([]);
  });

  it('every page served under the policy has only scripts it allows', async () => {
    const dist = mkdtempSync(join(tmpdir(), 'csp-dist-test-'));
    try {
      mkdirSync(join(dist, 'client'));
      mkdirSync(join(dist, 'seo'));
      writeFileSync(
        join(dist, 'client/index.html'),
        readFileSync(join(SRC, 'client/index.html'), 'utf-8')
      );
      const jsonLd = { '@type': 'WebSite', name: '</script><script>x()</script>' };
      writeFileSync(
        join(dist, 'seo/route-meta.json'),
        JSON.stringify({ routes: { '/': { title: 'Home', description: 'Home', jsonLd } } })
      );
      const settings = clientSettingsFromEnv({
        SITE_URL: base.siteUrl,
        PLAUSIBLE_DOMAIN: 'app.example.com',
      });
      const plausibleOrigin = settings.plausible?.origin ?? null;
      const app = new Hono();
      const contentSecurityPolicy = buildCsp({ ...base, plausibleOrigin, turnstile: false });
      app.use(secureHeaders({ contentSecurityPolicy }));
      serveClient(app, dist, settings);

      for (const path of ['/', '/login', '/no/such/page']) {
        const res = await app.request(path);
        const html = await res.text();
        const csp = res.headers.get('Content-Security-Policy') ?? '';
        const scriptSrc = /script-src ([^;]*)/.exec(csp)?.[1].split(' ') ?? [];
        expect(scriptSrc, path).not.toContain("'unsafe-inline'");
        expect(csp, path).toContain("base-uri 'self'");
        expect(csp, path).toContain("object-src 'none'");
        expect(csp, path).toContain("frame-ancestors 'none'");
        expect(inlineScripts(html), path).toEqual([]);

        const srcs = [...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)].map(([, src]) => src);
        // theme-init.js, the analytics tag and the app.
        expect(srcs, path).toHaveLength(3);
        for (const src of srcs) {
          if (!src.startsWith('/')) expect(scriptSrc, path).toContain(new URL(src).origin);
        }
      }
      expect(await (await app.request('/')).text()).toContain('<script type="application/ld+json">');
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
});
