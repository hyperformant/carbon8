import type { LayoutVariant } from '@/components/ContentPanel';

/**
 * The width of every page in the signed-in layout, by its path. PageHeader takes
 * its width from here, so the title lines up with the content. So does
 * ContentSkeleton, which shows before the page's own code has loaded.
 *
 * KEEP IN SYNC with each page's `<ContentPanel variant>`: the census test
 * (tests/unit/client/route-layout-census.test.ts) fails if they differ, or if a
 * page in App.tsx has no entry.
 *
 * The first match wins: an entry matches its own path and everything below it,
 * so a longer path comes before a shorter one.
 */
const ROUTE_VARIANTS: Array<readonly [string, LayoutVariant]> = [
  ['/dashboard', 'full'],
  ['/ui-components', 'full'],
  ['/charts', 'full'],
  ['/settings', 'narrow'],
  ['/organizations', 'default'],
  ['/admin/dashboard', 'full'],
  ['/admin/organizations', 'full'],
  ['/admin/users', 'full'],
  ['/admin/notifications', 'full'],
  ['/admin/logs', 'full'],
  ['/admin/infrastructure', 'default'],
  ['/admin/theme', 'wide'],
  ['/admin/jobs', 'default'],
  ['/admin/security-events', 'full'],
  ['/admin/crawlers', 'full'],
  ['/admin/contact', 'default'],
  ['/admin/newsletter', 'default'],
  ['/admin/settings', 'default'],
];

function matchEntry(pathname: string): LayoutVariant | undefined {
  const hit = ROUTE_VARIANTS.find(
    ([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
  return hit?.[1];
}

/** Content width variant for a route, defaulting to `default` when unmapped. */
export function layoutVariantForPath(pathname: string): LayoutVariant {
  return matchEntry(pathname) ?? 'default';
}

/** Whether a route has an explicit width mapping (vs. the fallback). */
export function hasExplicitLayout(pathname: string): boolean {
  return matchEntry(pathname) !== undefined;
}
