/**
 * public/theme-init.js sets light or dark before the first paint, and
 * next-themes sets it again once the app runs. Where the two differ, a page
 * changes color while it loads, so this runs both.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import { ThemeProvider } from 'next-themes';
import { afterEach, describe, expect, it, vi } from 'vitest';

const client = (file: string) =>
  readFileSync(join(__dirname, '..', '..', 'src', 'client', file), 'utf8');

const html = document.documentElement;
const shown = () => ({ theme: html.className, colorScheme: html.style.colorScheme });

const clear = () => {
  html.removeAttribute('class');
  html.removeAttribute('style');
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  clear();
});

describe('theme-init.js', () => {
  it.each([
    ['no choice', null, 'light', 'dark'],
    ['dark', 'dark', 'light', 'dark'],
    ['light', 'light', 'dark', 'light'],
    ['system', 'system', 'dark', 'dark'],
    ['system', 'system', 'light', 'light'],
    ['blocked storage', 'blocked', 'light', 'dark'],
  ])('%s (stored: %s) on a %s computer: %s, and next-themes agrees', (_name, stored, computer, theme) => {
    // next-themes renders its own <script>, which React reports in the browser.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === `(prefers-color-scheme: ${computer})`,
      addListener: () => {},
      removeListener: () => {},
    }));
    if (stored === 'blocked') {
      vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => {
        throw new DOMException('denied', 'SecurityError');
      });
    } else if (stored) {
      localStorage.setItem('theme', stored);
    }

    new Function(client('public/theme-init.js'))();
    expect(shown()).toEqual({ theme, colorScheme: theme });

    clear();
    render(
      <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
        app
      </ThemeProvider>
    );
    expect(shown()).toEqual({ theme, colorScheme: theme });
  });

  it.each([
    ['light', 'rgb(255, 255, 255)'],
    ['dark', 'rgb(0, 0, 0)'],
  ])('the %s theme starts on its own page color', (theme, color) => {
    document.head.innerHTML = /<style>[\s\S]*?<\/style>/.exec(client('index.html'))?.[0] ?? '';
    html.className = theme;
    expect(getComputedStyle(document.body).backgroundColor).toBe(color);
    document.head.innerHTML = '';
  });

  it('main.tsx gives next-themes the settings this test uses', () => {
    expect(client('main.tsx')).toContain(
      '<ThemeProvider attribute="class" defaultTheme="dark" enableSystem>'
    );
  });

  it('index.html runs it before any style, and the saved colors load before the app', () => {
    const [head] = client('index.html').split('</head>');
    const order = [
      '<script src="/theme-init.js"></script>',
      '<link rel="stylesheet" href="/api/theme"',
      '<style>',
    ].map((tag) => head.indexOf(tag));
    expect(order).not.toContain(-1);
    expect(order).toEqual(order.toSorted((a, b) => a - b));
  });
});
