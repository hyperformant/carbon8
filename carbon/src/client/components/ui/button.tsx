import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const buttonVariants = cva(
  "cursor-pointer relative tap-area rounded-md border text-sm leading-none font-medium aria-invalid:border-destructive [&_svg:not([class*='size-'])]:size-4 inline-flex items-center justify-center whitespace-nowrap transition-colors active:border-current disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none shrink-0 [&_svg]:shrink-0 group/button select-none",
  {
    variants: {
      variant: {
        default: 'border-button-line bg-button text-button-foreground hover:bg-button-hover',
        outline:
          'border-button-outline hover:bg-accent-strong hover:text-foreground aria-expanded:bg-accent-strong aria-expanded:text-foreground',
        secondary:
          'border-button-outline hover:bg-accent-strong hover:text-foreground aria-expanded:bg-accent-strong aria-expanded:text-foreground',
        ghost:
          'border-transparent hover:bg-accent-strong hover:text-foreground aria-expanded:bg-accent-strong aria-expanded:text-foreground',
        destructive:
          'border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground',
        link: 'border-transparent text-primary underline-offset-4 hover:underline',
      },
      size: {
        default:
          'h-9 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5',
        xs: "h-6 gap-1 px-2.5 text-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3",
        sm: 'h-8 gap-1 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2',
        lg: 'h-10 gap-1.5 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3',
        icon: 'size-9',
        'icon-xs': "size-6 [&_svg:not([class*='size-'])]:size-3",
        'icon-sm': 'size-8',
        'icon-lg': 'size-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

function Button({
  className,
  variant = 'default',
  size = 'default',
  children,
  asChild = false,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  // Support Radix-style asChild: when true and children is a single React element,
  // use that element as Base UI's render prop (it becomes the root element with
  // button styles applied), and its children become the button's children.
  let resolvedRender = props.render;
  let resolvedChildren = children;
  if (asChild && React.isValidElement(children)) {
    const child = children as React.ReactElement<{
      children?: React.ReactNode;
      [key: string]: unknown;
    }>;
    const { children: innerChildren, ...childProps } = child.props;
    resolvedRender = React.createElement(child.type as string | React.ComponentType, childProps);
    resolvedChildren = innerChildren as React.ReactNode;
  }

  return (
    <ButtonPrimitive
      data-slot="button"
      // A render element (via asChild or render) is typically an <a>/<Link>,
      // not a native <button>; Base UI needs to know so it adds button
      // semantics (role, keyboard activation) instead of warning. An explicit
      // nativeButton in props still wins via the spread below.
      nativeButton={!resolvedRender}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
      render={resolvedRender}
    >
      {resolvedChildren}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
