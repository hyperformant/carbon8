/**
 * A k8s deploy applies two upstream manifests, and the CLI ships both: a
 * deploy downloads nothing from GitHub while it runs.
 *
 * It used to: `kubectl kustomize` fetched Traefik's CRDs and cert-manager's
 * manifest by URL on every deploy, warm ones included, so a GitHub 503 failed
 * the deploy (CI run 52173992578, twice in five minutes).
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadAll } from 'js-yaml';
import { afterEach, describe, expect, it } from 'vitest';
import { TRAEFIK_LICENCE, wanted } from '../../../scripts/refresh-manifests.mjs';
import { renderTraefikCrds } from '../../../src/lib/deploy/k8s/k3s.js';
import {
  CERT_MANAGER_VERSION,
  renderCertManagerKustomization,
  writeCertManagerKustomization,
} from '../../../src/lib/deploy/renderers/render-cert-manager.mjs';
import {
  CERT_MANAGER_MANIFEST,
  MANIFESTS_DIR,
  shippedManifestSources,
  TRAEFIK_CRDS_MANIFEST,
} from '../../../src/lib/deploy/shipped-manifests.js';
import { bundledImageSet } from '../../../src/lib/images.js';
import { REPO_ROOT, readRepoFile, sourceFiles } from '../../_shared/source-files.js';
import { createTempDir } from '../../_shared/temp-dir.js';

// biome-ignore lint/suspicious/noExplicitAny: parsed YAML
type Doc = any;

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const shipped = (name: string) => readFileSync(join(MANIFESTS_DIR, name));
const docsOf = (text: string) => (loadAll(text) as Doc[]).filter(Boolean);
const build = (dir: string) => {
  const res = spawnSync('kubectl', ['kustomize', dir], {
    encoding: 'utf-8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.status !== 0) throw new Error(`kustomize build failed:\n${res.stderr}`);
  return docsOf(res.stdout);
};

describe('the shipped manifests are the ones their record names', () => {
  it('ships exactly the two manifests, their record and Traefik’s licence', () => {
    expect(readdirSync(MANIFESTS_DIR).sort()).toEqual(
      [CERT_MANAGER_MANIFEST, 'sources.json', TRAEFIK_CRDS_MANIFEST, TRAEFIK_LICENCE].sort(),
    );
    // cert-manager's manifest carries its own notice; the CRDs carry none.
    expect(shipped(CERT_MANAGER_MANIFEST).toString()).toContain(
      'Licensed under the Apache License',
    );
    expect(shipped(TRAEFIK_LICENCE).toString()).toMatch(/The MIT License[\s\S]*Traefik Labs/);
  });

  // Run `pnpm manifests:refresh` when this fails after a version bump.
  it('each is the version the CLI names, from that version’s upstream location', () => {
    const sources = shippedManifestSources();
    const strip = ({ sha256: _sha256, ...rest }: Record<string, string>) => rest;
    expect(
      Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, strip(v as never)])),
    ).toEqual(wanted());
    const traefik = bundledImageSet().images.traefik;
    expect(traefik).toContain(`:${sources[TRAEFIK_CRDS_MANIFEST].version}@sha256:`);
    expect(sources[CERT_MANAGER_MANIFEST].version).toBe(CERT_MANAGER_VERSION);
  });

  it.each([CERT_MANAGER_MANIFEST, TRAEFIK_CRDS_MANIFEST])(
    '%s has the bytes its record was made from (no hand edit)',
    (name) => {
      const sha256 = createHash('sha256').update(shipped(name)).digest('hex');
      expect(sha256).toBe(shippedManifestSources()[name].sha256);
    },
  );

  it('the Traefik file holds Traefik’s CRDs and nothing else', () => {
    const docs = docsOf(shipped(TRAEFIK_CRDS_MANIFEST).toString());
    expect(docs.length).toBeGreaterThanOrEqual(10);
    for (const doc of docs) {
      expect(doc.kind).toBe('CustomResourceDefinition');
      expect(doc.spec.group).toBe('traefik.io');
    }
    expect(docs.map((d) => d.spec.names.kind)).toEqual(
      expect.arrayContaining(['IngressRoute', 'Middleware', 'TLSOption', 'ServersTransport']),
    );
  });

  it('the cert-manager file is that release, in its own namespace', () => {
    const text = shipped(CERT_MANAGER_MANIFEST).toString();
    const versions = new Set(
      [...text.matchAll(/app\.kubernetes\.io\/version: "([^"]+)"/g)].map((m) => m[1]),
    );
    expect([...versions]).toEqual([CERT_MANAGER_VERSION]);
    const namespaced = docsOf(text).filter((d) => d.metadata?.namespace);
    expect(new Set(namespaced.map((d) => d.metadata.namespace))).toEqual(
      new Set(['cert-manager', 'kube-system']),
    );
  });
});

describe('a deploy builds both from local files', () => {
  it('cert-manager: the kustomization lists the shipped file, written beside it', () => {
    expect(JSON.parse(renderCertManagerKustomization()).resources).toEqual([CERT_MANAGER_MANIFEST]);
    const dir = createTempDir('vc-shipped-cm-');
    dirs.push(dir);
    writeCertManagerKustomization(dir);
    expect(readdirSync(dir).sort()).toEqual([CERT_MANAGER_MANIFEST, 'kustomization.yaml']);
    expect(readFileSync(join(dir, CERT_MANAGER_MANIFEST))).toEqual(shipped(CERT_MANAGER_MANIFEST));
  });

  it('cert-manager: the shipped release renders with our settings patched in', () => {
    const dir = createTempDir('vc-shipped-cm-');
    dirs.push(dir);
    writeCertManagerKustomization(dir);
    const docs = build(dir);
    const controller = docs.find(
      (d) => d.kind === 'Deployment' && d.metadata.name === 'cert-manager',
    );
    const args: string[] = controller.spec.template.spec.containers[0].args;
    expect(args.at(-1)).toBe('--certificate-request-minimum-backoff-duration=5m');
    expect(args).toContain(
      `--acme-http01-solver-image=quay.io/jetstack/cert-manager-acmesolver:${CERT_MANAGER_VERSION}`,
    );
    const deployments = docs.filter((d) => d.kind === 'Deployment');
    expect(deployments).toHaveLength(3);
    for (const d of deployments) {
      expect(d.spec.template.spec.nodeSelector).toMatchObject({
        'node-role.kubernetes.io/control-plane': 'true',
      });
    }
    expect(docs.filter((d) => d.kind === 'CustomResourceDefinition').length).toBeGreaterThan(4);
  });

  it('a caller’s own manifest is not overwritten by the shipped one', () => {
    const dir = createTempDir('vc-shipped-cm-');
    dirs.push(dir);
    writeFileSync(join(dir, 'mine.yaml'), 'kind: ConfigMap\n');
    writeCertManagerKustomization(dir, { resource: 'mine.yaml' });
    expect(readdirSync(dir).sort()).toEqual(['kustomization.yaml', 'mine.yaml']);
  });

  it('Traefik CRDs: the project’s directory renders to the shipped CRDs, and stays as it was', () => {
    const project = createTempDir('vc-shipped-crds-');
    dirs.push(project);
    const source = join(project, 'traefik-crds');
    mkdirSync(source);
    const template = readRepoFile('carbon/k8s/infra/traefik-crds/kustomization.yaml');
    writeFileSync(join(source, 'kustomization.yaml'), template);
    const copy = renderTraefikCrds(source);
    dirs.push(copy);
    expect(copy).not.toBe(source);
    expect(readdirSync(source)).toEqual(['kustomization.yaml']);
    expect(readdirSync(copy).sort()).toEqual(['kustomization.yaml', TRAEFIK_CRDS_MANIFEST]);
    const built = build(copy);
    expect(built).toEqual(docsOf(shipped(TRAEFIK_CRDS_MANIFEST).toString()));
  });
});

describe('census: no kustomization a deploy applies names a remote resource', () => {
  const ROOTS = ['carbon/k8s', 'services'];
  const files = ROOTS.flatMap((root) =>
    sourceFiles(join(REPO_ROOT, root), { exts: ['.yaml', '.yml'], relativeTo: REPO_ROOT }),
  ).filter((f) => /(^|\/)kustomization\.ya?ml$/.test(f));

  it('walked the kustomizations (a moved directory must not empty the census)', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        'carbon/k8s/infra/traefik-crds/kustomization.yaml',
        'carbon/k8s/base/kustomization.yaml',
      ]),
    );
  });

  it('every resource, component, base and patch is a local path', () => {
    const remote: string[] = [];
    for (const file of files) {
      const doc = docsOf(readRepoFile(file))[0] ?? {};
      const listed = [
        ...(doc.resources ?? []),
        ...(doc.components ?? []),
        ...(doc.bases ?? []),
        ...(doc.crds ?? []),
        ...(doc.patches ?? []).map((p: Doc) => p.path).filter(Boolean),
      ];
      for (const entry of listed) {
        if (/^[a-z][a-z0-9+.-]*:\/\/|^github\.com\/|\?ref=/i.test(String(entry))) {
          remote.push(`${file}: ${entry}`);
        }
      }
    }
    expect(remote).toEqual([]);
  });

  it('the CLI’s own cert-manager kustomization names no URL', () => {
    expect(renderCertManagerKustomization()).not.toMatch(/https?:\/\//);
  });
});

/**
 * Every place the deploy tree names a GitHub download, with why it may. A new
 * one fails here until it is listed, so a download a deploy depends on cannot
 * arrive unnoticed. `count` is lines, comment lines left out.
 */
const GITHUB_DOWNLOADS: Record<string, { count: number; why: string }> = {
  'src/lib/deploy/manifests/sources.json': {
    count: 2,
    why: 'the record of where the shipped files came from',
  },
  'src/lib/deploy/renderers/render-cert-manager.mjs': {
    count: 1,
    why: 'read by pnpm manifests:refresh only',
  },
  'src/lib/deploy/k8s/flux-bootstrap.js': {
    count: 1,
    why: 'once, when Flux is installed or upgraded (GitOps only)',
  },
  'carbon/cloud-init/_self-update.sh': {
    count: 1,
    why: 'the signed list a server updates from; a failed read changes nothing',
  },
  'carbon/cloud-init/k3s/master-init.sh': { count: 2, why: 'once, at the first boot of a cluster' },
  'carbon/cloud-init/k3s/do-master-init.sh': {
    count: 3,
    why: 'once, at the first boot of a cluster',
  },
  'carbon/cloud-init/k3s/linode-master-init.sh': {
    count: 1,
    why: 'once, at the first boot of a cluster',
  },
  'carbon/cloud-init/k3s/vultr-master-init.sh': {
    count: 4,
    why: 'once, at the first boot of a cluster',
  },
};

describe('census: GitHub downloads in the deploy tree', () => {
  const GITHUB =
    /https:\/\/(raw\.githubusercontent\.com|github\.com\/[^\s'"`]+\/releases\/download)/;
  const COMMENT = /^\s*(#|\/\/|\/?\*)/;
  const found: Record<string, number> = {};
  for (const file of sourceFiles(
    ['src/lib/deploy', 'carbon/cloud-init'].map((root) => join(REPO_ROOT, root)),
    { relativeTo: REPO_ROOT },
  )) {
    const count = readRepoFile(file)
      .split('\n')
      .filter((line) => GITHUB.test(line) && !COMMENT.test(line)).length;
    if (count > 0) found[file] = count;
  }

  it('each is listed with its reason, and none runs on every deploy', () => {
    expect(found).toEqual(
      Object.fromEntries(
        Object.entries(GITHUB_DOWNLOADS).map(([file, { count }]) => [file, count]),
      ),
    );
    for (const { why } of Object.values(GITHUB_DOWNLOADS)) expect(why).not.toBe('');
  });
});
