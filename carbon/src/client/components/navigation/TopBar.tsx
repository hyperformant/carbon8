import { useTranslation } from 'react-i18next';
import { backLink } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import type { NavigationProps } from './DockedMenu';
import { MoreMenu } from './MoreMenu';
import { besideBar, LogoLink, NavigationLink } from './NavigationLink';
import { OrganizationSwitcher } from './OrganizationSwitcher';
import { UserMenu } from './UserMenu';
import { HIDDEN_ITEM, useFittingLinks } from './use-fitting-links';

const ITEM = 'tap-area h-9 px-3 font-medium';
const BELOW = besideBar('bottom', 64);

/** Docked top on a wide screen: the names of the links that fit, the rest under More. */
export function TopBar({ current, title, links, switcher, account }: NavigationProps) {
  const { t } = useTranslation();
  const { list, fits } = useFittingLinks(links);

  return (
    <header className="sticky top-(--top-strip-h) z-40 flex h-16 shrink-0 items-center border-b bg-background px-8">
      <LogoLink className="tap-area mr-5.5" />
      {switcher ? (
        <OrganizationSwitcher
          {...switcher}
          {...BELOW}
          className="tap-area mr-3.5 h-9 max-w-56 gap-2.25 px-2.25"
        />
      ) : (
        <NavigationLink
          link={backLink(t)}
          current={current}
          className={cn(ITEM, 'mr-2.5 gap-2 pl-1.75')}
        />
      )}
      <nav aria-label={title ?? t('navigation.main')} className="min-w-0 flex-1">
        <ul ref={list} className="relative flex gap-0.5">
          {links.map((link, index) => (
            <li key={link.to} className={cn('shrink-0', index >= fits && HIDDEN_ITEM)}>
              <NavigationLink link={link} current={current} show="name" className={ITEM} />
            </li>
          ))}
          <li className={cn('shrink-0', fits >= links.length && HIDDEN_ITEM)}>
            <MoreMenu
              links={links.slice(fits)}
              current={current}
              className={cn(ITEM, 'gap-1.5 aria-expanded:border-border-strong')}
              {...BELOW}
            />
          </li>
        </ul>
      </nav>
      <UserMenu
        {...account}
        icon
        align="end"
        {...BELOW}
        className="tap-area ml-3.5 size-8.5 rounded-full focus-visible:outline-offset-2"
      />
    </header>
  );
}
