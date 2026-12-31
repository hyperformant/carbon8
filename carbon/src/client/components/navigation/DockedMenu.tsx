import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { backLink, type NavLink } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import { LogoLink, NAMES_LEAVE, NavigationLink, PHONE_COLUMNS } from './NavigationLink';
import { OrganizationSwitcher, type OrganizationSwitcherProps } from './OrganizationSwitcher';
import { UserMenu, type UserMenuProps } from './UserMenu';

/** What the navigation holds, in every position. AppLayout collects it. */
export interface NavigationProps {
  /** The path of the page on screen. */
  current: string;
  /** Names the links of an area other than the app's own. */
  title?: string;
  links: NavLink[];
  /** Only in the app's own area. The others have a Back link in its place. */
  switcher?: OrganizationSwitcherProps;
  account: UserMenuProps;
}

interface DockedMenuProps extends NavigationProps {
  /** The button beside the logo: it collapses the sidebar, or closes the phone menu. */
  action?: ReactNode;
  /** Icons without their names. */
  collapsed?: boolean;
  /** The menu gets narrow, and its names are still there. */
  leaving?: boolean;
  /** Two links beside each other when there are more than 6. */
  columns?: boolean;
}

/**
 * The whole menu with names: in the sidebar (AppSidebar) and in both phone menus
 * (PhoneMenu). On a touch screen every row is 44px high.
 */
export function DockedMenu({
  current,
  title,
  links,
  switcher,
  account,
  action,
  collapsed = false,
  leaving = false,
  columns = false,
}: DockedMenuProps) {
  const { t } = useTranslation();
  const link = {
    current,
    show: collapsed ? ('icon' as const) : ('both' as const),
    className: collapsed
      ? 'tap-area size-8 justify-center pointer-coarse:h-11'
      : 'h-8 gap-3 px-1.75 pointer-coarse:h-11 pointer-coarse:gap-4.5 pointer-coarse:pl-3.25',
  };

  return (
    <>
      <SidebarHeader
        className={cn(
          'flex-row items-center',
          collapsed ? 'justify-center' : 'justify-between',
          leaving && NAMES_LEAVE
        )}
      >
        {!collapsed && <LogoLink className={cn('tap-area ml-1.5', leaving && 'min-w-0 shrink')} />}
        {action}
      </SidebarHeader>

      {/* As wide as the menu, so it does not cut off a focus ring or a tap area. */}
      <SidebarContent
        data-lenis-prevent
        className={cn(
          '-mx-3 overflow-x-hidden px-3 group-data-[collapsible=icon]:overflow-y-auto',
          leaving && NAMES_LEAVE
        )}
      >
        {switcher ? (
          <OrganizationSwitcher
            {...switcher}
            icon={collapsed}
            side={collapsed ? 'right' : 'bottom'}
            className={
              collapsed
                ? 'tap-area h-9 w-8 shrink-0 pointer-coarse:h-11'
                : 'h-9 shrink-0 gap-2.5 px-1.75 pointer-coarse:h-11 pointer-coarse:gap-4 pointer-coarse:pl-3.5'
            }
          />
        ) : (
          <NavigationLink link={backLink(t)} {...link} className={cn('shrink-0', link.className)} />
        )}
        <nav aria-label={title ?? t('navigation.main')}>
          {/* Without names the sidebar folds it away. */}
          {title && (
            <SidebarGroupLabel>
              <span className="truncate">{title}</span>
            </SidebarGroupLabel>
          )}
          <SidebarMenu
            className={cn(columns && links.length > 6 && [PHONE_COLUMNS, 'gap-x-1.5 gap-y-0.5'])}
          >
            {links.map((item) => (
              <SidebarMenuItem
                key={item.to}
                // Only in a window that also has room for it, so that it never hides the last link.
                className={cn(item.startsGroup && 'md:[@media(min-height:46rem)]:mt-2.5')}
              >
                <NavigationLink link={item} {...link} />
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </nav>
      </SidebarContent>

      <SidebarFooter className={cn(leaving && NAMES_LEAVE)}>
        <UserMenu
          {...account}
          icon={collapsed}
          side={collapsed ? 'right' : 'top'}
          className={cn(
            // Without names the picture is as large as a link. It grows while the menu gets narrow.
            '[&_[data-slot=avatar]]:transition-[width,height] [&_[data-slot=avatar]]:duration-200 [&_[data-slot=avatar]]:ease-out',
            collapsed
              ? 'tap-area my-1.5 size-8 rounded-full [&_[data-slot=avatar]]:size-8'
              : 'min-h-11 gap-2 pr-2 pl-1 transition-[padding,color,background-color] duration-200 ease-out pointer-coarse:gap-3.5 pointer-coarse:pl-2.5',
            leaving && 'pl-0 [&_[data-slot=avatar]]:size-8'
          )}
        />
      </SidebarFooter>
    </>
  );
}
