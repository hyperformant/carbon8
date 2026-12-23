#!/usr/bin/env node
/**
 * Redo the hand edits a Dependabot image bump leaves red. `pnpm pins:update`
 * writes and prints them; `pnpm pins:check` prints them and exits 1.
 *   db image: ENV PG_VERSION, DB_IMAGE_INPUTS_SHA256 and DB_IMAGE_TAG's -r<N>.
 *   node runtime: the hash and NODE_RUNTIME_IMAGE (digest dropped on a new -r),
 *   copied into carbon/Dockerfile's ARG RUNTIME_IMAGE=.
 *   An image in compose and k8s: the tier that moved since the merge base
 *   with origin/main is the truth. -r<N> moves once per branch.
 * Reads and writes files and runs git, nothing else: safe on an untrusted tree.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const NOT_INPUTS = new Set(['README.md']);
const PINNED = /^[a-z0-9][a-z0-9._/:-]*@sha256:[a-f0-9]{64}$/;
const IMAGES_JS = 'src/lib/images.js';
const COMPOSE = /(^|\/)(docker-)?compose([.-][^/]*)?\.ya?ml$/i;
const K8S = /^(carbon\/k8s\/|services\/[^/]+\/k8s\/).*\.ya?ml$/;

/** The files an image is built from: all but README.md, sorted by name. */
export function inputNames(names) {
  return names.filter((n) => !NOT_INPUTS.has(n)).sort();
}

/** sha256 over `name \0 contents \0` per input, in inputNames order. */
export function fingerprint(entries) {
  const hash = createHash('sha256');
  for (const [name, contents] of entries) {
    hash.update(`${name}\0`);
    hash.update(contents);
    hash.update('\0');
  }
  return hash.digest('hex');
}

const fileNames = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => e.name);

/** The fingerprint of an image directory on disk (what the tests compare). */
export function fingerprintDir(dir) {
  return fingerprint(inputNames(fileNames(dir)).map((n) => [n, readFileSync(join(dir, n))]));
}

/**
 * The tag after an input change. A new prefix restarts at -r1; a stale hash
 * bumps -r<N> unless this branch already moved the tag off the baseline's.
 */
export function nextTag(current, prefix, stale, baselineTag) {
  const m = current.match(/^(.*)-r(\d+)$/);
  if (!m) throw new Error(`tag ${current} does not end in -r<N>`);
  if (m[1] !== prefix) return `${prefix}-r1`;
  if (!stale || (baselineTag != null && baselineTag !== current)) return current;
  return `${prefix}-r${Number(m[2]) + 1}`;
}

/** `image:` refs in a YAML file, quotes stripped. */
function imageRefs(text) {
  return [...text.matchAll(/^[ \t]*(?:-[ \t]*)?image:[ \t]*["']?([^\s"'#]+)/gm)].map((m) => m[1]);
}

const nameOf = (ref) => {
  const nameTag = ref.split('@')[0];
  const colon = nameTag.lastIndexOf(':');
  return colon > nameTag.lastIndexOf('/') ? nameTag.slice(0, colon) : null;
};

/**
 * Plan every edit. `io`: read(rel) and baseline(rel) (null when absent) give
 * text, ls(dir) the file names in a directory, files() every tracked path.
 * Returns { edits: Map<rel, text>, notes: string[], unresolved: string[] }.
 */
export function planPins(io) {
  const pending = new Map();
  const notes = [];
  const unresolved = [];
  const text = (rel) => (pending.has(rel) ? pending.get(rel) : io.read(rel));
  const put = (rel, next, why) => {
    if (next === text(rel)) return;
    pending.set(rel, next);
    notes.push(`${rel}: ${why}`);
  };
  const constOf = (src, name) =>
    src?.match(new RegExp(`^export const ${name} =\\s*'([^']+)';`, 'm'))?.[1] ?? null;
  const setConst = (name, value, why) =>
    put(
      IMAGES_JS,
      text(IMAGES_JS).replace(
        new RegExp(`^(export const ${name} =\\s*')[^']+(';)`, 'm'),
        `$1${value}$2`,
      ),
      why,
    );
  // shortcut: hashes text as utf8, so a binary input would disagree with fingerprintDir; the fingerprint tests would catch it.
  const dirHash = (dir) => fingerprint(inputNames(io.ls(dir)).map((n) => [n, text(`${dir}/${n}`)]));
  const baseImages = io.baseline(IMAGES_JS);

  // 1. The db image.
  const dbDockerfile = 'docker/postgres-walg/Dockerfile';
  const pg = text(dbDockerfile).match(/^FROM postgres:(\d+\.\d+)-alpine/m)?.[1];
  const walg = text(dbDockerfile).match(/^FROM ghcr\.io\/hyperformant\/wal-g:([\d.]+)@/m)?.[1];
  if (!pg || !walg) throw new Error(`${dbDockerfile}: no postgres or wal-g FROM`);
  put(
    dbDockerfile,
    text(dbDockerfile).replace(/^(\s+PG_VERSION=)\S+/m, `$1${pg}`),
    `ENV PG_VERSION=${pg}`,
  );
  const dbHash = dirHash('docker/postgres-walg');
  const dbTag = constOf(text(IMAGES_JS), 'DB_IMAGE_TAG');
  const dbNext = nextTag(
    dbTag,
    `${pg}-walg${walg}`,
    constOf(text(IMAGES_JS), 'DB_IMAGE_INPUTS_SHA256') !== dbHash,
    constOf(baseImages, 'DB_IMAGE_TAG'),
  );
  setConst('DB_IMAGE_TAG', dbNext, `DB_IMAGE_TAG ${dbTag} -> ${dbNext}`);
  setConst('DB_IMAGE_INPUTS_SHA256', dbHash, `DB_IMAGE_INPUTS_SHA256 = ${dbHash}`);

  // 2. The node runtime base.
  const node = text('docker/node-runtime/Dockerfile').match(
    /^ARG NODE_IMAGE=node:(\d+)-alpine([\d.]+)@/m,
  );
  if (!node) throw new Error('docker/node-runtime/Dockerfile: no ARG NODE_IMAGE=node:<n>-alpine');
  const nrHash = dirHash('docker/node-runtime');
  const nrRef = constOf(text(IMAGES_JS), 'NODE_RUNTIME_IMAGE');
  const tagOf = (ref) => ref?.split('@')[0].split(':').pop() ?? null;
  const nrNext = nextTag(
    tagOf(nrRef),
    `${node[1]}-alpine${node[2]}`,
    constOf(text(IMAGES_JS), 'NODE_RUNTIME_INPUTS_SHA256') !== nrHash,
    tagOf(constOf(baseImages, 'NODE_RUNTIME_IMAGE')),
  );
  const nrNextRef =
    nrNext === tagOf(nrRef) ? nrRef : `${nrRef.split('@')[0].replace(/:[^:]*$/, '')}:${nrNext}`;
  setConst('NODE_RUNTIME_IMAGE', nrNextRef, `NODE_RUNTIME_IMAGE -> ${nrNextRef}`);
  setConst('NODE_RUNTIME_INPUTS_SHA256', nrHash, `NODE_RUNTIME_INPUTS_SHA256 = ${nrHash}`);
  put(
    'carbon/Dockerfile',
    text('carbon/Dockerfile').replace(/^(ARG RUNTIME_IMAGE=)\S+/m, `$1${nrNextRef}`),
    `ARG RUNTIME_IMAGE=${nrNextRef}`,
  );

  // 3. Compose and k8s run the same ref of a shared image.
  // shortcut: `image:` lines only (no kustomize newTag or Helm values); add them if one is ever shared.
  const files = io.files();
  const tiers = {
    compose: files.filter((f) => COMPOSE.test(f)),
    k8s: files.filter((f) => K8S.test(f)),
  };
  const refsBy = (tierFiles, read) => {
    const m = new Map();
    for (const f of tierFiles) {
      const src = read(f);
      for (const ref of src == null ? [] : imageRefs(src)) {
        const name = PINNED.test(ref) && nameOf(ref);
        if (name) m.set(name, (m.get(name) ?? new Set()).add(ref));
      }
    }
    return m;
  };
  const now = { compose: refsBy(tiers.compose, text), k8s: refsBy(tiers.k8s, text) };
  const then = {
    compose: refsBy(tiers.compose, io.baseline),
    k8s: refsBy(tiers.k8s, io.baseline),
  };
  const key = (set) => [...(set ?? [])].sort().join(' ');
  for (const [name, composeRefs] of now.compose) {
    const k8sRefs = now.k8s.get(name);
    if (!k8sRefs || key(composeRefs) === key(k8sRefs)) continue;
    const moved = ['compose', 'k8s'].filter((t) => key(now[t].get(name)) !== key(then[t].get(name)));
    if (moved.length !== 1 || now[moved[0]].get(name).size !== 1) {
      unresolved.push(`${name}: compose ${key(composeRefs)} vs k8s ${key(k8sRefs)}; which moved?`);
      continue;
    }
    const truth = [...now[moved[0]].get(name)][0];
    const follower = moved[0] === 'compose' ? 'k8s' : 'compose';
    for (const f of tiers[follower]) {
      let next = text(f);
      for (const old of now[follower].get(name)) next = next.replaceAll(old, truth);
      put(f, next, `${name} -> ${truth.split('@')[0]} (follows ${moved[0]})`);
    }
  }

  return { edits: pending, notes, unresolved };
}

function main(root) {
  const git = (...args) => {
    try {
      return execFileSync('git', args, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      return null;
    }
  };
  const check = process.argv.includes('--check');
  const base = git('merge-base', 'HEAD', 'origin/main')?.trim() || null;
  if (!base) console.warn('pins: no merge base with origin/main, so no -r<N> or tier baseline');
  const tracked = (git('ls-files', '--cached', '--others', '--exclude-standard') ?? '')
    .split('\n')
    .filter(Boolean);
  const { edits, notes, unresolved } = planPins({
    read: (rel) => readFileSync(join(root, rel), 'utf8'),
    baseline: (rel) => (base ? git('show', `${base}:${rel}`) : null),
    ls: (dir) => fileNames(join(root, dir)),
    files: () => tracked,
  });
  for (const n of notes) console.log(`${check ? 'stale' : 'updated'} ${n}`);
  for (const u of unresolved) console.error(`unresolved ${u}`);
  if (!check) for (const [rel, next] of edits) writeFileSync(join(root, rel), next);
  if (notes.length === 0 && unresolved.length === 0) console.log('pins: all current');
  if (unresolved.length > 0 || (check && notes.length > 0)) process.exit(1);
}

// The tree to fix is the working directory, so a trusted copy of this script
// can run against another checkout.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.cwd());
