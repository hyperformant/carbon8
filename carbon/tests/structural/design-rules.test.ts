import { globSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Rules of the design whose loss nobody sees at a glance: they show with a
// keyboard, on a touch screen, or with a color an owner picked. Whether every
// such color can be read is in tests/unit/shared/theme.test.ts.

const CLIENT = join(import.meta.dirname, '../../src/client');
const read = (file: string) => readFileSync(join(CLIENT, file), 'utf8');

const CONTROLS = ['button', 'checkbox', 'input', 'radio-group', 'slider', 'switch', 'tabs', 'textarea', 'toggle'];

describe('design rules', () => {
  it('gives everything one focus ring', () => {
    expect(read('index.css')).toMatch(
      /@layer base \{[^@]*(@apply[^@]*)*:focus-visible \{\s*outline: 2px solid var\(--ring\);/
    );
  });

  it.each(CONTROLS)('%s keeps that ring and is large enough for a finger', (control) => {
    const source = read(`components/ui/${control}.tsx`);
    expect(source).not.toMatch(/outline-(none|hidden)/);
    expect(source).toMatch(/tap-area|pointer-coarse:/);
  });

  it.each([
    'components/layouts/AppLayout.tsx',
    'components/auth/AuthCardLayout.tsx',
    'pages/Onboarding.tsx',
    'pages/AuthCallback.tsx',
  ])('%s has the size, lines and second text of the app', (file) => {
    expect(read(file)).toContain('data-app');
  });

  it('sign-in is marked as such, which keeps its page white, and fills the window below a notice', () => {
    const page = read('components/auth/AuthCardLayout.tsx').match(/<div data-app[^>]*>/)?.[0];
    expect(page).toContain('data-app="sign-in"');
    expect(page).toContain('min-h-[calc(100svh-var(--top-strip-h))]');
  });

  // An app page is gray or black. What has no fill of its own there shows it through.
  it.each([
    ['components/ui/card.tsx', 'border-card-line', 'bg-card'],
    ['components/ui/alert.tsx', 'border', 'bg-card'],
    ['components/admin/DockerLogs.tsx', 'border-card-line', 'bg-card'],
    ['pages/Dashboard.tsx', 'border-card-line', 'bg-card'],
    ['pages/UIComponents.tsx', 'border-card-line', 'bg-card'],
    ['components/ContentSkeleton.tsx', 'w-full', 'bg-card'],
    ['components/ui/input.tsx', 'border-input', 'bg-field'],
    ['components/ui/textarea.tsx', 'border-input', 'bg-field'],
    ['components/ui/select.tsx', 'border-input', 'bg-field'],
    ['components/ui/input-group.tsx', 'border-input', 'bg-field'],
    ['components/ui/input-otp.tsx', 'border-input', 'bg-field'],
    ['components/ui/sidebar.tsx', 'h-full', 'bg-sidebar'],
    ['components/ui/sidebar.tsx', 'border-sidebar-border', 'bg-sidebar'],
    ['components/navigation/TopBar.tsx', 'border-b', 'bg-sidebar'],
    ['components/navigation/PhoneMenu.tsx', 'border-b', 'bg-sidebar'],
    ['components/navigation/PhoneMenu.tsx', 'gap-4', 'bg-sidebar'],
  ])('%s is filled on an app page: %s with %s', (file, line, fill) => {
    const boxes = [...read(file).matchAll(/["'][^"'\n]*["']/g)].map(([text]) => text.split(/["' ]/));
    expect(boxes.some((classes) => classes.includes(line) && classes.includes(fill))).toBe(true);
  });

  it.each(['checkbox', 'radio-group', 'switch'])('%s is filled only when it is on', (control) => {
    const [own] = read(`components/ui/${control}.tsx`).match(/'border-input[^']*'/) ?? [''];
    expect(own.split(' ').filter((name) => /(^|:)bg-/.test(name.replace(/'/g, '')))).toEqual([
      'data-checked:bg-primary',
    ]);
  });

  it('a card has its line back on paper, where a browser leaves the fills out', () => {
    expect(read('index.css')).toMatch(
      /@media print \{\s*html:has\(\[data-app\]\) \{\s*--card-line: rgb\(0 0 0 \/ 0\.2\);/
    );
  });

  it('in ui/ only what covers a line has the color of the page: a menu, a dialog and a toast do not', () => {
    const files = globSync('components/ui/*.tsx', { cwd: CLIENT });
    expect(files.length).toBeGreaterThan(40);
    const inPageColor = files.filter((file) => /\bbg-background\b|var\(--background\)/.test(read(file)));
    // Faces that overlap, the word on a separator, and the page beside the sidebar.
    expect(inPageColor.map((file) => basename(file)).sort()).toEqual([
      'avatar.tsx',
      'field.tsx',
      'sidebar.tsx',
    ]);
    // Under the mouse a field keeps its fill. A see-through one would show the card.
    expect(files.filter((file) => /bg-field[^"'\n]*hover:bg-accent/.test(read(file)))).toEqual([]);
  });

  it.each(['button', 'toggle'])('a %s under the mouse has the stronger fill, not the one of a row', (control) => {
    const fills = read(`components/ui/${control}.tsx`).match(/\bbg-accent[a-z-]*/g) ?? [];
    expect([...new Set(fills)]).toEqual(['bg-accent-strong']);
  });

  it('a card or a menu gives what lies on it its own color, unless it is a panel', () => {
    expect(read('index.css')).toMatch(
      /:where\(:is\(html:has\(\[data-app\]\), \.app-window\) :is\(\.bg-card, \.bg-popover\)\) \{\s*--background: var\(--card\);/
    );
  });

  // From 768px on the navigation can be beside a page and takes 240px of the window. So
  // columns that start at `md:` start where the page has less room than just below it.
  it.each(globSync('pages/{admin/*,settings/*,organizations/*,Dashboard,Charts,UIComponents}.tsx', { cwd: CLIENT }))(
    '%s: its columns follow the room it has (`@container`), not the window',
    (file) => {
      expect(read(file)).not.toMatch(/\bmd:(grid-cols-|flex-row|columns-)/);
    }
  );

  it('a notification is not filled with a status color, which is too loud across every page', () => {
    const fill = /\bbg-(destructive|warning|success|info|button|primary|panel)/;
    expect(read('components/NotificationDrawer.tsx')).not.toMatch(fill);
  });

  it('a chosen color is not marked like the focus ring, which would not show on it', () => {
    expect(read('pages/admin/Theme.tsx')).not.toContain('outline-primary');
  });

  it.each([
    'components/NotificationDrawer.tsx',
    'components/ImpersonationBanner.tsx',
  ])('%s is a StripRow, so the bars at the top line up', (file) => {
    expect(read(file)).toContain('<StripRow');
  });
});
