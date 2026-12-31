import type { Navigation } from '@shared/theme';
import { type ReactNode, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { AppSidebar, FloatingSidebar } from '@/components/AppSidebar';
import { useAuth } from '@/components/auth/AuthProvider';
import { ContentSkeleton } from '@/components/ContentSkeleton';
import type { NavigationProps } from '@/components/navigation/DockedMenu';
import { FloatingBar } from '@/components/navigation/FloatingBar';
import { PhoneMenu } from '@/components/navigation/PhoneMenu';
import { TopBar } from '@/components/navigation/TopBar';
import { PageSpinner } from '@/components/PageSpinner';
import { useNavigation } from '@/hooks/api';
import { useIsMobile } from '@/hooks/use-mobile';
import { useOrganizations } from '@/hooks/useOrganizations';
import { useEnabledServices } from '@/hooks/useRunningServices';
import { areaForPath, linksForArea, organizationIdInPath } from '@/lib/navigation';
import { layoutVariantForPath } from '@/lib/route-layout';
import { cn } from '@/lib/utils';

/**
 * The room the navigation takes from the page. `--app-bar-h` is what a bar at the top
 * covers there, for a part of a page that is `sticky`.
 */
const ROOM: Record<Navigation, { wide: string; phone: string }> = {
  'docked-left': { wide: 'flex-row', phone: '[--app-bar-h:3.5rem]' },
  'docked-top': { wide: '[--app-bar-h:4rem]', phone: '[--app-bar-h:3.5rem]' },
  'floating-left': {
    wide: 'pl-20.5 transition-[padding] duration-200 ease-out has-[>div>header[data-expanded]]:pl-62.5',
    phone: 'pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))]',
  },
  'floating-top': {
    wide: 'pt-19.5 [--app-bar-h:5.75rem]',
    phone: 'pt-25 [--app-bar-h:6rem]',
  },
};

/**
 * The signed-in pages: the navigation in the position from the Theme page, and the
 * page. `<main>` is the second child in every position, so React keeps it, and what is
 * on the page, when the owner picks another one.
 */
export function AppLayout({ banner }: { banner?: ReactNode }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isPhone = useIsMobile();
  const navigation = useNavigation();
  const { user, isSuperAdmin, signOut } = useAuth();
  const { organizations, selectedOrganization, selectOrganization, createOrganization, isLoading } =
    useOrganizations();
  const area = areaForPath(pathname, isSuperAdmin);
  const { services } = useEnabledServices({ enabled: area === 'admin' });

  // Marked already, or the page is gray, white and gray again.
  if (!navigation) {
    return (
      <div data-app>
        <PageSpinner />
      </div>
    );
  }

  const organizationId = organizationIdInPath(pathname);
  const organization = organizations.find((org) => org.id === organizationId);
  const menu: NavigationProps = {
    current: pathname,
    title: {
      app: undefined,
      settings: t('sidebar.userSettings'),
      organization: organization?.name,
      admin: t('sidebar.superAdmin'),
    }[area],
    links: linksForArea(area, t, {
      // No links to an organization that is not there, or not theirs.
      organizationId: isLoading || organization ? organizationId : undefined,
      services,
    }),
    switcher:
      area === 'app'
        ? {
            organizations,
            selected: selectedOrganization,
            onSelect: (id) => {
              const picked = organizations.find((org) => org.id === id);
              if (picked) selectOrganization(picked);
            },
            onCreate: createOrganization,
          }
        : undefined,
    account: {
      name: user?.name,
      email: user?.email,
      image: user?.image,
      isSuperAdmin,
      onSignOut: async () => {
        await signOut();
        navigate('/');
      },
    },
  };

  return (
    <div
      data-app
      className={cn(
        'relative flex min-h-[calc(100svh-var(--top-strip-h))] flex-col',
        ROOM[navigation][isPhone ? 'phone' : 'wide']
      )}
    >
      {
        {
          'docked-left': isPhone ? <PhoneMenu from="left" {...menu} /> : <AppSidebar {...menu} />,
          'docked-top': isPhone ? <PhoneMenu from="top" {...menu} /> : <TopBar {...menu} />,
          'floating-left': isPhone ? (
            <FloatingBar place="phone-bottom" {...menu} />
          ) : (
            <FloatingSidebar {...menu} />
          ),
          'floating-top': (
            <FloatingBar key={String(isPhone)} place={isPhone ? 'phone-top' : 'top'} {...menu} />
          ),
        }[navigation]
      }
      <main
        id="content"
        tabIndex={-1}
        className="relative flex min-w-0 flex-1 flex-col overflow-x-clip outline-none"
      >
        {banner}
        <Suspense
          key={pathname}
          fallback={<ContentSkeleton variant={layoutVariantForPath(pathname)} />}
        >
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
