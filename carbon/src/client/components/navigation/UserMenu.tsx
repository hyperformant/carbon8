import {
  IconSelector as ChevronsUpDown,
  IconLogout as LogOut,
  IconMoon as Moon,
  IconSettings as Settings,
  IconShield as Shield,
  IconSun as Sun,
  IconX as X,
} from '@tabler/icons-react';
import { useTheme } from 'next-themes';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn, getUserInitials } from '@/lib/utils';
import { IconName, PHONE_SPACING } from './NavigationLink';
import type { MenuButtonProps } from './OrganizationSwitcher';

export interface UserMenuProps {
  name?: string | null;
  email?: string;
  image?: string | null;
  isSuperAdmin: boolean;
  onSignOut: () => void;
}

/**
 * The place of the profile icon in a phone's floating bar. It is as large as the
 * organization button. On a narrow phone it takes less room than that, so that the links fit.
 */
export const PHONE_PROFILE = 'tap-area size-10 max-[24rem]:-m-0.75';

/** The button that closes an open menu of that bar. It lies exactly on the profile icon. */
export const CROSS = cn(
  PHONE_PROFILE,
  'relative flex shrink-0 cursor-pointer items-center justify-center rounded-full border border-border-strong [&_svg]:size-5.25'
);

interface Props extends UserMenuProps, MenuButtonProps {
  /** Closes the open menu of the bar. Shows the cross in place of the profile icon. */
  cross?: () => void;
}

/** The account that is signed in. Its menu has the theme, the settings and Sign out. */
export function UserMenu({
  name,
  email,
  image,
  isSuperAdmin,
  onSignOut,
  icon = false,
  cross,
  align,
  open,
  onOpenChange,
  className,
  ...beside
}: Props) {
  const { t } = useTranslation();
  const { resolvedTheme, setTheme } = useTheme();
  const displayName = name || t('navigation.user');
  const label = t('navigation.account', { name: name || email || displayName });
  // A press on the cross closes the open menu when it starts, so it ends on the profile
  // icon. It must not open the account there.
  const startedOnCross = useRef(false);

  const avatar = (
    <Avatar size="sm" className={cn(icon && 'data-[size=sm]:size-full')}>
      {image && <AvatarImage src={image} alt="" />}
      <AvatarFallback>{getUserInitials({ name, email })}</AvatarFallback>
    </Avatar>
  );

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(opens, details) => {
        if (opens && (cross || startedOnCross.current)) {
          details.cancel();
          cross?.();
        } else onOpenChange?.(opens);
        startedOnCross.current = false;
      }}
    >
      <IconName name={label} disabled={!icon || !!cross} {...beside}>
        <DropdownMenuTrigger
          onPointerDownCapture={() => {
            startedOnCross.current = !!cross;
          }}
          aria-label={cross ? t('navigation.closeMenu') : icon ? label : undefined}
          {...(cross && { 'aria-expanded': true })}
          className={cn(
            'relative flex cursor-pointer items-center text-left text-sm transition-colors focus-visible:-outline-offset-2',
            icon
              ? 'justify-center'
              : 'rounded-md hover:bg-accent-strong aria-expanded:bg-accent-strong',
            className,
            cross && CROSS
          )}
        >
          {cross ? <X aria-hidden="true" /> : avatar}
          {!icon && (
            <>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{displayName}</span>
                <span className="truncate text-xs text-muted-foreground">{email}</span>
              </span>
              <ChevronsUpDown
                aria-hidden="true"
                className="size-4 shrink-0 text-muted-foreground"
              />
            </>
          )}
        </DropdownMenuTrigger>
      </IconName>
      <DropdownMenuContent
        align={align}
        className={cn(PHONE_SPACING, 'min-w-[min(14rem,var(--available-width))]')}
        {...beside}
      >
        <div className="flex items-start justify-between gap-2 py-2 pr-1.5 pl-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{displayName}</p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </div>
          <DropdownMenuItem
            closeOnClick={false}
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            className="size-9 shrink-0 justify-center p-0 pointer-coarse:size-11"
          >
            <Sun
              aria-hidden="true"
              className="absolute size-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0"
            />
            <Moon
              aria-hidden="true"
              className="absolute size-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100"
            />
            <span className="sr-only">{t('common.toggleTheme')}</span>
          </DropdownMenuItem>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLinkItem render={<Link to="/settings/profile" />}>
          <Settings aria-hidden="true" />
          {t('common.settings')}
        </DropdownMenuLinkItem>
        {isSuperAdmin && (
          <DropdownMenuLinkItem render={<Link to="/admin/dashboard" />}>
            <Shield aria-hidden="true" />
            {t('sidebar.superAdmin')}
          </DropdownMenuLinkItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onSignOut}>
          <LogOut aria-hidden="true" />
          {t('common.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
