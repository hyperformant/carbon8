import type * as React from 'react';

import { cn } from '@/lib/utils';

/*
 * Feature-grid item primitive from Launch UI (MIT). Vendored under this name
 * because the template already ships an unrelated Shadcn `Item` primitive at
 * ui/item.tsx. This is the simpler icon + title + description card the Launch
 * UI "items" block composes.
 */

function FeatureItem({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="feature-item"
      className={cn('flex flex-col gap-4 sm:p-4', className)}
      {...props}
    />
  );
}

function FeatureItemTitle({ className, ...props }: React.ComponentProps<'h3'>) {
  return (
    <h3
      data-slot="feature-item-title"
      className={cn(
        'flex items-center gap-2 text-[1.05rem] leading-none tracking-[-0.01em]',
        className
      )}
      {...props}
    />
  );
}

function FeatureItemDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="feature-item-description"
      className={cn(
        'text-muted-foreground flex flex-col gap-2 text-[0.9rem] leading-normal text-balance',
        className
      )}
      {...props}
    />
  );
}

function FeatureItemIcon({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="feature-item-icon"
      className={cn('text-secondary-accent [&>svg]:size-5.25', className)}
      {...props}
    />
  );
}

export { FeatureItem, FeatureItemDescription, FeatureItemIcon, FeatureItemTitle };
