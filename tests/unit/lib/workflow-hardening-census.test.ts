/**
 * Every workflow, ours (.github/workflows) and the one every generated project
 * runs (carbon/.github/workflows), holds the CI rules of
 * docs/decisions/2026-12-23-bundled-services-supply-chain-and-ci.md: a
 * top-level `permissions`, no `pull_request_target`, a `workflow_run` job never
 * checks out the triggering run's code, every action pinned by full commit,
 * checkouts keep no git credentials, and a workflow a pull request starts names
 * no secret but the run's own token. The December 2026 preview-build campaign
 * broke each one of these somewhere; each ALLOWLIST entry says why it must.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { load as loadYaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';

type Step = { uses?: string; with?: Record<string, unknown> };
type Job = { uses?: string; steps?: Step[] };
type Workflow = { on: Record<string, unknown>; permissions?: unknown; jobs: Record<string, Job> };

const DIRS = ['.github/workflows', 'carbon/.github/workflows'];
const FILES = DIRS.flatMap((dir) =>
  readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .map((f) => `${dir}/${f}`),
);
const text = (file: string) => readFileSync(file, 'utf-8');
const read = (file: string) => loadYaml(text(file)) as Workflow;

/** `<file> <job> <checkout path>`: checkouts that must keep the token git pushes or fetches with. */
const KEEPS_CREDENTIALS: Record<string, string> = {
  '.github/workflows/release.yml release .':
    'semantic-release pushes the release commit and tag with the checkout token',
  '.github/workflows/version-channel.yml publish published':
    'pushes the lists to the channel branch, the one write the job exists for',
  'carbon/.github/workflows/carbon8-build.yml deploy-branch .':
    "fetches main and the deploy branch from the project's repo, which may be private; it pushes with its deploy key",
};

/** `<file> <job>`: workflow_run checkouts of the triggering run's ref. None today. */
const CHECKS_OUT_TRIGGERING_RUN: Record<string, string> = {};

const checkouts = (wf: Workflow) =>
  Object.entries(wf.jobs).flatMap(([job, j]) =>
    (j.steps ?? [])
      .filter((s) => s.uses?.startsWith('actions/checkout@'))
      .map((s) => ({ job, step: s, path: String(s.with?.path ?? '.') })),
  );

describe('workflow hardening census', () => {
  it('finds both directories', () => {
    expect(FILES.some((f) => f.startsWith('.github/'))).toBe(true);
    expect(FILES).toContain('carbon/.github/workflows/carbon8-build.yml');
  });

  for (const file of FILES) {
    describe(file, () => {
      const wf = read(file);

      it('sets top-level permissions', () => {
        expect(wf.permissions, 'add `permissions: {}` or the least it needs').toBeDefined();
      });

      it('has no pull_request_target trigger', () => {
        expect(Object.keys(wf.on)).not.toContain('pull_request_target');
      });

      it('pins every action by full commit', () => {
        const refs = Object.values(wf.jobs).flatMap((j) => [
          ...(j.uses ? [j.uses] : []),
          ...(j.steps ?? []).flatMap((s) => (s.uses ? [s.uses] : [])),
        ]);
        for (const ref of refs) {
          if (ref.startsWith('./')) continue;
          if (ref.startsWith('docker://')) expect(ref).toMatch(/@sha256:[a-f0-9]{64}$/);
          else expect(ref, `${ref}: pin it as owner/repo@<sha> # vX`).toMatch(/@[a-f0-9]{40}$/);
        }
      });

      it('checks out without persisting credentials', () => {
        for (const { job, step, path } of checkouts(wf)) {
          const key = `${file} ${job} ${path}`;
          if (key in KEEPS_CREDENTIALS) {
            expect(step.with?.['persist-credentials'], key).toBeUndefined();
            continue;
          }
          expect(step.with?.['persist-credentials'], `${key}: set persist-credentials: false`).toBe(
            false,
          );
        }
      });

      if ('workflow_run' in wf.on) {
        it("never checks out the triggering run's code", () => {
          for (const { job, step } of checkouts(wf)) {
            const target = `${step.with?.ref ?? ''} ${step.with?.repository ?? ''}`;
            if (`${file} ${job}` in CHECKS_OUT_TRIGGERING_RUN) continue;
            expect(target, `${file} ${job}`).not.toMatch(/workflow_run|head_sha|head_branch/);
          }
        });
      }

      if ('pull_request' in wf.on) {
        it('names no secret but the run token, since a pull request starts it', () => {
          const used = text(file)
            .split('\n')
            .filter((l) => !/^\s*#/.test(l))
            .flatMap((l) => [...l.matchAll(/\bsecrets\.(\w+)|secrets:\s*inherit/g)])
            .map((m) => m[1] ?? 'inherit');
          expect(used.filter((s) => s !== 'GITHUB_TOKEN')).toEqual([]);
        });
      }
    });
  }

  it('lists only checkouts that exist', () => {
    const all = new Set(
      FILES.flatMap((f) => checkouts(read(f)).map((c) => `${f} ${c.job} ${c.path}`)),
    );
    for (const key of Object.keys(KEEPS_CREDENTIALS)) expect(all, key).toContain(key);
  });
});
