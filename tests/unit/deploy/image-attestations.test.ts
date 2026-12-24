/**
 * Every image this repo BUILDS and publishes to ghcr carries a keyless-signed
 * build provenance and SBOM attestation, pushed beside the image, so a user can
 * run `gh attestation verify` on it (docs/security.md, "Verifying published
 * images"). A job publishes a tag when it runs build-push-action with
 * `push: true` or `imagetools create`; mirror-images.yml is exempt because it
 * copies third-party images we did not build. Callers of the reusable
 * native-multiarch workflow must grant the same permissions, or the merge job
 * cannot get them.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { load as loadYaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, readRepoFile } from '../../_shared/source-files.js';

type Step = { uses?: string; run?: string; with?: Record<string, unknown> };
type Job = { uses?: string; permissions?: Record<string, string>; steps?: Step[] };
const jobsOf = (file: string) =>
  (loadYaml(readRepoFile(`.github/workflows/${file}`)) as { jobs: Record<string, Job> }).jobs;

const MIRROR = 'mirror-images.yml';
const files = readdirSync(join(REPO_ROOT, '.github', 'workflows')).filter((f) =>
  f.endsWith('.yml'),
);

const publishesTag = (job: Job) =>
  (job.steps ?? []).some(
    (s) =>
      (/docker\/build-push-action@/.test(s.uses ?? '') && String(s.with?.push) === 'true') ||
      /imagetools create/.test(s.run ?? ''),
  );
const attestStep = (job: Job, action: string) =>
  (job.steps ?? []).find((s) => new RegExp(`^actions/${action}@[0-9a-f]{40}$`).test(s.uses ?? ''));

const publishing = files
  .filter((f) => f !== MIRROR)
  .flatMap((f) =>
    Object.entries(jobsOf(f))
      .filter(([, job]) => publishesTag(job))
      .map(([name, job]) => ({ id: `${f}#${name}`, job })),
  );
const callers = files.flatMap((f) =>
  Object.entries(jobsOf(f))
    .filter(([, job]) => job.uses === './.github/workflows/native-multiarch-image.yml')
    .map(([name, job]) => ({ id: `${f}#${name}`, job })),
);

describe('published image attestations', () => {
  it('finds the publishing jobs and the reusable-workflow callers', () => {
    expect(publishing.map((p) => p.id).sort()).toEqual([
      'native-multiarch-image.yml#merge',
      'publish-images.yml#publish',
      'publish-images.yml#publish-netprobe',
    ]);
    expect(callers.length).toBeGreaterThanOrEqual(3);
  });

  it.each(publishing)('$id attests provenance and an SBOM to the registry', ({ job }) => {
    for (const action of ['attest-build-provenance', 'attest-sbom']) {
      const step = attestStep(job, action);
      expect(step, action).toBeDefined();
      expect(String(step?.with?.['push-to-registry'])).toBe('true');
      expect(step?.with?.['subject-digest']).toBeTruthy();
    }
    expect(
      (job.steps ?? []).some(
        (s) =>
          /^anchore\/sbom-action@[0-9a-f]{40}$/.test(s.uses ?? '') &&
          s.with?.format === 'spdx-json',
      ),
    ).toBe(true);
  });

  it.each([...publishing, ...callers])('$id grants id-token and attestations write', ({ job }) => {
    expect(job.permissions).toMatchObject({
      'id-token': 'write',
      attestations: 'write',
      packages: 'write',
    });
  });

  it('keeps the top-level permissions read-only', () => {
    for (const f of files.filter((f) => /publish|multiarch|mirror/.test(f))) {
      const top = (loadYaml(readRepoFile(`.github/workflows/${f}`)) as { permissions?: unknown })
        .permissions;
      expect(top, f).toEqual({ contents: 'read' });
    }
  });
});
