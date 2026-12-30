import '../../_helpers/setup-integration';
import { inspectRoutes } from 'hono/dev';
import { describe, expect, it, vi } from 'vitest';

/**
 * The API reference (src/server/openapi.ts) is written by hand. This compares
 * it with the routes the server registers, so that adding, renaming or
 * removing a route fails here until the reference says the same.
 */

// Importing the server module starts the server: nothing may listen, connect
// or schedule here.
vi.mock('@hono/node-server', () => ({ serve: () => ({ close: (done: () => void) => done() }) }));
vi.mock('@server/db/startup', () => ({ startDatabase: async () => undefined }));
vi.mock('@server/jobs/host-maintenance-email', () => ({
  startHostMaintenanceEmails: () => () => undefined,
}));
vi.mock('@server/jobs/security-alert-email', () => ({ startSecurityAlerts: () => () => undefined }));
vi.mock('@server/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const { default: app } = await import('@server/index');
const { openApiSpec } = await import('@server/openapi');

/** Served, and left out of the reference on purpose. `/*` covers all below it. */
const LEFT_OUT: Record<string, string> = {
  '/api/auth/*': 'belongs to Better Auth; the introduction says how to sign in',
  '/api/_internal/*': 'for Traefik and the admin pages, not for callers',
  '/api/me': 'an old address that redirects to /api/v1/me',
  '/api/organizations': 'an old address that redirects to /api/v1/organizations',
  '/api/openapi.json': 'the reference itself',
  '/api/docs': 'the reference itself',
  '/api/swagger': 'the reference itself',
  '/': 'redirects to the reference, in development only',
};

/** OpenAPI has no wildcard, so the reference names the parts of these paths. */
const WILDCARDS: Record<string, string> = {
  '/api/files/*': '/api/files/{folder}/{userId}/{file}',
};

const isLeftOut = (path: string) =>
  Object.keys(LEFT_OUT).some((entry) =>
    entry.endsWith('/*') ? path.startsWith(entry.slice(0, -1)) : path === entry
  );

const served = [
  ...new Set(
    inspectRoutes(app)
      // `use` registers for ALL methods, like `all`: only the first is middleware.
      .filter((route) => route.method !== 'ALL' || !route.isMiddleware)
      .filter((route) => !isLeftOut(route.path))
      .map(({ method, path }) => {
        return `${method} ${WILDCARDS[path] ?? path.replace(/:(\w+)/g, '{$1}')}`;
      })
  ),
];

const described = Object.entries(openApiSpec.paths).flatMap(([path, operations]) =>
  Object.entries(operations).map(([method, operation]) => ({
    route: `${method.toUpperCase()} ${path}`,
    path,
    operation,
  }))
);

describe('the API reference and the routes say the same', () => {
  it('describes every route', () => {
    const missing = served.filter((route) => !described.some((entry) => entry.route === route));
    expect(missing, 'Describe these routes in src/server/openapi.ts.').toEqual([]);
  });

  it('describes no route the server does not have', () => {
    const gone = described.map((entry) => entry.route).filter((route) => !served.includes(route));
    expect(gone, 'Remove these from src/server/openapi.ts, or fix their path.').toEqual([]);
  });

  it('describes each parameter that is in a path', () => {
    for (const { route, path, operation } of described) {
      const inPath = (operation.parameters ?? []).filter((p) => p.in === 'path').map((p) => p.name);
      expect(inPath, route).toEqual([...path.matchAll(/\{(\w+)\}/g)].map((match) => match[1]));
    }
  });

  it('says that the session is a cookie, not a bearer token', () => {
    // The API reads only the session cookie. A reference that promises bearer
    // auth sends integrators, and agents, after a header the server ignores.
    expect(Object.values(openApiSpec.components.securitySchemes)).toEqual([
      expect.objectContaining({ type: 'apiKey', in: 'cookie' }),
    ]);
  });
});
