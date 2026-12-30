import { IconLayoutSidebar as PanelLeft, IconX as X } from '@tabler/icons-react';
import { type ReactElement, type Ref, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { backLink } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import type { NavigationProps } from './DockedMenu';
import { MoreButton, MoreMenu } from './MoreMenu';
import {
  besideBar,
  closeOnLink,
  IconName,
  LogoLink,
  NAMES_LEAVE,
  NavigationLink,
  PHONE_COLUMNS,
  PHONE_SPACING,
} from './NavigationLink';
import { OrganizationSwitcher } from './OrganizationSwitcher';
import { CROSS, PHONE_PROFILE, UserMenu } from './UserMenu';
import { HIDDEN_ITEM, useFittingLinks } from './use-fitting-links';

/** Where the bar is. On a phone, Floating left is at the bottom. */
type Place = 'left' | 'top' | 'phone-top' | 'phone-bottom';

/**
 * A bar at the top or the bottom lies in a band in the page's color, which hides the page
 * that scrolls behind it: 14px above the bar and 14px below it. On a phone the bar is as
 * wide as the page's cards. In a wide window it is wider, and the logo and the profile
 * icon line up with the edges of the cards.
 */
const BAND = 'inset-x-0 bg-background px-[calc(var(--side)+var(--safe-x))] py-3.5';
const BAND_TOP = `${BAND} top-(--top-strip-h) rounded-b-[calc(var(--radius)*3.6)]`;

const AT: Record<Place, string> = {
  left: 'top-[calc(var(--top-strip-h)+0.875rem)] bottom-3.5 left-[calc(0.875rem+var(--safe-x))] w-18 transition-[width] duration-200 ease-out data-expanded:w-60',
  top: `${BAND_TOP} [--side:0.875rem]`,
  'phone-top': `${BAND_TOP} [--side:1rem]`,
  'phone-bottom': `${BAND} bottom-0 rounded-t-[calc(var(--radius)*3.6)] pb-[calc(0.875rem+env(safe-area-inset-bottom))] [--side:1rem]`,
};

const PHONE_CORNERS = 'rounded-[calc(var(--radius)*2.4)]';

interface Props extends NavigationProps {
  place: Place;
  /** The bar is wide, or on its way there. */
  expanded?: boolean;
  /** The names are on the page: also while the bar gets narrow. */
  names?: boolean;
  onToggle?: () => void;
}

/** The look of a bar's parts. With more than 7 links, 4 on a phone, they are closer together. */
function lookOf(place: Place, links: number, expanded: boolean, names: boolean) {
  if (place === 'left') {
    const many = links > 7;
    // Every row is placed from the left edge and as wide as the bar allows, with and without
    // names, so it changes its width with the bar and its icon stays where it is.
    const row = (narrow: string, wide: string) =>
      cn(
        'justify-start gap-3 self-start pr-2.5 transition-[width,margin,padding,color,background-color,border-color] duration-200 ease-out',
        expanded ? cn('w-full', wide) : narrow
      );
    const button = row('ml-0.75 w-[calc(100%-0.375rem)] pl-2.5', 'pl-3.25');
    return {
      // In a low window, a phone on its side, everything is closer together.
      bar: cn(
        'h-full flex-col rounded-3xl px-3 pt-5 pb-3.75 [@media(max-height:32rem)]:py-3',
        names && !expanded && NAMES_LEAVE
      ),
      logo: 'tap-area ml-2.5 max-w-[calc(100%-0.625rem)] self-start [&_img:first-child]:h-8',
      switcher: cn('tap-area mt-4.5 h-10.5 [@media(max-height:32rem)]:mt-2.5', button),
      back: cn('tap-area mt-4.5 h-10.5 [@media(max-height:32rem)]:mt-2.5', button),
      nav: 'min-h-0 w-full',
      list: cn('h-full flex-col items-stretch justify-center', many ? 'gap-0.5' : 'gap-2'),
      link: many
        ? cn(
            'tap-area h-10.75 [&_svg]:size-4.75',
            row('ml-0.5 w-[calc(100%-0.3125rem)] pl-2.75', 'pl-3.25')
          )
        : cn('h-12 [&_svg]:size-5.25', row('w-full pl-3', 'pl-3')),
      // As high as a link, and as far from the profile icon as the links are from each other.
      // A low window needs that room for links.
      toggle: cn(
        'self-start [@media(max-height:32rem)]:mb-1.5 [@media(max-height:32rem)]:ml-1.5 [@media(max-height:32rem)]:size-9',
        many
          ? 'tap-area mb-0.5 ml-[0.15625rem] size-10.75 [&_svg]:size-4.75'
          : 'mb-2 size-12 [&_svg]:size-5.25'
      ),
      profile: cn(
        // As large as the organization button. With names the picture is smaller, around the same
        // center, and it grows while the bar gets narrow.
        'tap-area h-10.5 self-start transition-[width,margin,padding,color,background-color] duration-200 ease-out [@media(max-height:32rem)]:h-9 [&_[data-slot=avatar]]:transition-[width,height] [&_[data-slot=avatar]]:duration-200 [&_[data-slot=avatar]]:ease-out',
        names && 'gap-2.5',
        expanded
          ? 'w-full pr-2.5 pl-2.25 [&_[data-slot=avatar]]:size-7.5 [@media(max-height:32rem)]:pl-2.5 [@media(max-height:32rem)]:[&_[data-slot=avatar]]:size-7'
          : 'ml-0.75 w-10.5 px-0 [&_[data-slot=avatar]]:size-10.5 [@media(max-height:32rem)]:ml-1.5 [@media(max-height:32rem)]:w-9 [@media(max-height:32rem)]:[&_[data-slot=avatar]]:size-9'
      ),
      beside: besideBar('right', expanded ? 240 : 72),
    };
  }
  if (place === 'top') {
    const many = links > 7;
    return {
      bar: 'h-16 gap-3.5 rounded-3xl px-4.5',
      logo: 'tap-area [&_img]:h-8',
      switcher: 'tap-area size-10.5',
      back: 'tap-area size-10.5',
      toggle: undefined,
      nav: 'min-w-0 pr-10.5',
      list: cn('justify-center', many ? 'gap-0.5' : 'gap-2'),
      link: many ? 'size-11.5 [&_svg]:size-5' : 'size-12 [&_svg]:size-5.25',
      profile: 'tap-area size-10.5',
      beside: besideBar('bottom', 64),
    };
  }
  const margin = links > 4 ? 'ml-1.75' : 'ml-4.75 max-[24rem]:ml-1.75';
  return {
    bar: cn(PHONE_SPACING, 'h-17 px-3.25', PHONE_CORNERS),
    // The areas for a finger on the logo and the profile icon grow away from the next one.
    logo: '[&_img]:h-7.5 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-2 pointer-coarse:after:right-0 pointer-coarse:after:-left-4.5',
    // Above the row of links, whose empty start would cover a part of its area.
    switcher: cn('tap-area z-1 size-10', margin),
    back: cn('h-11.5 w-11', margin),
    toggle: undefined,
    // With room to spare, the links are in the middle of the bar and not of what is left of it.
    // On a narrow phone they keep clear of the profile icon, which takes less room than it is large.
    nav: 'min-w-0 max-[24rem]:mr-0.75 min-[30rem]:pr-11',
    // The width keeps the links in a group, 8px apart.
    list: cn('mx-auto justify-evenly', links > 3 ? 'max-w-56' : 'max-w-42.5'),
    link: 'size-11.5 [&_svg]:size-5.25',
    profile: PHONE_PROFILE,
    beside: besideBar(place === 'phone-top' ? 'bottom' : 'top', 68),
  };
}

/**
 * Floating left and Floating top, wide and on a phone: a rounded bar with icons. The
 * links that do not fit are under More. On a phone the bar itself grows for them: a
 * sheet, exactly on the bar, holds the list and the same row of icons. While a menu of
 * the bar is open there, the cross that closes it lies on the profile icon.
 * Only Floating left has `onToggle`, which shows the names beside the icons.
 */
export function FloatingBar({
  place,
  current,
  title,
  links,
  switcher,
  account,
  expanded = false,
  names = expanded,
  onToggle,
}: Props) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState<'more' | 'organizations' | 'account' | null>(null);
  const { key } = useLocation();
  // Also when the browser's Back button leaves the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional trigger on navigation
  useEffect(() => setMenu(null), [key]);
  const { list, fits } = useFittingLinks(links, place === 'left');
  const more = useRef<HTMLUListElement>(null);

  const onPhone = place === 'phone-top' || place === 'phone-bottom';
  const count = onPhone && links.length > 4 ? Math.min(fits, 3) : fits;
  const rest = links.slice(count);
  const look = lookOf(place, links.length, expanded, names);
  const show = names ? 'both' : 'icon';
  const toggleName = t(expanded ? 'navigation.collapse' : 'navigation.expand');
  const icon = 'shrink-0 justify-center rounded-full';
  const control = (name: typeof menu) => ({
    open: menu === name,
    onOpenChange: (open: boolean) => setMenu((now) => (open ? name : now === name ? null : now)),
  });

  /** The parts of the bar. They are on the page twice while a phone's More is open. */
  const parts = (moreButton: ReactElement, last: ReactElement, ref?: Ref<HTMLUListElement>) => (
    <>
      <LogoLink icon={!names} onContrast {...look.beside} className={look.logo} />
      {switcher ? (
        <OrganizationSwitcher
          {...switcher}
          {...look.beside}
          {...(ref && control('organizations'))}
          icon={!names}
          className={cn(
            'shrink-0 rounded-[calc(var(--radius)*1.3)] border-border-strong [&_svg]:size-4.75',
            look.switcher
          )}
        />
      ) : (
        <NavigationLink
          link={backLink(t)}
          current={current}
          show={show}
          {...look.beside}
          className={cn(icon, '[&_svg]:size-4.75', look.back)}
        />
      )}
      <nav aria-label={title ?? t('navigation.main')} className={cn('flex-1', look.nav)}>
        <ul ref={ref} className={cn('relative flex', look.list)}>
          {links.map((link, index) => (
            <li key={link.to} className={cn('shrink-0', index >= count && HIDDEN_ITEM)}>
              <NavigationLink
                link={link}
                current={current}
                show={show}
                {...look.beside}
                className={cn(icon, look.link)}
              />
            </li>
          ))}
          <li className={cn('shrink-0', rest.length === 0 && HIDDEN_ITEM)}>{moreButton}</li>
        </ul>
      </nav>
      {onToggle && (
        <IconName name={toggleName} {...besideBar('right', 72)}>
          <button
            type="button"
            onClick={onToggle}
            className={cn(
              'relative flex cursor-pointer items-center border border-transparent text-muted-foreground transition-colors hover:bg-accent-strong focus-visible:-outline-offset-2',
              icon,
              look.toggle
            )}
          >
            <PanelLeft aria-hidden="true" />
            <span className="sr-only">{toggleName}</span>
          </button>
        </IconName>
      )}
      {last}
    </>
  );

  const profile = (
    <UserMenu
      {...account}
      {...look.beside}
      {...control('account')}
      icon={!names}
      cross={onPhone && menu ? () => setMenu(null) : undefined}
      align="end"
      className={cn('shrink-0 rounded-full', look.profile)}
    />
  );

  if (!onPhone) {
    return (
      <header data-expanded={expanded || undefined} className={cn('fixed z-40', AT[place])}>
        <div className={cn('panel-contrast flex items-center', look.bar)}>
          {parts(
            <MoreMenu
              links={rest}
              current={current}
              show={show}
              {...look.beside}
              className={cn(icon, look.link)}
            />,
            profile,
            list
          )}
        </div>
      </header>
    );
  }

  const atBottom = place === 'phone-bottom';
  const moreButton = (
    <MoreButton links={rest} current={current} show="icon" className={cn(icon, look.link)} />
  );
  const moreLinks = (
    <ul
      ref={more}
      className={cn(
        PHONE_SPACING,
        PHONE_COLUMNS,
        'min-h-0 overflow-y-auto overscroll-contain border-border-strong px-2 py-2.5',
        atBottom ? 'border-b' : 'border-t'
      )}
    >
      {rest.map((link) => (
        <li key={link.to} className="min-w-0">
          <NavigationLink
            link={link}
            current={current}
            className="h-12 gap-2.75 rounded-xl px-3 font-medium [&_svg:first-child]:size-4.75"
          />
        </li>
      ))}
    </ul>
  );

  return (
    <Sheet {...control('more')}>
      <header data-bottom-bar={atBottom || undefined} className={cn('fixed z-40', AT[place])}>
        <div className={cn('panel-contrast flex items-center', look.bar)}>
          {parts(
            <IconName name={t('navigation.more')} {...look.beside}>
              <SheetTrigger render={moreButton} />
            </IconName>,
            profile,
            list
          )}
        </div>
      </header>
      <SheetContent
        // No side: it grows out of the bar and does not slide in from an edge.
        data-side={undefined}
        showCloseButton={false}
        initialFocus={() => more.current?.querySelector('a')}
        onClick={closeOnLink(() => setMenu(null))}
        className={cn(
          'panel-contrast right-[calc(1rem+var(--safe-x))] left-[calc(1rem+var(--safe-x))] max-h-[calc(100dvh-var(--top-strip-h)-1.75rem)]',
          PHONE_CORNERS,
          atBottom
            ? 'bottom-[calc(0.875rem+env(safe-area-inset-bottom))]'
            : 'top-[calc(var(--top-strip-h)+0.875rem)]'
        )}
      >
        <SheetTitle className="sr-only">{t('navigation.more')}</SheetTitle>
        {atBottom && moreLinks}
        <div className={cn('flex shrink-0 items-center', look.bar)}>
          {parts(
            <SheetClose aria-expanded="true" render={moreButton} />,
            <SheetClose aria-label={t('navigation.closeMenu')} className={CROSS}>
              <X aria-hidden="true" />
            </SheetClose>
          )}
        </div>
        {!atBottom && moreLinks}
      </SheetContent>
    </Sheet>
  );
}
