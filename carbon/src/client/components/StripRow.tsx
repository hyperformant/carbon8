import type { TablerIcon } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface StripRowProps {
  icon: TablerIcon;
  /** The color of the icon, if it is not the text's. */
  iconColor?: string;
  /** The color of the bar, with the text color that reads on it. */
  className: string;
  /** The text. It grows, so the buttons stand at the right. */
  children: ReactNode;
  buttons: ReactNode;
}

/** One bar of TopStrip. Every bar is one of these, so their icons, texts and buttons line up. */
export function StripRow({ icon: Icon, iconColor, className, children, buttons }: StripRowProps) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm',
        className
      )}
    >
      <Icon aria-hidden="true" className={cn('size-4 shrink-0', iconColor)} />
      {children}
      <div className="ml-auto flex min-h-8 flex-wrap items-center justify-end gap-1 pointer-coarse:gap-2">
        {buttons}
      </div>
    </div>
  );
}
