import { useTranslation } from 'react-i18next';
import { DockedMenu, type NavigationProps } from '@/components/navigation/DockedMenu';
import { Sidebar, SidebarProvider, SidebarTrigger, useSidebar } from '@/components/ui/sidebar';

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
  const collapsed = useSidebar().state === 'collapsed';

  return (
    <DockedMenu
      {...props}
      collapsed={collapsed}
      action={
        <SidebarTrigger
          aria-label={t(collapsed ? 'navigation.expand' : 'navigation.collapse')}
          className="text-muted-foreground"
        />
      }
    />
  );
}
