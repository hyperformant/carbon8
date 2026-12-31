import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DockedMenu, type NavigationProps } from '@/components/navigation/DockedMenu';
import { FloatingBar } from '@/components/navigation/FloatingBar';
import { Sidebar, SidebarProvider, SidebarTrigger, useSidebar } from '@/components/ui/sidebar';

/** Whether the names are on the page: also for the 200ms in which the bar gets narrow. */
function useNames(expanded: boolean) {
  const [names, setNames] = useState(expanded);
  useEffect(() => {
    if (expanded) {
      setNames(true);
      return;
    }
    const timer = setTimeout(() => setNames(false), 200);
    return () => clearTimeout(timer);
  }, [expanded]);
  return expanded || names;
}

/**
 * Docked left on a wide screen. Its button and Ctrl+B make it narrow, with only the
 * icons, and a cookie remembers that.
 */
export function AppSidebar(props: NavigationProps) {
  return (
    <SidebarProvider className="min-h-0 w-auto">
      <Sidebar collapsible="icon" className="left-(--safe-x)">
        <Menu {...props} />
      </Sidebar>
    </SidebarProvider>
  );
}

function Menu(props: NavigationProps) {
  const { t } = useTranslation();
  const { open } = useSidebar();
  const names = useNames(open);

  return (
    <DockedMenu
      {...props}
      collapsed={!names}
      leaving={names && !open}
      action={
        <SidebarTrigger
          aria-label={t(open ? 'navigation.collapse' : 'navigation.expand')}
          className="text-muted-foreground"
        />
      }
    />
  );
}

/**
 * Floating left on a wide screen: icons at first. Its button and Ctrl+B show the names
 * too, and the same cookie remembers that.
 */
export function FloatingSidebar(props: NavigationProps) {
  return (
    <SidebarProvider defaultOpen={false} className="min-h-0 w-auto">
      <FloatingMenu {...props} />
    </SidebarProvider>
  );
}

function FloatingMenu(props: NavigationProps) {
  const { open, toggleSidebar } = useSidebar();
  const names = useNames(open);
  return (
    <FloatingBar place="left" expanded={open} names={names} onToggle={toggleSidebar} {...props} />
  );
}
