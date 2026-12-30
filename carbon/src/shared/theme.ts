/**
 * The app theme a super admin sets on /admin/theme: its fields, their
 * defaults and the CSS they become. The server (/api/theme) and the
 * browser (client/lib/theme.ts) both write that CSS with `themeCss`.
 *
 * A color is one value for both themes. The shade each page and card needs,
 * the panel in that color and the text on both are worked out here, so no
 * choice becomes unreadable.
 */

/**
 * Where the navigation of the signed-in pages is. Not CSS: AppLayout reads it
 * (client/components/layouts/AppLayout.tsx).
 */
export const NAVIGATIONS = ['docked-left', 'docked-top', 'floating-left', 'floating-top'] as const;
export type Navigation = (typeof NAVIGATIONS)[number];

/**
 * What client/index.css paints: `--button`, `--panel-accent-from`, and in the
 * dark theme `--warning` and `--success`. Of the red it paints two shades:
 * the color itself is too weak for text on a white card and on a gray one.
 */
export const THEME_DEFAULTS = {
  primary: '#09e0db',
  accent: '#ff74bb',
  destructive: '#f33725',
  warning: '#fe9a00',
  success: '#44e6b5',
  radius: '10px',
  smoothScrollEnabled: true,
  smoothScrollIntensity: 35,
  navigation: 'docked-left' as Navigation,
};

/** A saved theme holds only what differs from the defaults. */
export type Theme = Partial<typeof THEME_DEFAULTS>;

export const THEME_COLORS = ['primary', 'accent', 'destructive', 'warning', 'success'] as const;

/** How long one turn of the wheel glides, for the 0 to 100 on /admin/theme. */
export const scrollSeconds = (intensity: number) => (intensity / 100) * 2;

/** In px, so a corner is the same size on the 16px app pages and the 18px reading pages. */
export const RADII = ['0px', '4px', '8px', '10px', '12px', '16px'];

/** One spelling per color, with no character that could end a CSS declaration. */
export const HEX_COLOR = /^#[0-9a-f]{6}$/;

const WHITE = '#ffffff';
const BLACK = '#000000';

/** Of the signed-in pages in client/index.css: `--card` in the dark theme, `--page` in the light one. */
export const DARK_CARD = '#222a2b';
export const LIGHT_PAGE = '#e9eeee';

/** WCAG AA: normal text, and what is an icon, an outline or text from 24px up. */
const READABLE = 4.5;
const VISIBLE = 3;

/**
 * On a card a color needs this many times the contrast, because a hovered row
 * (`--accent`) takes that much of it. The light theme's gray page takes no more.
 */
const HOVERED = 1.28;

/** Text on a panel needs this to still reach 4.5 on a label there (`--panel-label`). */
const READABLE_ON_LABEL = 6;

/** And the text of a button needs this under the mouse. */
const READABLE_ON_HOVER = 6.5;

/**
 * A button or panel with less than this against a card would be lost on it. On the gray
 * page a color that shows on a card still shows by its hue. A gray has none.
 */
const SHOWS = 1.5;
const GRAY = 0.03;

/** `panel-deep` in client/index.css at its lightest: where it starts, under glass. */
const DEEP = '#124a4a';

function linearRgb(hex: string): number[] {
  return [1, 3, 5].map((at) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
}

/** WCAG contrast, 1 to 21. */
function contrast(a: string, b: string): number {
  const [low, high] = [a, b]
    .map((hex) => {
      const [red, green, blue] = linearRgb(hex);
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    })
    .sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Lightness, chroma and hue (in radians). Matrices: bottosson.github.io/posts/oklab. */
function toOklch(hex: string): [number, number, number] {
  const [red, green, blue] = linearRgb(hex);
  const l = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const m = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const s = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    Math.hypot(a, b),
    Math.atan2(b, a),
  ];
}

/** sRGB channels, below 0 or above 1 when the color does not fit. */
function toRgb(lightness: number, chroma: number, hue: number): number[] {
  const a = chroma * Math.cos(hue);
  const b = chroma * Math.sin(hue);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((value) => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055));
}

/** Drops chroma until the color fits sRGB, so its hue stays. */
function toHex(lightness: number, chroma: number, hue: number): string {
  const fits = (c: number) => toRgb(lightness, c, hue).every((v) => v > -0.001 && v < 1.001);
  let most = chroma;
  if (!fits(most)) {
    let least = 0;
    for (let i = 0; i < 12; i++) {
      const middle = (least + most) / 2;
      if (fits(middle)) least = middle;
      else most = middle;
    }
    most = least;
  }
  const channels = toRgb(lightness, most, hue).map((value) =>
    Math.round(Math.min(1, Math.max(0, value)) * 255)
      .toString(16)
      .padStart(2, '0')
  );
  return `#${channels.join('')}`;
}

/** Text on a color: near-black in its hue, else black or white, whichever reads better. */
function textOn(color: string): string {
  const [, chroma, hue] = toOklch(color);
  const ink = toHex(0.17, Math.min(chroma, 0.035), hue);
  if (contrast(ink, color) >= READABLE) return ink;
  return contrast(WHITE, color) > contrast(BLACK, color) ? WHITE : BLACK;
}

/**
 * What a button in this color has under the mouse: 16% of its text color over `fill`, as in
 * index.css. Where the text would not read on that, it goes the other way.
 */
function hover(color: string, fill: string): string {
  const text = textOn(color);
  const away = contrast(text, WHITE) > contrast(text, BLACK) ? `${WHITE} 30%` : `${BLACK} 20%`;
  const sheet = contrast(text, color) < READABLE_ON_HOVER ? away : `${text} 16%`;
  return `color-mix(in srgb, ${sheet}, ${fill})`;
}

/** The color on a surface: darker on white, lighter on a dark one, in its hue, until it reads. */
function onSurface(color: string, surface: string, need: number): string {
  const [lightness, chroma, hue] = toOklch(color);
  const step = surface === WHITE ? -0.01 : 0.01;
  let shade = color;
  for (let i = 1; contrast(shade, surface) < need; i++) {
    shade = toHex(lightness + i * step, chroma, hue);
  }
  return shade;
}

/**
 * The colors of `panel-brand` or `panel-accent` for a picked color. The panel
 * runs from that color to a 93% mix with white or black, whichever is further
 * from the text, so the text reads at both ends. The second text and the icon
 * color are the text color where their own shade would not read.
 */
function panel(name: 'brand' | 'accent', color: string): string {
  const [lightness, chroma, hue] = toOklch(color);
  const text = textOn(color);
  const darkText = contrast(text, WHITE) > contrast(text, BLACK);
  const end = toHex(lightness * 0.93 + (darkText ? 0.07 : 0), chroma * 0.93, hue);
  const shade = (l: number, c: number, need: number) => {
    const hex = toHex(l, chroma * c, hue);
    return contrast(hex, color) >= need ? hex : text;
  };
  const colors = {
    from: color,
    to: end,
    text,
    muted: shade(darkText ? 0.27 : 0.86, 0.38, READABLE),
    mark: shade(darkText ? 0.4 : 0.82, 0.64, VISIBLE),
    hover: hover(color, 'transparent'),
    // A near-black button would vanish on a dark panel, so there it is light.
    ...(darkText
      ? {}
      : { button: text, 'button-foreground': onSurface(end, WHITE, READABLE_ON_HOVER) }),
    // A label is filled with a little of the text color. Where the text would not read on
    // that, the fill goes the other way.
    ...(contrast(text, color) < READABLE_ON_LABEL && {
      label: darkText ? 'rgb(255 255 255 / 0.3)' : 'rgb(0 0 0 / 0.12)',
    }),
  };
  return Object.entries(colors)
    .map(([part, value]) => `--panel-${name}-${part}:${value};`)
    .join('');
}

/**
 * CSS for what a theme changes, '' when that is nothing.
 *
 * SECURITY: this text goes into a stylesheet as it is, so every value is
 * checked here and one that fails is left out, wherever the theme came from.
 *
 * `html:root` outweighs `:root` and `.dark` in index.css, which loads later.
 * It would therefore also win in the dark theme, so a color that differs there
 * always gets its `html.dark` value too. `.app-window`, the picture of the app on
 * a panel, takes the same values as the page.
 */
export function themeCss(theme: Theme): string {
  const light: string[] = [];
  const dark: string[] = [];
  for (const key of THEME_COLORS) {
    const color = theme[key];
    if (typeof color !== 'string' || !HEX_COLOR.test(color) || color === THEME_DEFAULTS[key]) {
      continue;
    }
    const name = key === 'accent' ? '--secondary-accent' : `--${key}`;
    for (const [rules, card] of [
      [light, WHITE],
      [dark, DARK_CARD],
    ] as const) {
      // On a gray card Accent is only a mark. As light as text it would look like teal to a
      // color-blind reader. On a black page this shade reads as text too.
      const need = key === 'accent' && card === DARK_CARD ? VISIBLE : READABLE;
      const shade = onSurface(color, card, need * HOVERED);
      rules.push(`${name}:${shade};${name}-foreground:${textOn(shade)};`);
      if (key === 'primary') {
        rules.push(`--chart-1:${onSurface(color, card, VISIBLE * HOVERED)};`);
      }
      if (key === 'primary' || key === 'accent') {
        const panelName = key === 'primary' ? 'brand' : 'accent';
        const grayOnGray =
          card === WHITE && toOklch(color)[1] < GRAY && contrast(color, LIGHT_PAGE) < SHOWS;
        const line = contrast(color, card) < SHOWS || grayOnGray ? 'var(--input)' : 'transparent';
        rules.push(`--panel-${panelName}-line:${line};`);
        // A floating bar is almost the other theme's page.
        if (key === 'primary') {
          const lost = contrast(color, card === WHITE ? BLACK : WHITE) < SHOWS;
          rules.push(`--mark-line:${lost ? '65%' : '0%'};`);
        }
      }
    }
    if (key === 'destructive')
      light.push(`--destructive-on-pale:${onSurface(color, WHITE, READABLE * HOVERED)};`);
    if (key === 'accent') {
      light.push(
        `--secondary-accent-on-dark:${onSurface(color, DEEP, VISIBLE)};`,
        panel('accent', color)
      );
    }
    if (key === 'primary') {
      const [, chroma, hue] = toOklch(color);
      // Small words on the deep panel have this color too. A little over READABLE: the
      // owner's hue also moves the panel's own lightness a bit.
      const onDark = onSurface(color, DEEP, READABLE + 0.1);
      light.push(
        `--button:${color};--button-foreground:${textOn(color)};--button-hover:${hover(color, color)};`,
        `--primary-on-dark:${onDark};--primary-on-dark-foreground:${textOn(onDark)};`,
        // Lines and neutral panels take this hue, less of it for a color close to gray.
        `--hue:${Math.round((hue * 180) / Math.PI)};--tint:${Math.min(1, chroma / 0.1).toFixed(2)};`,
        panel('brand', color)
      );
    }
  }
  const { radius } = theme;
  if (radius !== undefined && RADII.includes(radius) && radius !== THEME_DEFAULTS.radius) {
    light.push(`--radius:${radius};`);
  }
  const block = (selector: string, rules: string[]) =>
    rules.length > 0 ? `${selector}{${rules.join('')}}\n` : '';
  return (
    block('html .app-window,html:root', light) +
    block('html:where(.dark) .app-window,html.dark', dark)
  );
}
