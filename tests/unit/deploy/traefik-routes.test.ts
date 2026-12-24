import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  renderBundle,
  renderTraefikRoutes,
  TRAEFIK_ROUTES_FILE,
} from '../../../src/lib/deploy/bundle.js';
import { createTempDir } from '../../_shared/temp-dir.js';

const routers = (text: string) => JSON.parse(text.replace(/^#.*$/gm, '')).http.routers;

const config = (text: string) => JSON.parse(text.replace(/^#.*$/gm, '')).http;

describe('renderTraefikRoutes', () => {
  it('routes only the enabled add-ons, each to its compose service', () => {
    const text = renderTraefikRoutes({ domain: 'example.com', features: { observability: true } });
    const r = routers(text);
    expect(Object.keys(r).sort()).toEqual(
      ['app', 'app-http', 'app-internal-deny', 'dashboard', 'grafana'].sort(),
    );
    expect(config(text).services.grafana.loadBalancer.servers).toEqual([
      { url: 'http://grafana:3000' },
    ]);
    expect(Object.keys(routers(renderTraefikRoutes({ domain: 'example.com' }))).sort()).toEqual(
      ['app', 'app-http', 'app-internal-deny', 'dashboard'].sort(),
    );
  });

  it('serves every panel at the path k8s does, on the apex, with its middleware order', () => {
    const all = { observability: true };
    const http = config(renderTraefikRoutes({ domain: 'example.com', features: all }));
    const auth = ['super-admin-auth', 'security-headers'];
    const expected: Record<string, [string, string[]]> = {
      dashboard: ['/admin/traefik', auth],
      grafana: ['/admin/grafana', auth],
    };
    for (const [name, [path, middlewares]] of Object.entries(expected)) {
      const router = http.routers[name];
      expect(router.rule).toBe(`Host(\`example.com\`) && PathPrefix(\`${path}\`)`);
      expect(router.entryPoints).toEqual(['websecure']);
      expect(router.middlewares).toEqual(middlewares);
      expect(router.priority).toBeGreaterThan(http.routers.app.priority);
      expect(router.priority).toBeLessThan(http.routers['app-internal-deny'].priority);
    }
    // The Traefik API lives under --api.basePath, never beside the app's /api.
    expect(JSON.stringify(http.routers)).not.toMatch(/PathPrefix\(`\/api\/(?!_internal)/);
    expect(
      Object.values(http.routers).every((r) =>
        /^Host\(`example\.com`\)/.test((r as { rule: string }).rule),
      ),
    ).toBe(true);
  });

  it('falls back to localhost without a domain, as the compose labels did', () => {
    const r = routers(renderTraefikRoutes({}));
    expect(r.app.rule).toBe('Host(`localhost`)');
    expect(r.dashboard.rule).toBe('Host(`localhost`) && PathPrefix(`/admin/traefik`)');
  });
});

describe('renderBundle volumes/traefik', () => {
  const cwd = process.cwd();
  let dir = '';
  afterEach(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });

  it("ships the project's own route files, never the dev-only ones, and writes the routes over a project copy", () => {
    dir = createTempDir('vc-bundle-traefik-');
    writeFileSync(join(dir, '.env'), '');
    const traefik = join(dir, 'volumes', 'traefik');
    mkdirSync(traefik, { recursive: true });
    for (const f of [
      'middlewares.yml',
      'middlewares.dev.yml',
      'vite-dev.yml',
      'mine.yml',
      TRAEFIK_ROUTES_FILE,
    ]) {
      writeFileSync(join(traefik, f), '# project copy\n');
    }
    process.chdir(dir);

    const stage = renderBundle('myproj', { domain: 'example.com' });
    try {
      const shipped = readdirSync(join(stage, 'volumes', 'traefik')).sort();
      expect(shipped).toEqual(['middlewares.yml', 'mine.yml', TRAEFIK_ROUTES_FILE].sort());
      expect(
        readFileSync(join(stage, 'volumes', 'traefik', TRAEFIK_ROUTES_FILE), 'utf8'),
      ).toContain('Host(`example.com`)');
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });
});
