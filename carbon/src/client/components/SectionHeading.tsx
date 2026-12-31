import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import logoIcon from '../assets/logo-icon.svg';

const SIZES = {
  /** A section of /carbon8. */
  landing: { box: 'max-w-2xl', title: 'text-3xl md:text-5xl', text: 'mt-4 text-lg' },
  /** The last section of /carbon8. */
  closing: { box: 'max-w-2xl', title: 'text-3xl md:text-4xl', text: 'mt-4 text-lg' },
  /** A section of the home page. */
  home: {
    box: 'max-w-[35.5rem]',
    title: 'text-[2rem] leading-tight lg:text-[2.78rem]',
    text: 'mx-auto mt-4 max-w-[33.5rem] font-medium lg:mt-8 lg:text-xl',
  },
};

interface SectionHeadingProps {
  size?: keyof typeof SIZES;
  /** The logo mark above the title: teal on the page and on deep teal, else black. */
  mark?: 'teal' | 'black';
  /** A few words above the title instead of the mark. */
  eyebrow?: string;
  title: string;
  /** The second part of the title, in Primary. */
  highlight?: string;
  /** A sentence below the title. */
  children?: ReactNode;
  className?: string;
}

/** The centered heading of a section on a marketing page. */
export function SectionHeading({
  size = 'landing',
  mark,
  eyebrow,
  title,
  highlight,
  children,
  className,
}: SectionHeadingProps) {
  const sizes = SIZES[size];
  return (
    <div className={cn('mx-auto text-center', sizes.box, className)}>
      {mark && (
        <img
          src={logoIcon}
          alt=""
          className={cn('mx-auto mb-7 w-12.5', mark === 'black' && 'opacity-92 brightness-0')}
        />
      )}
      {eyebrow && (
        <p className="mb-3 font-semibold text-muted-foreground text-sm uppercase tracking-[0.12em]">
          {eyebrow}
        </p>
      )}
      <h2 className={cn('tracking-[-0.035em]', sizes.title)}>
        {title} {highlight && <span className="text-primary">{highlight}</span>}
      </h2>
      {children && (
        <p className={cn('text-balance text-muted-foreground lg:text-pretty', sizes.text)}>
          {children}
        </p>
      )}
    </div>
  );
}
