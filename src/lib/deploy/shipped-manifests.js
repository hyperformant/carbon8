/**
 * The two upstream manifests a k8s deploy applies, shipped with the CLI:
 * cert-manager's install manifest and Traefik's CRDs. A deploy used to
 * download both from GitHub while it ran, so a GitHub 503 failed it.
 *
 * `manifests/sources.json` records where each file came from and its sha256;
 * `pnpm manifests:refresh` writes all three.
 * Why: docs/decisions/2026-12-27-a-k8s-deploy-ships-the-manifests-it-applies.md
 */
import { copyFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MANIFESTS_DIR = join(dirname(fileURLToPath(import.meta.url)), 'manifests');

export const CERT_MANAGER_MANIFEST = 'cert-manager.yaml';
export const TRAEFIK_CRDS_MANIFEST = 'traefik-crds.yaml';

/** Where each shipped file came from: `{ [name]: { version, url, sha256, license } }`. */
export function shippedManifestSources() {
  return JSON.parse(readFileSync(join(MANIFESTS_DIR, 'sources.json'), 'utf-8'));
}

/**
 * Copy a shipped manifest into `dir`, beside the kustomization that lists it:
 * kustomize reads only files under its own directory.
 *
 * @param {string} name - CERT_MANAGER_MANIFEST or TRAEFIK_CRDS_MANIFEST
 * @param {string} dir
 * @returns {string} the copy's path
 */
export function copyShippedManifest(name, dir) {
  const to = join(dir, name);
  copyFileSync(join(MANIFESTS_DIR, name), to);
  return to;
}
