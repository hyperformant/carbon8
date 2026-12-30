import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';

import { cn } from '@/lib/utils';

// The margins of two panels collapse, so they are as far apart as a panel is from the page's side.
const PANEL = 'm-[8px] rounded-3xl border px-3.75 lg:m-[12px] lg:rounded-4xl lg:px-11.5';

const sectionVariants = cva('', {
  variants: {
    tone: {
      plain: 'px-6',
      brand: `panel-brand ${PANEL}`,
      accent: `panel-accent ${PANEL}`,
      pale: `panel-pale ${PANEL}`,
      deep: `panel-deep ${PANEL}`,
    },
  },
  defaultVariants: {
    tone: 'plain',
  },
});

/**
 * One part of a marketing page. With a tone it is a rounded panel almost as wide as the
 * page, and the panel class (index.css) colors everything on it. So nothing inside sets a
 * color of its own.
 */
function Section({
  className,
  tone,
  ...props
}: React.ComponentProps<'section'> & VariantProps<typeof sectionVariants>) {
  return (
    <section data-slot="section" className={cn(sectionVariants({ tone }), className)} {...props} />
  );
}

export { Section };
