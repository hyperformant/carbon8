import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { renderTraefikCrds } from '../../../src/lib/deploy/k8s/k3s.js';
import {
  shippedManifestSources,
  TRAEFIK_CRDS_MANIFEST,
} from '../../../src/lib/deploy/shipped-manifests.js';
import { bundledImageSet, traefikImageRef, traefikVersion } from '../../../src/lib/images.js';

/**
 * Traefik CRD / runtime lockstep guard.
 *
 * The CRDs installed by `kubectl apply -k k8s/infra/traefik-crds`
 * (src/lib/deploy/k8s/k3s.js) define the schema the API server validates
 * IngressRoute/Middleware/etc against. Fields newer than the CRD tag are
 * PRUNED silently rather than rejected, so a CRD tag behind the running
 * Traefik is a silent-data-loss trap, not a loud failure.
 *
 * This drifted once already: CRDs sat at v3.3.6 while Traefik ran v3.6.11
 * (same 10 CRD kinds, but v3.3.6's schemas are ~700 lines shorter). Nothing
 * broke visibly, which is exactly why it went unnoticed through several
 * Traefik image bumps. The CLI now ships the CRDs of its bundled Traefik tag,
 * so a deploy downloads nothing; a patch the channel moves Traefik to runs on
 * the same minor's CRDs.
 */

const repo = (rel: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${rel}`, import.meta.url)), 'utf8');

const CRD_KUSTOMIZATION = 'carbon/k8s/infra/traefik-crds/kustomization.yaml';
const K8S_DEPLOYMENT = 'carbon/k8s/base/traefik/deployment.yaml';
const COMPOSE = 'carbon/docker-compose.yml';
const COMPOSE_PROD = 'carbon/docker-compose.prod.yml';

/** Tag from an `image: traefik:vX.Y.Z` line. */
function imageTag(rel: string): string {
  const m = repo(rel).match(/image:\s*traefik:(v[\d.]+)/);
  if (!m) throw new Error(`no traefik image pin found in ${rel}`);
  return m[1];
}

describe('Traefik CRD version matches the running Traefik version', () => {
  it('servers run the version set, and local dev starts on the bundled tag', () => {
    expect(repo(K8S_DEPLOYMENT)).toContain('image: "{{TRAEFIK_IMAGE}}"');
    expect(repo(COMPOSE_PROD)).toContain('image: ${TRAEFIK_IMAGE:?');
    expect(traefikVersion()).toBe(imageTag(COMPOSE));
  });

  it('the shipped CRDs are the bundled Traefik tag’s', () => {
    // A bundled Traefik bump fails here until `pnpm manifests:refresh` runs.
    expect(repo(CRD_KUSTOMIZATION)).toContain(`- ${TRAEFIK_CRDS_MANIFEST}`);
    expect(repo(CRD_KUSTOMIZATION)).not.toMatch(/^\s*- https?:/m);
    const { version } = shippedManifestSources()[TRAEFIK_CRDS_MANIFEST];
    expect(bundledImageSet().images.traefik).toContain(`:${version}@sha256:`);
    expect(traefikImageRef()).toContain(`:${traefikVersion()}@sha256:`);
  });

  it('the tag is an exact version, not a moving ref', () => {
    const tag = traefikVersion();
    expect(tag).toMatch(/^v\d+\.\d+\.\d+$/);
    expect(['main', 'master', 'latest']).not.toContain(tag);
  });

  it('renderTraefikCrds puts the CRDs in a copy and leaves the project directory alone', () => {
    const project = mkdtempSync(join(tmpdir(), 'crds-'));
    try {
      const source = join(project, 'traefik-crds');
      mkdirSync(source);
      writeFileSync(join(source, 'kustomization.yaml'), repo(CRD_KUSTOMIZATION));
      const copy = renderTraefikCrds(source);
      try {
        expect(copy).not.toBe(source);
        const rendered = readFileSync(join(copy, 'kustomization.yaml'), 'utf8');
        expect(rendered).toBe(repo(CRD_KUSTOMIZATION));
        expect(readdirSync(copy)).toContain(TRAEFIK_CRDS_MANIFEST);
        expect(readdirSync(source)).toEqual(['kustomization.yaml']);
      } finally {
        rmSync(copy, { recursive: true, force: true });
      }
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});
