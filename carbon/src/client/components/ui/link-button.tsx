import type { VariantProps } from 'class-variance-authority';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { isOwnPage } from '@/lib/utils';
import { buttonVariants } from './button';

export interface LinkButtonProps extends VariantProps<typeof buttonVariants> {
  href: string;
  children: ReactNode;
  icon?: ReactNode;
  iconRight?: ReactNode;
}

/** A link that looks like a button. Not a `Button`, which a screen reader calls a button. */
export function LinkButton({
  href,
  children,
  variant,
  icon,
  iconRight,
  size = 'lg',
}: LinkButtonProps) {
  const className = buttonVariants({ variant, size });
  const content = (
    <>
      {icon}
      {children}
      {iconRight}
    </>
  );
  return isOwnPage(href) ? (
    <Link to={href} className={className}>
      {content}
    </Link>
  ) : (
    <a href={href} className={className}>
      {content}
    </a>
  );
}
