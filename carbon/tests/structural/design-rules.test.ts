import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Rules of the design whose loss nobody sees at a glance: they show with a
// keyboard, on a touch screen, or with a color an owner picked. Whether every
// such color can be read is in tests/unit/shared/theme.test.ts.

const read = (file: string) =>
  readFileSync(join(import.meta.dirname, '../../src/client', file), 'utf8');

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

  it('the text and buttons on a notification read on its color', () => {
    const source = read('components/NotificationDrawer.tsx');
    const fills = [...source.matchAll(/["'][^"'\n]*\bbg-([a-z-]+)[^"'\n]*["']/g)];
    expect(fills.length).toBeGreaterThan(0);
    for (const [classes, fill] of fills) expect(classes).toContain(`text-${fill}-foreground`);
    expect(source).toContain('filled-bar');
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
