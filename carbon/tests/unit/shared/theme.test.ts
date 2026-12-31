import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TAILWIND_COLORS } from '@/lib/tailwind-colors';
import {
  DARK_CARD,
  LIGHT_PAGE,
  RADII,
  THEME_COLORS,
  THEME_DEFAULTS,
  type Theme,
  themeCss,
} from '@shared/theme';

// The CSS a theme becomes, on top of the index.css it changes. The color
// formulas are written out here instead of imported, so a mistake in the module
// cannot approve itself.

type Vars = Record<string, string>;
type Lab = [number, number, number];

function linear(hex: string): number[] {
  return [1, 3, 5].map((at) => {
    const v = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
}

function contrast(a: string, b: string): number {
  const [low, high] = [a, b]
    .map((hex) => {
      const [red, green, blue] = linear(hex);
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    })
    .sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

function toLab(hex: string): Lab {
  const [red, green, blue] = linear(hex);
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Channels that do not fit sRGB are cut off, as a browser does. */
function toHex([L, a, b]: Lab): string {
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

/** Lightness, chroma and hue in degrees: what `l c h` stand for in `oklch(from <color> ...)`. */
function toLch(hex: string): Lab {
  const [l, a, b] = toLab(hex);
  return [l, Math.hypot(a, b), (Math.atan2(b, a) * 180) / Math.PI];
}

/** The number a calc() of plain numbers comes to. */
function calc(text: string): number {
  const number = '(-?\\d+(?:\\.\\d+)?)';
  const step = (pattern: string, result: (...found: string[]) => string) =>
    text.replace(new RegExp(pattern), (_, ...found) => result(...found));
  const next = [
    step(`(?:calc)?\\(${number}\\)`, (a) => a),
    step(`${number} \\* ${number}`, (a, b) => (Number(a) * Number(b)).toFixed(6)),
    step(`${number} ([+-]) ${number}`, (a, sign, b) =>
      (Number(a) + Number(sign + b)).toFixed(6)
    ),
  ].find((result) => result !== text);
  return next === undefined ? Number(text) : calc(next);
}

/** A color or a calc() with up to one more pair of brackets in it. */
const BRACKETS = '\\((?:[^()]|\\([^()]*\\))*\\)';

/** What a browser shows for a value. A see-through color needs the color it lies on. */
function paint(value: string, vars: Vars, under?: string): string {
  const [, own, otherwise] = /^var\((--[a-z0-9-]+), (.+)\)$/.exec(value) ?? [];
  if (own) return paint(vars[own] ?? otherwise, vars, under);
  const known = value.replace(
    new RegExp(`var\\((--[a-z0-9-]+)(?:, ((?:[^()]|${BRACKETS})+))?\\)`, 'g'),
    (_, name, fallback) => vars[name] ?? fallback
  );
  if (known !== value) return paint(known, vars, under);
  if (/^#[0-9a-f]{6}$/.test(value)) return value;
  if (/^#[0-9a-f]{3}$/.test(value)) return value.replace(/[0-9a-f]/g, '$&$&');

  const over = (color: string, alpha: number, on = under): string => {
    if (alpha === 1) return color;
    if (!on) throw new Error(`"${value}" is see-through, on what?`);
    const [top, bottom] = [color, on].map((hex) => hex.match(/[0-9a-f]{2}/g) as string[]);
    const mixed = top.map((channel, i) =>
      Math.round(
        Number.parseInt(channel, 16) * alpha + Number.parseInt(bottom[i], 16) * (1 - alpha)
      )
    );
    return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  };

  if (value === 'transparent') return over('#000000', 0);
  const mix = /^color-mix\(in (oklab|srgb), (.+) ([\d.]+)%, (.+)\)$/.exec(value);
  if (mix) {
    const [, space, first, percent, second] = mix;
    const share = Number(percent) / 100;
    if (second === 'transparent') return over(paint(first, vars), share);
    if (space === 'srgb') return over(paint(first, vars), share, paint(second, vars));
    const [one, other] = [toLab(paint(first, vars)), toLab(paint(second, vars))];
    return toHex(one.map((v, i) => v * share + other[i] * (1 - share)) as Lab);
  }
  const from = new RegExp(`^oklch\\(from (#[0-9a-f]+|oklch${BRACKETS}) (.+)\\)$`).exec(value);
  if (from) {
    const [l, c, h] = toLch(paint(from[1], vars)).map((channel) => channel.toFixed(6));
    const channels = from[2].replace(/\b[lch]\b/g, (name) => ({ l, c, h })[name] as string);
    return paint(`oklch(${channels})`, vars, under);
  }
  const [name, ...numbers] = value
    .replace(new RegExp(`calc${BRACKETS}`, 'g'), (found) => String(calc(found)))
    .split(/[ ()/]+/)
    .filter(Boolean);
  const [x, y, z, alpha = 1] = numbers.map(Number);
  if (!['rgb', 'oklch'].includes(name) || [x, y, z, alpha].some(Number.isNaN)) {
    throw new Error(`Cannot tell which color "${value}" is`);
  }
  if (name === 'rgb') {
    return over(`#${[x, y, z].map((v) => v.toString(16).padStart(2, '0')).join('')}`, alpha);
  }
  const hue = (z * Math.PI) / 180;
  // A lightness over 1 is white and one under 0 is black.
  const lightness = Math.min(1, Math.max(0, x));
  return over(toHex([lightness, y * Math.cos(hue), y * Math.sin(hue)]), alpha);
}

const client = (file: string) =>
  readFileSync(join(import.meta.dirname, '../../../src/client', file), 'utf8');

/** index.css with every selector list on one line, so a rule is found by all of its selectors. */
const indexCss = client('index.css').replaceAll(',\n', ', ');

function declarations(css: string): Vars {
  return Object.fromEntries(
    [...css.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((found) => [found[1], found[2]])
  );
}

/** The variables one rule of index.css sets. */
function rule(selectors: string): Vars {
  // `.app-window`, the picture of the app, takes the same values and is named before the page.
  const start = Math.max(
    indexCss.indexOf(`\n${selectors} {`),
    indexCss.indexOf(`.app-window, ${selectors} {`)
  );
  if (start < 0) throw new Error(`index.css has no rule for ${selectors}`);
  return declarations(indexCss.slice(start, indexCss.indexOf('\n}', start)));
}

/** What the app pages set on top of both themes, and on top of the dark one. */
const APP = rule('html:has([data-app])');
const APP_DARK = rule('html.dark:has([data-app])');

/** The variables of a page with a saved theme, in the order in which they win. */
function page(theme: Theme): Record<'light' | 'dark' | 'light app' | 'dark app', Vars> {
  const css = themeCss(theme);
  const saved = (selector: string) =>
    declarations(css.split(`${selector}{`)[1]?.split('}')[0] ?? '');
  const light = { ...rule(':root'), ...saved('html:root') };
  const dark = { ...rule(':root'), ...rule('.dark'), ...saved('html:root'), ...saved('html.dark') };
  return {
    light,
    dark,
    'light app': { ...light, ...APP },
    'dark app': { ...dark, ...APP, ...APP_DARK },
  };
}

const COLORS = TAILWIND_COLORS.flatMap((family) => family.shades.map((shade) => shade.hex));

/** All five colors in one, so a page checks each of them. */
const everywhere = (hex: string): Theme =>
  Object.fromEntries(THEME_COLORS.map((key) => [key, hex]));

/** The page without a saved theme, then with every color the picker offers. */
const PAGES = [
  { color: 'the defaults', ...page({}) },
  ...COLORS.map((hex) => ({ color: hex, ...page(everywhere(hex)) })),
];

const neutral = {
  light: rule('.panel-pale, .dark .panel-contrast'),
  dark: rule('html:not(.dark) .panel-contrast, .panel-deep'),
};
const OWNER = rule('.panel-brand, .panel-accent');
/** What `bg-field` and the like stand for. */
const NAMES = rule('@theme inline');

/** Each panel with the themes it looks the same in and the rules that make it. */
const PANELS: [string, ('light' | 'dark')[], Vars][] = [
  ['panel-brand', ['light', 'dark'], { ...rule('.panel-brand'), ...OWNER }],
  ['panel-accent', ['light', 'dark'], { ...rule('.panel-accent'), ...OWNER }],
  ['panel-pale', ['light', 'dark'], { ...neutral.light, ...rule('.panel-pale') }],
  ['panel-contrast (white)', ['dark'], { ...neutral.light, ...rule('.dark .panel-contrast') }],
  ['panel-contrast (near-black)', ['light'], neutral.dark],
  ['panel-deep', ['light', 'dark'], { ...neutral.dark, ...rule('.panel-deep') }],
];
const EVERY_PANEL = rule(
  '.panel-brand, .panel-accent, .panel-contrast, .panel-pale, .panel-deep'
);

/** Contrast at the worse end of a panel, on the panel itself or on a sheet that lies on it. */
function leastOn(vars: Vars, name: string, sheet = 'transparent'): number {
  return Math.min(
    ...['--panel-from', '--panel-to'].map((end) => {
      const surface = paint(sheet, vars, paint(vars[end], vars));
      return contrast(paint(vars[name], vars, surface), surface);
    })
  );
}

/** How much a sheet shows on the panel it lies on, at the worse end. */
function leastShown(vars: Vars, sheet: string): number {
  return Math.min(
    ...['--panel-from', '--panel-to'].map((end) => {
      const panel = paint(vars[end], vars);
      return contrast(paint(sheet, vars, panel), panel);
    })
  );
}

/** Under this a button that changes its fill under the mouse is easy to miss. White to #ececed is 1.18. */
const HOVER_SHOWS = 1.2;

/** What a text or a mark can lie on. A page to read has see-through cards, so there a card is the page. */
function surfaces(vars: Vars): Record<string, string> {
  const page = paint(vars['--background'], vars);
  const card = paint(vars['--card'], vars, page);
  const navigation = paint(vars['--sidebar'], vars);
  return {
    'the page': page,
    'a card': card,
    'a hovered row in a card': paint(vars['--accent'], vars, card),
    'inline code in a card': paint(vars['--muted'], vars, card),
    'a menu, a dialog or the notification bar': paint(vars['--popover'], vars),
    'the navigation': navigation,
  };
}

/** Every page, look and surface where `reach` stays under its limit. */
function under(need: number, reach: (vars: Vars, surface: string) => number): string[] {
  return PAGES.flatMap(({ color, ...looks }) =>
    Object.entries(looks).flatMap(([look, vars]) =>
      Object.entries(surfaces(vars))
        .map(([name, surface]) => ({ name, reached: reach(vars, surface) }))
        .filter(({ reached }) => reached < need)
        .map(({ name, reached }) => `${color}, ${look}, on ${name}: ${reached.toFixed(2)}`)
    )
  );
}

describe('THEME_DEFAULTS are what index.css paints', () => {
  it.each([
    ['primary', ':root', '--button'],
    ['primary', '.dark', '--primary'],
    ['accent', ':root', '--panel-accent-from'],
    ['warning', '.dark', '--warning'],
    ['success', '.dark', '--success'],
  ] as const)('%s: %s %s', (key, selector, name) => {
    expect(paint(rule(selector)[name], {})).toBe(THEME_DEFAULTS[key]);
  });

  it.each([':root', '.dark'])('destructive: %s paints a shade of it', (selector) => {
    const [, , hue] = toLch(paint(rule(selector)['--destructive'], {}));
    expect(Math.abs(hue - toLch(THEME_DEFAULTS.destructive)[2])).toBeLessThan(1);
  });

  it('and so is the gray page index.html starts with', () => {
    expect(client('index.html')).toContain(
      `html:has([data-app]) body { background-color: ${LIGHT_PAGE}; }`
    );
  });

  // Chosen on pictures. What can be read, tested below, allows far more than this.
  it.each([
    ['light', '#ffffff', 'a line and', '#ffffff', '#ffffff', '#ffffff'],
    ['dark', '#000000', 'a line and', '#000000', '#000000', '#000000'],
    ['light app', LIGHT_PAGE, 'no line and', '#ffffff', '#ffffff', '#ffffff'],
    ['dark app', '#000000', 'no line and', DARK_CARD, '#000000', '#000000'],
  ] as const)('%s: the page is %s, cards have %s %s, the navigation %s, a field in a card %s', (look, around, line, card, navigation, field) => {
    const { [look]: vars } = page({});
    expect(surfaces(vars)).toMatchObject({
      'the page': around,
      'a card': card,
      'a menu, a dialog or the notification bar': card,
      'the navigation': navigation,
    });
    expect(paint(NAMES['--color-field'], vars, card)).toBe(field);
    expect(paint(NAMES['--color-card-line'], vars, card) === card).toBe(line === 'no line and');
  });

  it.each(PANELS)('%s: on it a field is glass, and a card is clear with a line', (_name, themes, own) => {
    for (const theme of themes) {
      const vars = { ...page({})[`${theme} app`], ...EVERY_PANEL, ...own };
      const panel = paint(vars['--panel-from'], vars);
      expect(paint(NAMES['--color-field'], vars, panel)).toBe(paint(vars['--glass'], vars, panel));
      expect(paint(NAMES['--color-card'], vars, panel)).toBe(panel);
      expect(paint(NAMES['--color-card-line'], vars, panel)).not.toBe(panel);
    }
  });

  it('radius, which is also one of the choices', () => {
    expect(rule(':root')['--radius']).toBe(THEME_DEFAULTS.radius);
    expect(RADII).toContain(THEME_DEFAULTS.radius);
  });

  it('every corner is a multiple of the radius, so 0 is sharp everywhere', () => {
    const corners = Object.entries(NAMES).filter(([name]) => name.startsWith('--radius-'));
    expect(corners.length).toBeGreaterThan(5);
    for (const [name, value] of corners) {
      expect(value, name).toMatch(/^(var\(--radius\)|calc\(var\(--radius\) \* [\d.]+\))$/);
    }
  });
});

describe('every color the picker offers can be read', () => {
  it('has the whole picker to check', () => {
    expect(COLORS.length).toBeGreaterThan(200);
  });

  const reach = (name: string) => (vars: Vars, surface: string) =>
    contrast(paint(vars[name], vars, surface), surface);

  it.each([
    ['--primary', 4.5],
    ['--destructive', 4.5],
    ['--warning', 4.5],
    ['--success', 4.5],
    ['--muted-foreground', 4.5],
    // Marks, the line around what you tick, and the focus ring.
    ['--info', 3],
    ['--secondary-accent', 3],
    ['--chart-1', 3],
    ['--chart-3', 3],
    ['--chart-5', 3],
    ['--input', 3],
    ['--ring', 3],
  ])('on every surface: %s', (name, need) => {
    expect(under(need, reach(name))).toEqual([]);
  });

  it('Accent as text, which it is only on a page to read', () => {
    const faults = under(4.5, reach('--secondary-accent'));
    expect(faults.filter((fault) => !fault.includes(' app, '))).toEqual([]);
  });

  it('Accent stays the color that was picked where that shows on a dark card', () => {
    // A lighter pink is hard to tell from teal for a color-blind reader.
    expect(page({ accent: '#ec4899' }).dark['--secondary-accent']).toBe('#ec4899');
  });

  it('the line of a field, which shows against the field and against the page or card around it', () => {
    const line = (vars: Vars, fill: string) => paint(vars['--input'], vars, fill);
    const faults = PAGES.flatMap(({ color, ...looks }) =>
      Object.entries(looks).flatMap(([look, vars]) => {
        const { 'the page': page, 'a card': card } = surfaces(vars);
        return [page, card].flatMap((around) => {
          const fill = paint(vars['--field'] ?? 'transparent', vars, around);
          const reached = Math.min(
            contrast(line(vars, fill), fill),
            contrast(line(vars, fill), around)
          );
          return reached < 3 ? [`${color}, ${look}, on ${around}: ${reached.toFixed(2)}`] : [];
        });
      })
    );
    expect(faults).toEqual([]);
  });

  it.each([
    ['--primary-foreground', '--primary'],
    ['--button-foreground', '--button'],
    ['--button-foreground', '--button-hover'],
    ['--secondary-accent-foreground', '--secondary-accent'],
    ['--destructive-foreground', '--destructive'],
    ['--warning-foreground', '--warning'],
    ['--success-foreground', '--success'],
  ])('on a filled button or label: %s on %s', (name, fill) => {
    const faults = PAGES.flatMap(({ color, ...looks }) =>
      Object.entries(looks).flatMap(([look, vars]) => {
        const reached = contrast(paint(vars[name], vars), paint(vars[fill], vars));
        return reached < 4.5 ? [`${color}, ${look}: ${reached.toFixed(2)}`] : [];
      })
    );
    expect(faults).toEqual([]);
  });

  it('a button or a link of the navigation under the mouse: it shows, and its text reads', () => {
    const faults = PAGES.flatMap(({ color, ...looks }) =>
      Object.entries(looks).flatMap(([look, vars]) => {
        const get = (name: string) => paint(vars[name], vars);
        const around = ['--background', '--card', '--popover', '--sidebar'].flatMap((name) => {
          const surface = paint(vars[name], vars, get('--background'));
          const fill = paint(vars['--accent-strong'], vars, surface);
          return [
            [`its fill on ${name}`, contrast(fill, surface), HOVER_SHOWS],
            [`its text on ${name}`, contrast(get('--foreground'), fill), 4.5],
            [`second text on ${name}`, contrast(get('--muted-foreground'), fill), 4.5],
          ] as const;
        });
        const filled = contrast(get('--button-hover'), get('--button'));
        return [...around, ['a filled button', filled, HOVER_SHOWS] as const]
          .filter(([, reached, need]) => reached < need)
          .map(([what, reached]) => `${color}, ${look}, ${what}: ${reached.toFixed(2)}`);
      })
    );
    expect(faults).toEqual([]);
  });

  it('a button or panel shows on every surface, or has a line around it', () => {
    const faults = PAGES.flatMap(({ color, ...looks }) =>
      Object.entries(looks).flatMap(([look, vars]) =>
        (['brand', 'accent'] as const)
          .filter((name) => paint(vars[`--panel-${name}-line`], vars, '#000000') === '#000000')
          .flatMap((name) => {
            const { 'the page': page, 'a card': card } = surfaces(vars);
            return [page, card].flatMap((surface) => {
              const reached = contrast(paint(vars[`--panel-${name}-from`], vars), surface);
              // Its hue does the rest on the gray page: the default teal has 1.41 there.
              const need = look === 'light app' && surface === page ? 1.25 : 1.5;
              return reached < need ? [`${color}, ${look}, on ${surface}: ${reached.toFixed(2)}`] : [];
            });
          })
      )
    );
    expect(faults).toEqual([]);
  });

  it('the current link of a floating bar shows, or has a line around it', () => {
    const faults = PAGES.flatMap((saved) =>
      PANELS.filter(([name]) => name.startsWith('panel-contrast')).flatMap(([, [theme], own]) => {
        const vars: Vars = { '--mark-line': '0%', ...saved[theme], ...own };
        const reached = contrast(paint(saved[theme]['--button'], vars), paint(own['--panel-from'], vars));
        return reached < 1.2 && vars['--mark-line'] === '0%'
          ? [`${saved.color}, ${theme}: ${reached.toFixed(2)}`]
          : [];
      })
    );
    expect(faults).toEqual([]);
  });

  it.each(PANELS)('on both ends of %s, and its button', (_name, themes, own) => {
    const faults = PAGES.flatMap((saved) =>
      themes.flatMap((theme) => {
        const vars = { ...saved[theme], ...EVERY_PANEL, ...own };
        const get = (name: string) => paint(vars[name], vars);
        const least = (name: string, sheet?: string) => leastOn(vars, name, sheet);
        const { '--accent': hover, '--glass': glass } = vars;
        return (
          [
            ['text', least('--foreground'), 4.5],
            ['text, hovered', least('--foreground', hover), 4.5],
            ['text on glass', least('--foreground', glass), 4.5],
            ['second text', least('--muted-foreground'), 4.5],
            ['second text on glass', least('--muted-foreground', glass), 4.5],
            ['what a plan leaves out', least('--panel-faint'), 4.5],
            ['text on a label', least('--foreground', vars['--panel-label']), 4.5],
            ['icons', least('--panel-mark'), 3],
            ['icons on glass', least('--panel-mark', glass), 3],
            ['field line', least('--input'), 3],
            ['focus ring', least('--ring'), 3],
            ['button', least('--button'), 3],
            ['button text', contrast(get('--button-foreground'), get('--button')), 4.5],
            ['hovered button', contrast(get('--button-foreground'), get('--button-hover')), 4.5],
            ['its fill', contrast(get('--button-hover'), get('--button')), HOVER_SHOWS],
            ['hovered button without a fill', least('--foreground', vars['--accent-strong']), 4.5],
            ['its fill', leastShown(vars, vars['--accent-strong']), HOVER_SHOWS],
          ] as const
        )
          .filter(([, reached, need]) => reached < need)
          .map(([what, reached]) => `${saved.color}, ${theme}, ${what}: ${reached.toFixed(2)}`);
      })
    );
    expect(faults).toEqual([]);
  });
});

describe('what only the marketing and sign-in pages put on a panel', () => {
  const DEEP = PANELS.find(([name]) => name === 'panel-deep')?.[2];

  it.each([
    // Icons of the features.
    ['--secondary-accent', 'transparent', 3],
    // Small words in a terminal, on the panel and on its glass.
    ['--panel-mark', 'transparent', 4.5],
    ['--panel-mark', 'var(--glass)', 4.5],
    ['--success', 'transparent', 4.5],
    ['--success', 'var(--glass)', 4.5],
  ])('panel-deep: %s on %s', (name, sheet, need) => {
    const faults = PAGES.flatMap((saved) =>
      (['light', 'dark'] as const).flatMap((theme) => {
        const reached = leastOn({ ...saved[theme], ...EVERY_PANEL, ...DEEP }, name, sheet);
        return reached < need ? [`${saved.color}, ${theme}: ${reached.toFixed(2)}`] : [];
      })
    );
    expect(faults).toEqual([]);
  });

  it('an error in its pale box', () => {
    const selector = `\n:is(.panel-brand, .panel-accent, .panel-contrast, .panel-pale, .panel-deep)
  [data-slot="alert"][data-variant="destructive"] {`;
    const [, css = ''] = indexCss.split(selector);
    const own = declarations(css.split('\n}')[0]);
    const box = /\n {2}background: ([^;]+);/.exec(css)?.[1] as string;
    const faults = PAGES.flatMap((saved) =>
      (['light', 'dark'] as const).flatMap((theme) => {
        const vars = { ...saved[theme], ...own };
        const reached = contrast(paint(vars['--foreground'], vars), paint(box, vars));
        return reached < 4.5 ? [`${saved.color}, ${theme}: ${reached.toFixed(2)}`] : [];
      })
    );
    expect(faults).toEqual([]);
  });
});

// The dashboard on the public pages lies on a panel, which changes about 40 variables.
describe('the picture of the app on a public page takes every value back', () => {
  /** How much a selector weighs: its classes with :root and :has(), then its elements. */
  const weight = (selector: string) => {
    const counted = selector.replace(/:where\([^)]*\)/g, '').replace(/:has\(\[data-app\]\)/, '.app');
    return [counted.match(/\.|:root/g)?.length ?? 0, counted.match(/(^| )html/g)?.length ?? 0];
  };

  it('in index.css, where every rule for the page names it too', () => {
    const rules = [...indexCss.matchAll(/^([^\s@/*][^{}\n]*) \{\n([^{}]*)\}/gm)]
      .filter(([, , body]) => Object.keys(declarations(body)).length > 0)
      .map(([, selectors]) => selectors.split(', '))
      .filter((selectors) => selectors.some((name) => /^(:root|\.dark|html\S*data-app\]\))$/.test(name)));
    expect(rules).toHaveLength(4);
    for (const [picture, page, ...more] of rules) {
      expect(picture).toMatch(/(^| )\.app-window$/);
      expect(more).toEqual([]);
      // With another weight the light theme's value could win in the dark one.
      expect(weight(picture), picture).toEqual(weight(page));
    }
  });

  it('and in the colors an owner saves', () => {
    const css = themeCss({ ...everywhere('#1e3a8a'), radius: '16px' });
    const selectors = [...css.matchAll(/(?:^|\})\s*([^{}]+)\{/g)].map(([, found]) => found.split(','));
    expect(selectors.map(([, page]) => page)).toEqual(['html:root', 'html.dark']);
    for (const [picture, page] of selectors) {
      expect(picture).toMatch(/ \.app-window$/);
      expect(weight(picture), picture).toEqual(weight(page));
    }
  });
});

it('sign-in keeps the plain white page, whatever color the app pages have', () => {
  const signIn = rule('html:not(.dark):has([data-app="sign-in"])');
  expect(signIn).toEqual({ '--background': rule(':root')['--background'] });
});

describe('themeCss: what it writes', () => {
  it('writes a color for both themes, as picked where it already reads', () => {
    // Orange reads on a dark card, not on white, where it gets darker and stays orange.
    expect(themeCss({ destructive: '#fb923c' })).toBe(
      'html .app-window,html:root{--destructive:#9d5100;--destructive-foreground:#ffffff;--destructive-on-pale:#9d5100;}\n' +
        'html:where(.dark) .app-window,html.dark{--destructive:#fb923c;--destructive-foreground:#1b0b02;}\n'
    );
  });

  it('paints buttons and panels in the picked color itself, in both themes', () => {
    const { light, dark } = page({ primary: '#1e3a8a', accent: '#f97316' });
    for (const vars of [light, dark]) {
      expect(vars['--button']).toBe('#1e3a8a');
      expect(vars['--panel-brand-from']).toBe('#1e3a8a');
      expect(vars['--panel-accent-from']).toBe('#f97316');
    }
  });

  it('names the picked Accent apart from --accent, the fill under a hovered row', () => {
    const [picked, plain] = [page({ accent: '#a855f7' }), page({})];
    for (const theme of ['light', 'dark'] as const) {
      expect(picked[theme]['--accent']).toBe(plain[theme]['--accent']);
      expect(picked[theme]['--secondary-accent']).not.toBe(plain[theme]['--secondary-accent']);
    }
  });

  it('gives a button or panel a line where its color is almost that of the page or a card', () => {
    const { light, dark } = page({ primary: '#fef9c3', accent: '#0f172a' });
    expect([light['--panel-brand-line'], dark['--panel-brand-line']]).toEqual([
      'var(--input)',
      'transparent',
    ]);
    expect([light['--panel-accent-line'], dark['--panel-accent-line']]).toEqual([
      'transparent',
      'var(--input)',
    ]);
    // Navy shows on a black page, not on a gray card.
    expect(page({ primary: '#1e3a8a' }).dark['--panel-brand-line']).toBe('var(--input)');
    // Both show on a white card. On the gray page only lime does, by its hue.
    expect(page({ primary: '#cccccc' }).light['--panel-brand-line']).toBe('var(--input)');
    expect(page({ primary: '#a3e635' }).light['--panel-brand-line']).toBe('transparent');
  });

  it('gives lines, charts and the dark and neutral panels the hue of the picked Primary', () => {
    for (const color of ['#1e3a8a', '#e11d48', '#65a30d']) {
      const { light } = page({ primary: color });
      const panels = PANELS.slice(2).map(([, , own]) => ({ ...light, ...EVERY_PANEL, ...own }));
      const hues = [
        toLch(paint(light['--chart-1'], light))[2],
        toLch(paint(light['--primary-on-dark'], light))[2],
        ...panels.map((vars) => toLch(paint(vars['--panel-to'], vars))[2]),
        Number(light['--hue']),
      ];
      for (const hue of hues) {
        const apart = Math.abs(hue - toLch(color)[2]) % 360;
        expect(Math.min(apart, 360 - apart), color).toBeLessThan(12);
      }
    }
  });

  it('gives the icons on the deep panel the hue of the picked Accent', () => {
    for (const color of ['#7c3aed', '#ea580c', '#0f766e']) {
      const { light, dark } = page({ accent: color });
      expect(dark['--secondary-accent-on-dark']).toBe(light['--secondary-accent-on-dark']);
      const apart = Math.abs(toLch(light['--secondary-accent-on-dark'])[2] - toLch(color)[2]) % 360;
      expect(Math.min(apart, 360 - apart), color).toBeLessThan(12);
    }
  });

  it('makes the neutral panels, the gray page and the gray cards a pure gray for a gray Primary', () => {
    const { light, 'light app': lightApp, 'dark app': darkApp } = page({ primary: '#737373' });
    expect(paint(lightApp['--background'], lightApp)).toMatch(/^#(..)\1\1$/);
    expect(paint(darkApp['--card'], darkApp)).toMatch(/^#(..)\1\1$/);
    for (const [, , own] of PANELS.slice(2)) {
      const vars = { ...light, ...EVERY_PANEL, ...own };
      for (const name of ['--panel-from', '--panel-to', '--foreground', '--muted-foreground']) {
        expect(paint(vars[name], vars), name).toMatch(/^#(..)\1\1$/);
      }
    }
  });

  it('writes no variable that index.css does not use', () => {
    const written = COLORS.flatMap((hex) => Object.keys(declarations(themeCss(everywhere(hex)))));
    const unused = [...new Set(written)].filter(
      (name) => !indexCss.includes(`var(${name})`) && !indexCss.includes(`var(${name},`)
    );
    expect(unused).toEqual([]);
  });

  it('writes no variable that the app pages set again, where the saved color would lose', () => {
    const written = Object.keys(declarations(themeCss({ ...everywhere('#1e3a8a'), radius: '4px' })));
    expect(written).toContain('--radius');
    for (const selector of ['html:has([data-app])', 'html.dark:has([data-app])']) {
      const again = Object.keys(rule(selector));
      expect(again.length).toBeGreaterThan(0);
      expect(again.filter((name) => written.includes(name))).toEqual([]);
    }
  });

  it('writes a radius once, for both themes', () => {
    expect(themeCss({ radius: '16px' })).toBe('html .app-window,html:root{--radius:16px;}\n');
  });

  it('writes nothing for an empty theme, a default, or a setting that is not CSS', () => {
    expect(themeCss({})).toBe('');
    expect(themeCss(THEME_DEFAULTS)).toBe('');
    expect(
      themeCss({
        smoothScrollEnabled: false,
        smoothScrollIntensity: 10,
        navigation: 'floating-top',
      })
    ).toBe('');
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
    ['a radius with declarations', { radius: '16px;} html{--primary:red' }],
    ['a radius that is not a preset', { radius: '99px' }],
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
