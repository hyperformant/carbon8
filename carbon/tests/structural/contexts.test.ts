import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/** The contexts of these are read in their own file only. */
const OWN = ['components/ui/carousel.tsx', 'components/ui/chart.tsx', 'components/ui/toggle-group.tsx'];

/** Why: see that file. */
it('a context is made in lib/contexts.ts, unless only its own file reads it', () => {
  const client = join(__dirname, '..', '..', 'src', 'client');
  const makers = readdirSync(client, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => /\.tsx?$/.test(file))
    .filter((file) => /\bcreateContext\s*[<(]/.test(readFileSync(join(client, file), 'utf8')));
  expect(makers).toContain('lib/contexts.ts');
  expect(makers.filter((file) => file !== 'lib/contexts.ts' && !OWN.includes(file))).toEqual([]);
});
