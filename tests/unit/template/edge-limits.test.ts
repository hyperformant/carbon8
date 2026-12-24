import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load, loadAll } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { renderTraefikRoutes } from '../../../src/lib/deploy/bundle.js';

/**
 * The per-client edge limits on the app's catch-all route are the same in
 * compose and k8s, and group by client address: inFlightReq with no
 * sourceCriterion groups by Host, one cap shared by every client.
 */

const read = (rel: string) => readFileSync(join(process.cwd(), rel), 'utf-8');
const EDGE = ['edge-in-flight', 'edge-rate-limit'];

type Mw = Record<string, { sourceCriterion?: unknown }>;

const compose = (
  load(read('carbon/volumes/traefik/middlewares.yml')) as {
    http: { middlewares: Record<string, Mw> };
  }
).http.middlewares;
const k8s = Object.fromEntries(
  (
    loadAll(read('carbon/k8s/base/traefik/middleware.yaml')) as {
      metadata: { name: string };
      spec: Mw;
    }[]
  ).map((d) => [d.metadata.name, d.spec]),
);

describe('edge limits', () => {
  it.each(EDGE)('%s is defined the same in compose and k8s, keyed by client IP', (name) => {
    expect(compose[name]).toEqual(k8s[name]);
    const [spec] = Object.values(k8s[name]);
    expect(spec.sourceCriterion).toEqual({ ipStrategy: { ipv6Subnet: 64 } });
  });

  it('the compose app router and the k8s catch-all route both use them', () => {
    const app = (
      JSON.parse(renderTraefikRoutes({ domain: 'example.com' }).replace(/^#.*$/gm, '')) as {
        http: { routers: Record<string, { middlewares?: string[] }> };
      }
    ).http.routers.app;
    expect(app.middlewares).toEqual(EDGE);

    const [ingress] = loadAll(read('carbon/k8s/base/traefik/ingressroute.yaml')) as {
      spec: { routes: { match: string; middlewares: { name: string }[] }[] };
    }[];
    const catchAll = ingress.spec.routes.find((r) => r.match === 'PathPrefix(`/`)');
    expect(catchAll?.middlewares.map((m) => m.name).slice(0, 2)).toEqual(EDGE);
  });
});
