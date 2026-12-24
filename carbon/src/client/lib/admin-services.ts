import {
  IconChartBar as BarChart3,
  type TablerIcon as IconComponent,
  IconNetwork as Network,
} from '@tabler/icons-react';

export interface AdminService {
  id: string;
  name: string;
  description: string;
  subtitle: string;
  icon: IconComponent;
  /** Where every mode routes the panel: this path under the app's own origin. */
  adminPath: string;
  /**
   * The add-on this panel belongs to, by the name `carbon8 add` knows it by.
   * It shows when the server says the add-on is on (useEnabledServices).
   */
  addon?: string;
  /** The add-on's container: the panel also shows while this one runs. */
  container?: string;
  /** If true, service is always shown (core infrastructure) */
  alwaysEnabled?: boolean;
}

const adminServices: AdminService[] = [
  {
    id: 'gateway',
    name: 'Traefik',
    description: 'Traefik Dashboard',
    subtitle: 'View routes, monitor traffic',
    icon: Network,
    // Traefik serves its dashboard and API under --api.basePath=/admin/traefik.
    adminPath: '/admin/traefik/dashboard/',
    alwaysEnabled: true,
  },
  {
    id: 'monitoring',
    name: 'Grafana',
    description: 'Grafana',
    subtitle: 'Metrics, logs, dashboards',
    icon: BarChart3,
    adminPath: '/admin/grafana',
    addon: 'observability',
    container: 'grafana',
  },
];

/** The URL of an admin panel: its path on the app's own origin, in every mode. */
export function getServiceUrl(service: AdminService): string {
  return `${window.location.origin}${service.adminPath}`;
}

export { adminServices };
