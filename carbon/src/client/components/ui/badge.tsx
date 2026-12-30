import { mergeProps } from '@base-ui/react/merge-props';
import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'h-4.5 gap-1 rounded-4xl border px-[7px] text-xs font-medium has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&>svg]:size-3! inline-flex items-center justify-center w-fit whitespace-nowrap shrink-0 [&>svg]:pointer-events-none aria-invalid:border-destructive transition-colors overflow-hidden group/badge',
  {
    variants: {
      variant: {
        default: 'border-current text-primary [a]:hover:bg-accent',
        secondary: 'border-border-strong text-foreground [a]:hover:bg-accent',
        outline: 'border-border-strong text-foreground [a]:hover:bg-accent',
        success: 'border-current text-success [a]:hover:bg-accent',
        warning: 'border-current text-warning [a]:hover:bg-accent',
        destructive: 'border-current text-destructive [a]:hover:bg-accent',
        ghost: 'border-transparent hover:bg-accent',
        // On a panel only: a label there is filled, on the page it is an outline.
        filled: 'border-transparent bg-(--panel-label) text-foreground',
        link: 'border-transparent text-primary underline-offset-4 hover:underline',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

function Badge({
  className,
  variant = 'default',
  render,
  ...props
}: useRender.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: 'span',
    props: mergeProps<'span'>(
      {
        className: cn(badgeVariants({ className, variant })),
      },
      props
    ),
    render,
    state: {
      slot: 'badge',
      variant,
    },
  });
}

export { Badge, badgeVariants };
