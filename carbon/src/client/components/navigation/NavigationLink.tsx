import { IconExternalLink as ExternalLink } from '@tabler/icons-react';
import { useTheme } from 'next-themes';
import type { ComponentProps, MouseEvent, ReactElement } from 'react';
import { Link } from 'react-router';
import { Logo, PROJECT_DISPLAY_NAME, WordmarkText } from '@/components/Logo';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { isCurrent, type NavLink } from '@/lib/navigation';
import { cn } from '@/lib/utils';

/** On which side of a button its tooltip or its menu opens, and how far from it. */
export type Beside = Pick<ComponentProps<typeof TooltipContent>, 'side' | 'sideOffset'>;

/** Starts 6px beside the bar (its height, or its width at the left), whatever the button's size. */
export function besideBar(side: 'top' | 'right' | 'bottom', bar: number): Beside {
  return {
    side,
    sideOffset: ({ anchor }) => (bar - (side === 'right' ? anchor.width : anchor.height)) / 2 + 6,
  };
}

/**
 * For a bar or a menu on a phone. Larger text makes the spaces and the icons larger too,
 * and there is no room for that: from 360px on they grow with the window at most.
 */
export const PHONE_SPACING = '[--spacing:min(0.25rem,max(4px,1.111vw))]';

/** For a list of links on a phone: two beside each other, or one where that cuts off names. */
export const PHONE_COLUMNS =
  'grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(9.5rem,40%)),1fr))]';

interface IconNameProps extends Beside {
  name: string;
  /** Where the name is on the page already. */
  disabled?: boolean;
  children: ReactElement;
}

/** The name of an icon, beside it on hover and on keyboard focus. */
export function IconName({ name, disabled, children, ...beside }: IconNameProps) {
  return (
    <Tooltip disabled={disabled}>
      <TooltipTrigger render={children} />
      <TooltipContent {...beside}>{name}</TooltipContent>
    </Tooltip>
  );
}

interface NavigationLinkProps extends Beside {
  link: NavLink;
  /** The path of the page on screen. */
  current: string;
  show?: 'both' | 'icon' | 'name';
  className?: string;
}

/** A link of the navigation. Every position uses this one and gives it its size. */
export function NavigationLink({
  link,
  current,
  show = 'both',
  className,
  ...beside
}: NavigationLinkProps) {
  const { to, label, tooltip = label, icon: Icon, external, prefetch } = link;
  const here = isCurrent(link, current);
  const props = {
    'aria-current': here ? ('page' as const) : undefined,
    onMouseEnter: prefetch,
    onFocus: prefetch,
    className: cn(
      'relative flex items-center rounded-md border border-transparent text-sm whitespace-nowrap transition-colors hover:bg-accent-strong focus-visible:-outline-offset-2',
      here && 'panel-brand font-medium',
      className
    ),
    children: (
      <>
        {show !== 'name' && <Icon aria-hidden="true" className="size-4 shrink-0" />}
        <span className={show === 'icon' ? 'sr-only' : 'truncate'}>{label}</span>
        {external && show === 'both' && (
          <ExternalLink
            aria-hidden="true"
            className="ml-auto size-4 shrink-0 text-muted-foreground"
          />
        )}
      </>
    ),
  };

  return (
    <IconName name={tooltip} disabled={show !== 'icon'} {...beside}>
      {external ? (
        <a href={to} target="_blank" rel="noopener noreferrer" {...props} />
      ) : (
        <Link to={to} {...props} />
      )}
    </IconName>
  );
}

interface LogoLinkProps extends Beside {
  /** Without the name of the app next to it. */
  icon?: boolean;
  /** On `panel-contrast`, which is light in the dark theme and dark in the light one. */
  onContrast?: boolean;
  /** In a bar that shows and hides its names: the logo does that, and is no link. */
  toggle?: { name: string; onToggle: () => void };
  className?: string;
}

/** The logo of the app, which goes to the dashboard. */
export function LogoLink({
  icon = false,
  onContrast = false,
  toggle,
  className,
  ...beside
}: LogoLinkProps) {
  const dark = useTheme().resolvedTheme === 'dark';
  const look = cn('relative flex shrink-0 items-center gap-2 rounded-sm', className);
  const logo = (
    <>
      <Logo size="sm" />
      {!icon && <WordmarkText size="sm" forceTheme={dark === onContrast ? 'light' : 'dark'} />}
    </>
  );

  return (
    <IconName name={toggle?.name ?? PROJECT_DISPLAY_NAME} disabled={!icon} {...beside}>
      {toggle ? (
        <button
          type="button"
          aria-label={`${PROJECT_DISPLAY_NAME}: ${toggle.name}`}
          onClick={toggle.onToggle}
          className={cn(look, 'cursor-pointer')}
        >
          {logo}
        </button>
      ) : (
        <Link to="/dashboard" aria-label={icon ? PROJECT_DISPLAY_NAME : undefined} className={look}>
          {logo}
        </Link>
      )}
    </IconName>
  );
}

/** For the element around the links of a menu: a click on any of them closes it. */
export function closeOnLink(close: () => void) {
  return (event: MouseEvent) => {
    if ((event.target as Element).closest('a')) close();
  };
}
