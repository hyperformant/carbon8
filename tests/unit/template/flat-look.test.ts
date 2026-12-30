/**
 * The template looks flat: its client has no blur, glow, shadow or gradient text. What
 * stands out on a page is an outline or a panel in one strong color.
 * Why: docs/decisions/2026-12-29-the-template-looks-flat.md
 *
 * Kept in this repo, not in the template: an owner may give their own app a shadow.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, readRepoFile, sourceFiles } from '../../_shared/source-files.js';

const CLIENT = 'carbon/src/client';

/**
 * shadcn's own stylesheet, kept as it comes. Its gradient text is the `shimmer` class, which
 * does nothing until something uses it, and that is a fault below.
 */
const VENDORED = 'shadcn-tailwind.css';

/**
 * Classes, CSS and style props. `none` is allowed: it takes a library's own effect away. A
 * lone `('blur'` is the event of leaving a field.
 */
const NOT_FLAT = {
  blur: /(?<![\w.])(?:backdrop-)?blur(?:-(?!none)|\(|\s)|(?<![\w.]|\(['"])blur['"`]/,
  glow: /glow/i,
  shadow:
    /(?<![\w-])(?:drop-|inset-|text-)?shadow(?:-(?!none)|[\s'"`])|(?:box|text)-?shadow['"]?:(?!\s*['"]?none)|drop-shadow\(/i,
  'gradient text':
    /bg-clip-text|text-transparent|background-?clip['"]?:\s*['"]?text|text-?fill-?color['"]?:\s*['"]?transparent|shimmer/i,
};

/** What a source holds that is not flat. A comment may name an effect; a URL is no comment. */
function notFlat(source: string): string[] {
  const code = source.replace(/(?<![\w'"`])\/\*[\s\S]*?\*\/|(?<![\w:'"`])\/\/.*$/gm, '');
  return Object.entries(NOT_FLAT)
    .filter(([, effect]) => effect.test(code))
    .map(([name]) => name);
}

describe('the template looks flat', () => {
  it('has no blur, glow, shadow or gradient text in its client', () => {
    const files = sourceFiles(join(REPO_ROOT, CLIENT), {
      exts: ['.ts', '.tsx', '.css', '.html'],
      skip: [VENDORED],
      relativeTo: REPO_ROOT,
    });
    expect(files).toContain(`${CLIENT}/index.css`);
    expect(files.length).toBeGreaterThan(150);

    const found = files.flatMap((file) =>
      notFlat(readRepoFile(file)).map((effect) => `${file}: ${effect}`),
    );
    expect(found).toEqual([]);
  });

  it.each([
    ['blur', '<div className="blur-sm" />'],
    ['blur', '<div className="border bg-card/80 backdrop-blur" />'],
    ['blur', "cn('md:backdrop-blur-[2px]', className)"],
    ['blur', '.bar { backdrop-filter: blur(12px); }'],
    ['blur', "style={{ filter: 'blur(4px)' }}"],
    ['blur', '<div className="blur" />'],
    ['glow', "variant: { glow: 'border' }"],
    ['glow', "import { GlowTracker } from './effects/GlowTracker';"],
    ['shadow', '<div className="rounded-xl shadow" />'],
    ['shadow', '<div className="shadow-lg" />'],
    ['shadow', "cn('dark:hover:shadow-primary/20', className)"],
    ['shadow', '<a href="https://example.com" className="drop-shadow-sm" />'],
    ['shadow', '.card { box-shadow: 0 1px 2px #000; }'],
    ['shadow', "style={{ boxShadow: '0 0 40px teal' }}"],
    ['shadow', '.mark { filter: drop-shadow(0 0 8px teal); }'],
    ['gradient text', '<span className="bg-linear-to-r bg-clip-text text-transparent" />'],
    ['gradient text', '.title { background-clip: text; }'],
    ['gradient text', '.title { -webkit-text-fill-color: transparent; }'],
    ['gradient text', '<span className="shimmer" />'],
  ])('finds %s in %s', (effect, source) => {
    expect(notFlat(source)).toEqual([effect]);
  });

  it.each([
    ['a comment', '/* No shadow, blur or glow here. */ .card { border: 1px solid; }'],
    ['a line comment', "const line = 'border'; // instead of shadow-sm"],
    ['a JSX comment', '<div>{/* no glow */}</div>'],
    ['leaving a field', '<input onBlur={() => input.current?.blur()} />'],
    ['the event of leaving a field', "input.addEventListener('blur', close);"],
    ['an effect that is taken away', "cn('blur-none shadow-none!', className)"],
    ['a property that is set to none', '.search { box-shadow: none !important; }'],
    ['a fill with a gradient', '<div className="bg-linear-to-b bg-clip-padding" />'],
    ['the text color of a filled-in field', '-webkit-text-fill-color: var(--foreground);'],
  ])('leaves %s alone', (_what, source) => {
    expect(notFlat(source)).toEqual([]);
  });
});
