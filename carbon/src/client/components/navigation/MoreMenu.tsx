import { IconChevronDown as ChevronDown, IconDots as Dots } from '@tabler/icons-react';
import { type ComponentProps, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { isCurrent, type NavLink } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { type Beside, closeOnLink, IconName, NavigationLink } from './NavigationLink';

interface MoreProps {
  /** The links that do not fit in the bar. */
  links: NavLink[];
  current: string;
  show?: 'both' | 'icon' | 'name';
}

/** After the links of a bar: opens the ones that do not fit. Marked when the page is one of them. */
export function MoreButton({
  links,
  current,
  show = 'name',
  className,
  ...props
}: MoreProps & ComponentProps<'button'>) {
  const { t } = useTranslation();
  const here = links.some((link) => isCurrent(link, current));

  return (
    <button
      type="button"
      aria-current={here || undefined}
      className={cn(
        'group relative flex cursor-pointer items-center rounded-md border border-transparent text-sm whitespace-nowrap transition-colors hover:bg-accent-strong focus-visible:-outline-offset-2',
        here && 'panel-brand',
        className
      )}
      {...props}
    >
      {show !== 'name' && <Dots aria-hidden="true" />}
      <span className={cn(show === 'icon' && 'sr-only')}>{t('navigation.more')}</span>
      {show === 'name' && (
        <ChevronDown
          aria-hidden="true"
          className="size-4 transition-transform group-aria-expanded:rotate-180"
        />
      )}
    </button>
  );
}

/** More on a wide screen: a list beside the bar. */
export function MoreMenu({
  links,
  current,
  show,
  className,
  ...beside
}: MoreProps & Beside & { className?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open && links.length > 0} onOpenChange={setOpen}>
      <IconName name={t('navigation.more')} disabled={show !== 'icon' || open} {...beside}>
        <PopoverTrigger
          render={<MoreButton links={links} current={current} show={show} className={className} />}
        />
      </IconName>
      <PopoverContent
        align="end"
        aria-label={t('navigation.more')}
        data-lenis-prevent
        onClick={closeOnLink(() => setOpen(false))}
        className="max-h-(--available-height) w-56.5 gap-0 overflow-y-auto p-1.75"
        {...beside}
      >
        <ul className="flex flex-col gap-px">
          {links.map((link) => (
            <li key={link.to}>
              <NavigationLink
                link={link}
                current={current}
                className="h-10 gap-3 px-3 font-medium pointer-coarse:h-11 [&_svg:first-child]:size-4.5"
              />
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
