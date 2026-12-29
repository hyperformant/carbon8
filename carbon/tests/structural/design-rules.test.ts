import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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
