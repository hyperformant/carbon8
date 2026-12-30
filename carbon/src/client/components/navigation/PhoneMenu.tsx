import {
  IconMenu2 as MenuIcon,
  IconLayoutSidebar as PanelLeft,
  IconX as X,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { DockedMenu, type NavigationProps } from './DockedMenu';
import { closeOnLink, LogoLink, PHONE_SPACING } from './NavigationLink';

/** The edge the navigation is docked to. The menu opens from there. */
interface PhoneMenuProps extends NavigationProps {
  from: 'left' | 'top';
}

/** Docked left and Docked top on a phone: a bar with a button that opens the whole menu. */
export function PhoneMenu({ from, ...menu }: PhoneMenuProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { key } = useLocation();
  // Also when the browser's Back button leaves the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional trigger on navigation
  useEffect(() => setOpen(false), [key]);
  const top = from === 'top';

  const button = <Button variant="ghost" size="icon" className="size-11" />;
  const trigger = (
    <SheetTrigger render={button} aria-label={t('navigation.openMenu')}>
      {top ? <MenuIcon /> : <PanelLeft />}
    </SheetTrigger>
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <header
        className={cn(
          'sticky top-(--top-strip-h) z-40 flex h-14 shrink-0 items-center border-b bg-sidebar',
          top ? 'justify-between pr-2 pl-4' : 'gap-2 px-2'
        )}
      >
        {!top && trigger}
        <LogoLink className="tap-area" />
        {top && trigger}
      </header>
      <SheetContent
        side={from}
        showCloseButton={false}
        onClick={closeOnLink(() => setOpen(false))}
        className={cn(
          PHONE_SPACING,
          'gap-4 bg-sidebar p-3',
          top
            ? 'max-h-[calc(100dvh-var(--top-strip-h))] rounded-b-3xl px-[calc(0.75rem+var(--safe-x))] data-[side=top]:top-(--top-strip-h)'
            : 'h-auto pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[calc(0.75rem+var(--safe-x))] data-[side=left]:top-(--top-strip-h) data-[side=left]:h-auto'
        )}
      >
        <SheetTitle className="sr-only">{menu.title ?? t('navigation.main')}</SheetTitle>
        <DockedMenu
          {...menu}
          columns={top}
          action={
            <SheetClose
              render={button}
              aria-label={t('navigation.closeMenu')}
              className="size-11 text-muted-foreground"
            >
              {top ? <X className="size-5.5" /> : <PanelLeft />}
            </SheetClose>
          }
        />
      </SheetContent>
    </Sheet>
  );
}
