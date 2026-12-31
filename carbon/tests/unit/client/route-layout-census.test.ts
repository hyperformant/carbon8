import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hasExplicitLayout, layoutVariantForPath } from '@/lib/route-layout';

// Family-sweep guard: every route that renders inside the sidebar shell shares
// the ContentSkeleton Suspense fallback, so each must have an explicit width in
// route-layout.ts — otherwise its loading skeleton falls back to `default` and
// mismatches the page. This test reads App.tsx so a newly added sidebar page
// fails here until it's mapped. PageHeader takes its width from the same map, so
// a page whose ContentPanel has another width would have a title beside its content.

const appSource = readFileSync(resolve(process.cwd(), 'src/client/App.tsx'), 'utf8');

const SIDEBAR_ROOTS = [
  '/dashboard',
  '/ui-components',
  '/charts',
  '/settings',
  '/organizations',
  '/admin',
];

function isSidebarPath(path: string): boolean {
  return SIDEBAR_ROOTS.some((root) => path === root || path.startsWith(`${root}/`));
}

// `<Route path="X" element={<Component ...` — skip redirect routes (Navigate),
// which render no ContentPanel.
function sidebarPages(): Array<{ path: string; component: string }> {
  const out: Array<{ path: string; component: string }> = [];
  for (const m of appSource.matchAll(/<Route\s+path="([^"]+)"\s+element=\{<(\w+)/g)) {
    const [, path, component] = m;
    if (component === 'Navigate') continue;
    if (isSidebarPath(path)) out.push({ path, component });
  }
  return out;
}

/** The widths of a page's ContentPanels, from its source. */
function panelVariants(component: string): string[] {
  const file = appSource.match(
    new RegExp(`const ${component} = lazy\\(\\(\\) => import\\('\\./([^']+)'\\)\\)`)
  )?.[1];
  const page = readFileSync(resolve(process.cwd(), `src/client/${file}.tsx`), 'utf8');
  return [...page.matchAll(/<ContentPanel(?:\s+variant="(\w+)")?/g)].map((m) => m[1] ?? 'default');
}

describe('route-layout census', () => {
  it('locates the sidebar page routes in App.tsx', () => {
    // Guards against a regex that silently matches nothing (which would make the
    // coverage assertion below vacuously pass).
    expect(sidebarPages().length).toBeGreaterThanOrEqual(10);
  });

  it('gives every sidebar page route an explicit width mapping', () => {
    const missing = sidebarPages().filter(({ path }) => !hasExplicitLayout(path));
    expect(missing).toEqual([]);
  });

  it('gives every page the width of its route', () => {
    const pages = sidebarPages().map((page) => ({
      ...page,
      variants: panelVariants(page.component),
    }));
    // Logs fills the height of the window and has no ContentPanel.
    expect(pages.filter((p) => p.variants.length === 0).map((p) => p.path)).toEqual([
      '/admin/logs',
    ]);
    const different = pages.filter(({ path, variants }) =>
      variants.some((variant) => variant !== layoutVariantForPath(path))
    );
    expect(different).toEqual([]);
  });
});
