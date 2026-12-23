/**
 * Every service a generated app can run is started by a CI workflow, or is
 * listed in NOT_BOOTED_YET with the reason. The admission rule for a bundled
 * service (docs/decisions/2026-12-23-bundled-services-supply-chain-and-ci.md)
 * asks for a smoke test CI runs: n8n shipped for months with major bumps
 * nobody had booted. A new add-on in services/index.json fails here until it
 * names the workflow that boots it.
 */
import { readFileSync } from 'node:fs';
import { load as loadYaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';

const ADDONS = (JSON.parse(readFileSync('services/index.json', 'utf-8')) as { name: string }[]).map(
  (s) => s.name,
);
/** The compose prod stack's own containers (carbon/docker-compose.prod.yml). */
const CORE = ['app', 'db', 'traefik', 'docker-socket-proxy'];
const SHIPPED = [...CORE, ...ADDONS];

/** service: the workflow that boots it, and the line or test file in it that does. */
const BOOTED_IN_CI: Record<string, { workflow: string; runs: string }> = {
  db: { workflow: 'test.yml', runs: 'up --pull never -d --wait db' },
  traefik: {
    workflow: 'docker-newest.yml',
    runs: 'tests/integration/docker/traefik-file-routes.test.ts',
  },
  'docker-socket-proxy': {
    workflow: 'docker-newest.yml',
    runs: 'tests/integration/docker/traefik-file-routes.test.ts',
  },
};

/** Shipped, and no CI workflow starts it. Each is a gap to close, not a pass. */
const NOT_BOOTED_YET: Record<string, string> = {
  app: 'test.yml builds the image and runs node in it, and Template Tests run its routes in-process; the server starts only in e2e, which is dispatch-only',
  observability:
    'tests/integration/docker/optional-services.test.ts boots it, and no workflow runs that file',
  redis:
    'k8s base runs it in every k8s e2e deploy, which is dispatch-only; nothing boots the compose add-on',
  n8n: 'being removed',
  metabase: 'being removed',
};

const workflow = (file: string) => readFileSync(`.github/workflows/${file}`, 'utf-8');

describe('every shipped service boots in CI', () => {
  it('lists every shipped service exactly once', () => {
    for (const s of SHIPPED) {
      expect([s in BOOTED_IN_CI, s in NOT_BOOTED_YET].filter(Boolean), s).toHaveLength(1);
    }
    for (const s of [...Object.keys(BOOTED_IN_CI), ...Object.keys(NOT_BOOTED_YET)]) {
      expect(SHIPPED, `${s} is not shipped: delete its entry`).toContain(s);
    }
  });

  for (const [service, { workflow: file, runs }] of Object.entries(BOOTED_IN_CI)) {
    it(`${service}: ${file} boots it unattended`, () => {
      const text = workflow(file);
      expect(text).toContain(runs);
      const on = (loadYaml(text) as { on: Record<string, unknown> }).on;
      expect(
        ['schedule', 'push', 'pull_request'].some((t) => t in on),
        `${file} runs only by hand`,
      ).toBe(true);
      if (runs.endsWith('.test.ts')) {
        expect(readFileSync(runs, 'utf-8')).toMatch(new RegExp(service.split('-')[0], 'i'));
      }
    });
  }
});
