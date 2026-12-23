/**
 * The failure-issue workflow is how a red scheduled or main run reaches a
 * person. It only watches workflows it names, so a new scheduled workflow left
 * off the list would fail silently, the way the version channel did.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { load as loadYaml } from 'js-yaml';
import { describe, expect, it } from 'vitest';

const DIR = '.github/workflows';
const SELF = 'ci-failure-issue.yml';

type Workflow = {
  name: string;
  on: Record<string, { branches?: string[]; workflows?: string[] } | null>;
  permissions: Record<string, string>;
  jobs: Record<string, { if?: string; permissions?: Record<string, string> }>;
};

const read = (file: string) => loadYaml(readFileSync(`${DIR}/${file}`, 'utf-8')) as Workflow;
const files = readdirSync(DIR).filter((f) => f.endsWith('.yml') && f !== SELF);
const self = read(SELF);
const watched = self.on.workflow_run?.workflows ?? [];

describe('ci-failure-issue workflow', () => {
  it('watches every workflow that runs on a schedule or on a push to main', () => {
    const unattended = files
      .map(read)
      .filter((w) => 'schedule' in w.on || w.on.push?.branches?.includes('main'))
      .map((w) => w.name);
    expect(unattended.length).toBeGreaterThan(0);
    for (const name of unattended) expect(watched, name).toContain(name);
  });

  it('names only workflows that exist', () => {
    const names = files.map((f) => read(f).name);
    for (const name of watched) expect(names, name).toContain(name);
  });

  it('acts on main only, never on a pull request or a fork', () => {
    const cond = self.jobs.report.if ?? '';
    expect(cond).toContain("github.event.workflow_run.head_branch == 'main'");
    expect(cond).toContain("github.event.workflow_run.event != 'pull_request'");
    expect(cond).toContain('head_repository.full_name == github.repository');
  });

  it('holds the least it needs, and passes run fields through env only', () => {
    expect(self.permissions).toEqual({});
    expect(self.jobs.report.permissions).toEqual({
      actions: 'read',
      contents: 'read',
      issues: 'write',
    });
    const text = readFileSync(`${DIR}/${SELF}`, 'utf-8');
    const runBlock = text.slice(text.indexOf('run: |'));
    expect(runBlock).not.toContain('${{');
  });
});
