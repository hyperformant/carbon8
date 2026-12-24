import { existsSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, readRepoFile } from '../../_shared/source-files.js';

/**
 * docs/threat-model.md is an index: it is only worth reviewing while every
 * test and record it names still exists. A renamed test fails here, so the
 * row is updated in the same change.
 */
const doc = readRepoFile('docs/threat-model.md');
const HEADER = '| Vector | Resolution | Reintroduced if | Proof | Remediated | Record |';

const rows: string[][] = [];
let inRegister = false;
for (const line of doc.split('\n')) {
  if (line === HEADER) inRegister = true;
  else if (!line.startsWith('|')) inRegister = false;
  else if (inRegister && !line.startsWith('|---')) {
    rows.push(
      line
        .slice(1, -1)
        .split(' | ')
        .map((cell) => cell.trim()),
    );
  }
}

/** Relative link targets in `text`, as repo paths without their #anchor. */
const linkedPaths = (text: string) =>
  [...text.matchAll(/\]\((\.[^)#]+)[^)]*\)/g)].map((m) => normalize(join('docs', m[1])));

describe('the threat register', () => {
  it('has rows, and every table uses the same columns', () => {
    expect(rows.length).toBeGreaterThan(80);
    expect(rows.filter((r) => r.length !== 6)).toEqual([]);
  });

  it('links only to files that exist', () => {
    const missing = linkedPaths(doc).filter((p) => !existsSync(join(REPO_ROOT, p)));
    expect(missing).toEqual([]);
  });

  it.each(rows)('%s', (vector, resolution, reintroducedIf, proof, remediated, record) => {
    for (const cell of [vector, resolution, reintroducedIf, record]) expect(cell).not.toBe('');
    expect(remediated).toMatch(/^20\d\d-\d\d-\d\d$/);
    if (proof !== 'none') {
      const tests = linkedPaths(proof);
      expect(tests.length).toBeGreaterThan(0);
      for (const path of tests) expect(path).toMatch(/^(carbon\/)?tests\/.+\.test\.tsx?$/);
    }
  });
});
