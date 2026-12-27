#!/usr/bin/env node
/**
 * Fetch the two upstream manifests the CLI ships for a k8s deploy, and record
 * where they came from: `pnpm manifests:refresh`.
 *
 *   cert-manager.yaml   the release CERT_MANAGER_VERSION names
 *   traefik-crds.yaml   the CRDs of the bundled Traefik tag
 *
 * Run it when either version moves. tests/unit/deploy/shipped-manifests.test.ts
 * fails until the files match what sources.json records and the versions the
 * CLI names. Read the diff before committing: the cluster applies these as
 * its administrator.
 */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CERT_MANAGER_URL,
  CERT_MANAGER_VERSION,
} from '../src/lib/deploy/renderers/render-cert-manager.mjs';
import {
  CERT_MANAGER_MANIFEST,
  MANIFESTS_DIR,
  TRAEFIK_CRDS_MANIFEST,
} from '../src/lib/deploy/shipped-manifests.js';
import { bundledImageSet } from '../src/lib/images.js';

/** The CRDs Traefik publishes for a tag. */
export const traefikCrdsUrl = (tag) =>
  `https://raw.githubusercontent.com/traefik/traefik/${tag}/docs/content/reference/dynamic-configuration/kubernetes-crd-definition-v1.yml`;

export const TRAEFIK_LICENCE = 'traefik-LICENSE.md';
const traefikLicenceUrl = (tag) =>
  `https://raw.githubusercontent.com/traefik/traefik/${tag}/LICENSE.md`;

/** `v3.8.3` of a bundled `…/traefik:v3.8.3@sha256:…` reference. */
export const tagOf = (ref) => ref.slice(ref.indexOf(':') + 1, ref.indexOf('@'));

/** What the CLI ships today: each file's version, source and license. */
export function wanted(traefikTag = tagOf(bundledImageSet().images.traefik)) {
  return {
    [CERT_MANAGER_MANIFEST]: {
      version: CERT_MANAGER_VERSION,
      url: CERT_MANAGER_URL,
      license: 'Apache-2.0, The cert-manager Authors',
    },
    [TRAEFIK_CRDS_MANIFEST]: {
      version: traefikTag,
      url: traefikCrdsUrl(traefikTag),
      license: 'MIT, Traefik Labs',
    },
  };
}

async function main() {
  const sources = {};
  for (const [name, { version, url, license }] of Object.entries(wanted())) {
    const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    const body = Buffer.from(await res.arrayBuffer());
    writeFileSync(join(MANIFESTS_DIR, name), body);
    const sha256 = createHash('sha256').update(body).digest('hex');
    sources[name] = { version, url, sha256, license };
    console.log(`${name}: ${version}, ${body.length} bytes, sha256 ${sha256}`);
  }
  writeFileSync(join(MANIFESTS_DIR, 'sources.json'), `${JSON.stringify(sources, null, 2)}\n`);
  // The CRDs carry no licence header (cert-manager's manifest does), so
  // Traefik's MIT notice ships beside them.
  const licence = await fetch(traefikLicenceUrl(sources[TRAEFIK_CRDS_MANIFEST].version), {
    signal: AbortSignal.timeout(60_000),
  });
  if (!licence.ok) throw new Error(`Traefik's licence answered ${licence.status}`);
  writeFileSync(join(MANIFESTS_DIR, TRAEFIK_LICENCE), await licence.text());
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
