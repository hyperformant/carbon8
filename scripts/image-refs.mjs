#!/usr/bin/env node
/**
 * Every image ref a deploy can run, one per line, for the nightly CVE scan
 * (.github/workflows/image-scan.yml): the ghcr mirrors and our own images from
 * src/lib/images.js, and every digest-pinned ref the template and the add-on
 * services spell out in their compose files and manifests. The scan reads the
 * mirrors, which are the bytes a server pulls. Usage: node scripts/image-refs.mjs
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import {
  carbonAutoscalerImageRef,
  DIAG_BUSYBOX_IMAGE,
  DIAG_NETPROBE_IMAGE,
  dbImageRef,
  k8sMirrorRef,
  MIRRORED_IMAGES,
  NODE_RUNTIME_IMAGE,
} from '../src/lib/images.js';

/** `name:tag@sha256:<64 hex>`, as tests/unit/deploy/image-digest-census.test.ts requires. */
const PINNED = /[a-z0-9][a-z0-9._/-]*:[\w.+-]+@sha256:[a-f0-9]{64}/g;

export function imageRefs() {
  const refs = new Set([
    ...MIRRORED_IMAGES.map(k8sMirrorRef),
    dbImageRef(),
    NODE_RUNTIME_IMAGE,
    carbonAutoscalerImageRef(),
    DIAG_BUSYBOX_IMAGE,
    DIAG_NETPROBE_IMAGE,
  ]);
  const files = execFileSync('git', ['ls-files', '--', 'carbon', 'services'], { encoding: 'utf8' })
    .split('\n')
    .filter((f) => /\.ya?ml$|(^|\/)Dockerfile[^/]*$/.test(f) && !f.includes('node_modules'));
  for (const f of files) for (const [ref] of readFileSync(f, 'utf8').matchAll(PINNED)) refs.add(ref);
  return [...refs].sort();
}

if (import.meta.url === `file://${process.argv[1]}`) process.stdout.write(`${imageRefs().join('\n')}\n`);
