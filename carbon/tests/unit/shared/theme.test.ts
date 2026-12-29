import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TAILWIND_COLORS } from '@/lib/tailwind-colors';
import { THEME_COLORS, THEME_DEFAULTS, type Theme, themeCss } from '@shared/theme';

// The CSS a theme becomes. The contrast formula is written out here instead of
// imported, so a mistake in the module cannot approve itself.

function contrast(a: string, b: string): number {
  const [low, high] = [a, b]
    .map((hex) => {
      const [r, g, b] = [1, 3, 5].map((at) => {
        const v = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    })
    .sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** What a browser paints for `oklch(L C H)`: channels that do not fit sRGB are cut off. */
function painted(css: string): string {
  const [L, C, H] = (/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(css) ?? []).slice(1).map(Number);
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const channels = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => {
    const encoded = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, encoded)) * 255);
  });
  return `#${channels.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

const indexCss = readFileSync(join(import.meta.dirname, '../../../src/client/index.css'), 'utf8');

/** A variable's value in the `:root` or `.dark` block of index.css. */
function inIndexCss(selector: ':root' | '.dark', name: string): string {
  const start = indexCss.indexOf(`\n${selector} {`);
  const block = indexCss.slice(start, indexCss.indexOf('\n}', start));
  return new RegExp(`^\\s*${name}:\\s*([^;]+);`, 'm').exec(block)?.[1] ?? `${name} is not in ${selector}`;
}

/** The two shades a color gets, each with the text on it: [shade, text] for light and for dark. */
function shades(color: string): { light: [string, string]; dark: [string, string] } {
  const found: string[] = themeCss({ primary: color }).match(/#[0-9a-f]{6}/g) ?? [];
  expect(found, `${color}: a shade and its text for each theme`).toHaveLength(4);
  return { light: [found[0], found[1]], dark: [found[2], found[3]] };
}

describe('THEME_DEFAULTS', () => {
  it.each(THEME_COLORS)('%s is what the .dark value in index.css paints', (key) => {
    const name = key === 'accent' ? '--secondary-accent' : `--${key}`;
    expect(THEME_DEFAULTS[key]).toBe(painted(inIndexCss('.dark', name)));
  });

  it('radius is the --radius in index.css', () => {
    expect(THEME_DEFAULTS.radius).toBe(inIndexCss(':root', '--radius'));
  });
});

describe('themeCss: every color the picker offers stays readable', () => {
  const colors = TAILWIND_COLORS.flatMap((family) => family.shades.map((shade) => shade.hex));

  it('has the whole picker to check', () => {
    expect(colors.length).toBeGreaterThan(200);
  });

  it.each([
    ['as text on a white page', (hex: string) => contrast(shades(hex).light[0], '#ffffff')],
    ['as text on a black page', (hex: string) => contrast(shades(hex).dark[0], '#000000')],
    ['under the text on a light theme button', (hex: string) => contrast(...shades(hex).light)],
    ['under the text on a dark theme button', (hex: string) => contrast(...shades(hex).dark)],
  ])('%s', (_where, measure) => {
    expect(colors.filter((hex) => measure(hex) < 4.5)).toEqual([]);
  });
});

describe('themeCss: what it writes', () => {
  it('writes a color for both themes, as picked where it already reads', () => {
    // Orange reads on black, not on white, where it gets darker and stays orange.
    expect(themeCss({ primary: '#f97316' })).toBe(
      'html:root{--primary:#c05400;--primary-foreground:#ffffff;}\n' +
        'html.dark{--primary:#f97316;--primary-foreground:#1b0a03;}\n'
    );
  });

  it('writes accent as --secondary-accent, and status colors without a text color', () => {
    const css = themeCss({ accent: '#a855f7', destructive: '#ef4444' });
    expect(css.match(/--[a-z-]+(?=:)/g)).toEqual([
      ...['--secondary-accent', '--secondary-accent-foreground', '--destructive'],
      ...['--secondary-accent', '--secondary-accent-foreground', '--destructive'],
    ]);
  });

  it('writes a radius once, for both themes', () => {
    expect(themeCss({ radius: '1rem' })).toBe('html:root{--radius:1rem;}\n');
  });

  it('writes nothing for an empty theme, a default, or a setting that is not CSS', () => {
    expect(themeCss({})).toBe('');
    expect(themeCss(THEME_DEFAULTS)).toBe('');
    expect(themeCss({ smoothScrollEnabled: false, smoothScrollIntensity: 10 })).toBe('');
  });

  it.each([
    ['a CSS breakout', { primary: 'red;} body{background:url(//evil)} x{' }],
    ['a breakout after a valid color', { primary: '#112233;} body{display:none} x{' }],
    ['a color after a line break', { primary: '#112233\n' }],
    ['url()', { warning: 'url(javascript:alert(1))' }],
    ['a named color', { success: 'red' }],
    ['three digits', { primary: '#fff' }],
    ['eight digits', { primary: '#11223344' }],
    ['upper case', { primary: '#AABBCC' }],
    ['a radius with declarations', { radius: '1rem;} html{--primary:red' }],
    ['a radius that is not a preset', { radius: '99rem' }],
    ['values that are not text', { primary: 112233, accent: ['#112233'], radius: null }],
    ['an unknown field', { body: '#112233', light: { primary: '#112233' } }],
  ])('SECURITY: leaves out %s', (_name, theme) => {
    expect(themeCss(theme as Theme)).toBe('');
    // A bad value costs only itself.
    expect(themeCss({ ...theme, destructive: '#ef4444' } as Theme)).toBe(
      themeCss({ destructive: '#ef4444' })
    );
  });
});
