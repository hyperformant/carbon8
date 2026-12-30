import {
  IconArrowLeft as ArrowLeft,
  IconChartBar as BarChart2,
  IconBell as Bell,
  IconBuilding as Building2,
  IconClock as Clock,
  IconCreditCard as CreditCard,
  IconFileText as FileText,
  IconLayoutDashboard as LayoutDashboard,
  IconMail as Mail,
  IconMessage2 as MessageSquare,
  IconPalette as Palette,
  IconRobot as Robot,
  IconSettings as Settings,
  IconShield as Shield,
  type TablerIcon,
  IconCursorText as TextCursorInput,
  IconUser as User,
  IconUsers as Users,
} from '@tabler/icons-react';
import type { TFunction } from 'i18next';

/** A part of the signed-in app that has its own links in the navigation. */
export type Area = 'app' | 'settings' | 'organization' | 'admin';

export interface NavLink {
  /** A path of the app, or a whole URL when `external`. */
  to: string;
  label: string;
  /** What an icon without its label says in its tooltip, if not the label. */
  tooltip?: string;
  icon: TablerIcon;
  /** A page outside the app. It opens in a new tab. */
  external?: boolean;
  /** Loads the page's code before the click. */
  prefetch?: () => Promise<unknown>;
  /** The first of a group: a wide menu with names leaves room above it. */
  startsGroup?: boolean;
}

/**
 * The area of a page. The admin links are for super admins only. This hides
 * them; what guards the pages is the route in App.tsx and the server.
 */
export function areaForPath(pathname: string, isSuperAdmin: boolean): Area {
  const section = pathname.split('/')[1];
  if (section === 'admin' && isSuperAdmin) return 'admin';
  if (section === 'settings') return 'settings';
  if (section === 'organizations') return 'organization';
  return 'app';
}

/** The organization a page is about: its path has the id. */
export function organizationIdInPath(pathname: string): string | undefined {
  return /^\/organizations\/([^/]+)/.exec(pathname)?.[1];
}

/** A link is current on its own path only, not on the pages below it. */
export function isCurrent(link: NavLink, pathname: string): boolean {
  return link.to === pathname;
}

/** In every area but the app's own, where the organization switcher is in its place. */
export function backLink(t: TFunction): NavLink {
  return {
    to: '/dashboard',
    label: t('common.back'),
    icon: ArrowLeft,
    prefetch: () => import('@/pages/Dashboard'),
  };
}

interface AreaDetails {
  /** For the organization area, which has no links without one. */
  organizationId?: string;
  /** The panels outside the app, with the other tools of the admin area. */
  services?: { name: string; description: string; icon: TablerIcon; url: string }[];
}

/** The links of an area, in the order in which every menu shows them. */
export function linksForArea(
  area: Area,
  t: TFunction,
  { organizationId, services = [] }: AreaDetails = {}
): NavLink[] {
  switch (area) {
    case 'app':
      return [
        {
          to: '/dashboard',
          label: t('sidebar.dashboard'),
          icon: LayoutDashboard,
          prefetch: () => import('@/pages/Dashboard'),
        },
        {
          to: '/ui-components',
          label: t('sidebar.uiComponents'),
          icon: TextCursorInput,
          prefetch: () => import('@/pages/UIComponents'),
        },
        {
          to: '/charts',
          label: t('sidebar.charts'),
          icon: BarChart2,
          prefetch: () => import('@/pages/Charts'),
        },
      ];
    case 'settings':
      return [
        {
          to: '/settings/profile',
          label: t('sidebar.profile'),
          icon: User,
          prefetch: () => import('@/pages/settings/Profile'),
        },
        {
          to: '/settings/billing',
          label: t('sidebar.billing'),
          icon: CreditCard,
          prefetch: () => import('@/pages/settings/Billing'),
        },
        {
          to: '/settings/security',
          label: t('sidebar.security'),
          icon: Shield,
          prefetch: () => import('@/pages/settings/Security'),
        },
      ];
    case 'organization':
      if (!organizationId) return [];
      return [
        {
          to: `/organizations/${organizationId}/details`,
          label: t('sidebar.orgDetails'),
          icon: Building2,
          prefetch: () => import('@/pages/organizations/Details'),
        },
        {
          to: `/organizations/${organizationId}/members`,
          label: t('sidebar.members'),
          icon: Users,
          prefetch: () => import('@/pages/organizations/Members'),
        },
      ];
    case 'admin':
      return [
        {
          to: '/admin/dashboard',
          label: t('sidebar.overview'),
          icon: LayoutDashboard,
          prefetch: () => import('@/pages/admin/Dashboard'),
        },
        {
          to: '/admin/users',
          label: t('sidebar.users'),
          icon: Users,
          prefetch: () => import('@/pages/admin/Users'),
          startsGroup: true,
        },
        {
          to: '/admin/organizations',
          label: t('sidebar.organizations'),
          icon: Building2,
          prefetch: () => import('@/pages/admin/Organizations'),
        },
        {
          to: '/admin/contact',
          label: t('sidebar.contact'),
          tooltip: t('sidebar.contactSubmissions'),
          icon: MessageSquare,
          prefetch: () => import('@/pages/admin/ContactSubmissions'),
          startsGroup: true,
        },
        {
          to: '/admin/newsletter',
          label: t('sidebar.newsletter'),
          icon: Mail,
          prefetch: () => import('@/pages/admin/Newsletter'),
        },
        {
          to: '/admin/notifications',
          label: t('sidebar.notifications'),
          icon: Bell,
          prefetch: () => import('@/pages/admin/Notifications'),
        },
        {
          to: '/admin/crawlers',
          label: t('sidebar.aiVisibility'),
          icon: Robot,
          prefetch: () => import('@/pages/admin/Crawlers'),
        },
        {
          to: '/admin/security-events',
          label: t('sidebar.securityEvents'),
          icon: Shield,
          prefetch: () => import('@/pages/admin/SecurityEvents'),
          startsGroup: true,
        },
        {
          to: '/admin/jobs',
          label: t('sidebar.jobs'),
          tooltip: t('sidebar.backgroundJobs'),
          icon: Clock,
          prefetch: () => import('@/pages/admin/Jobs'),
        },
        {
          to: '/admin/logs',
          label: t('sidebar.logs'),
          icon: FileText,
          prefetch: () => import('@/pages/admin/Logs'),
        },
        ...services.map(({ name, description, icon, url }) => ({
          to: url,
          label: name,
          tooltip: description,
          icon,
          external: true,
        })),
        {
          to: '/admin/theme',
          label: t('sidebar.theme'),
          icon: Palette,
          prefetch: () => import('@/pages/admin/Theme'),
          startsGroup: true,
        },
        {
          to: '/admin/settings',
          label: t('sidebar.settings'),
          icon: Settings,
          prefetch: () => import('@/pages/admin/Settings'),
        },
      ];
  }
}
