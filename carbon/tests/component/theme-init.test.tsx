/**
 * public/theme-init.js sets light or dark before the first paint, and
 * next-themes sets it again once the app runs. Where the two differ, a page
 * changes color while it loads, so this runs both. It also marks the pages that
 * are gray in the light theme, as their own `data-app` does later.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import { ThemeProvider } from 'next-themes';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasExplicitLayout } from '@/lib/route-layout';
import NotFound from '@/pages/NotFound';

const client = (file: string) =>
  readFileSync(join(__dirname, '..', '..', 'src', 'client', file), 'utf8');

const html = document.documentElement;
const shown = () => ({ theme: html.className, colorScheme: html.style.colorScheme });

const run = () => new Function(client('public/theme-init.js'))();

const clear = () => {
  document.head.removeAttribute('data-app');
  html.removeAttribute('class');
  html.removeAttribute('style');
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  history.replaceState(null, '', '/');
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

    run();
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
    ['light', '/pricing', 'rgb(255, 255, 255)'],
    ['light', '/dashboard', 'rgb(233, 238, 238)'],
    ['dark', '/pricing', 'rgb(0, 0, 0)'],
    ['dark', '/dashboard', 'rgb(0, 0, 0)'],
  ])('the %s theme starts %s on its own page color', (theme, path, color) => {
    document.head.innerHTML = /<style>[\s\S]*?<\/style>/.exec(client('index.html'))?.[0] ?? '';
    localStorage.setItem('theme', theme);
    history.replaceState(null, '', path);
    run();
    expect(getComputedStyle(document.body).backgroundColor).toBe(color);
    document.head.innerHTML = '';
  });

  it('knows every signed-in page, onboarding and the way in from Google, and no other', () => {
    const paths = [...client('App.tsx').matchAll(/<Route\s+path="(\/[^"]*)"/g)].map((m) => m[1]);
    expect(paths.length).toBeGreaterThan(30);
    const wrong = paths.filter((path) => {
      history.replaceState(null, '', path);
      run();
      const app =
        ['/onboarding', '/admin', '/auth/callback'].includes(path) || hasExplicitLayout(path);
      return document.head.hasAttribute('data-app') !== app;
    });
    expect(wrong).toEqual([]);
  });

  it.each([
    ['/Dashboard', true], // As the router, which does not look at capitals.
    ['/admin/users/', true],
    ['/docs/settings', false],
    ['/settings-guide', false],
  ])('%s is a signed-in page: %s', (path, app) => {
    history.replaceState(null, '', path);
    run();
    expect(document.head.hasAttribute('data-app')).toBe(app);
  });

  it('ScrollToTarget takes the mark off before the next page is painted', () => {
    expect(client('components/ScrollToTarget.tsx')).toMatch(
      /useLayoutEffect\(\(\) => \{\s*if \(key !== opened\) document\.head\.removeAttribute\('data-app'\);\s*\}, \[key, opened\]\);/
    );
  });

  it('"not found" is a page to read at every address', () => {
    document.head.setAttribute('data-app', '');
    render(<NotFound />, { wrapper: MemoryRouter });
    expect(document.head.hasAttribute('data-app')).toBe(false);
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
