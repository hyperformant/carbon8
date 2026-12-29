import { IconChevronLeft as ChevronLeft } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { maxWidthClasses, variantToWidth } from '@/components/ContentPanel';
import { SEO } from '@/components/SEO';
import { layoutVariantForPath } from '@/lib/route-layout';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  title: string;
  description?: ReactNode;
  /** The page this one belongs under. */
  back?: { to: string; label: string };
  /** The page's own buttons, on the right. */
  actions?: ReactNode;
  /** Under the title: a page's tabs. */
  children?: ReactNode;
}

/**
 * The top of every signed-in page: its name (also the browser tab's), one
 * line about it, and its actions. It lines up with the page's ContentPanel
 * because both take their width from the route (lib/route-layout.ts).
 */
export function PageHeader({ title, description, back, actions, children }: PageHeaderProps) {
  const { pathname } = useLocation();

  return (
    <header className="px-4 pt-6 md:px-8 md:pt-10">
      <SEO title={title} />
      <div
        className={cn('mx-auto', maxWidthClasses[variantToWidth[layoutVariantForPath(pathname)]])}
      >
        {back && (
          <Link
            to={back.to}
            className="-ml-1 mb-3 inline-flex items-center gap-1 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            {back.label}
          </Link>
        )}
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
          <div className="min-w-0 space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight break-words">{title}</h1>
            {description && (
              <div className="max-w-prose text-sm text-muted-foreground">{description}</div>
            )}
          </div>
          {actions}
        </div>
        {children}
      </div>
    </header>
  );
}
