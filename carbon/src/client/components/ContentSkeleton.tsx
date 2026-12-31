import { type LayoutVariant, maxWidthClasses, variantToWidth } from '@/components/ContentPanel';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

/**
 * Route-level Suspense fallback for lazy sidebar pages. It renders before the
 * page chunk loads, so it can't mirror the page's internal layout, but it does
 * match the page's *width* (via `variant`, derived from the URL in AppLayout)
 * and the PageHeader + ContentPanel padding, so content doesn't jump on load.
 */
export function ContentSkeleton({ variant = 'default' }: { variant?: LayoutVariant }) {
  const width = maxWidthClasses[variantToWidth[variant]];

  return (
    <>
      {/* Mirrors PageHeader */}
      <div className="px-4 pt-6 md:px-8 md:pt-10">
        <div className={cn('mx-auto', width)}>
          <Skeleton className="h-8 w-40 rounded-md" />
        </div>
      </div>
      {/* Mirrors ContentPanel, with two cards */}
      <div className="flex-1 px-4 py-6 md:px-8">
        <div className={cn('mx-auto space-y-6', width)}>
          <Skeleton className="h-32 w-full bg-card" />
          <Skeleton className="h-48 w-full bg-card" />
        </div>
      </div>
    </>
  );
}
