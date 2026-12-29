import {
  IconActivity as Activity,
  IconBan as Ban,
  IconWorld as Globe,
  IconHandStop as HandStop,
  IconKey as Key,
  IconLock as Lock,
  IconUserPlus as UserPlus,
  IconUsers as Users,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { PerformanceMetrics } from '@/components/admin/PerformanceMetrics';
import { ServicesStatus } from '@/components/admin/ServicesStatus';
import { SetupProgress } from '@/components/admin/SetupProgress';
import { KpiCard } from '@/components/KpiCard';
import { PageHeader } from '@/components/PageHeader';
import { useSecurityEvents } from '@/hooks/api';
import { useAdminStats } from '@/hooks/api/useAdminStats';
import { ContentPanel } from '../../components/ContentPanel';

const SECURITY_FIGURES = [
  { kind: 'failed_login', label: 'admin.overview.wrongPasswords', icon: Key },
  { kind: 'rate_limited', label: 'admin.overview.rateLimited', icon: HandStop },
  { kind: 'unauthorized', label: 'admin.overview.unauthorized', icon: Lock },
  { kind: 'forbidden', label: 'admin.overview.forbidden', icon: Ban },
] as const;

const FIGURES_GRID = 'grid grid-cols-1 gap-4 @xs:grid-cols-2 @4xl:grid-cols-4';

export default function AdminDashboard() {
  const { t, i18n } = useTranslation();
  const { data: stats, isLoading: statsLoading } = useAdminStats();
  const { data: events, isLoading: eventsLoading } = useSecurityEvents();
  const users = stats?.users;
  const orgs = stats?.orgs;

  const number = (n: number, options?: Intl.NumberFormatOptions) =>
    n.toLocaleString(i18n.resolvedLanguage, options);
  const vsLastMonth = (diff: number) =>
    t('admin.overview.vsLastMonth', { change: number(diff, { signDisplay: 'exceptZero' }) });
  const direction = (diff: number) => (diff === 0 ? undefined : diff > 0);
  const signupsDiff = users ? users.newThisMonth - users.newLastMonth : 0;
  const activeDiff = users ? users.activeThisMonth - users.activeLastMonth : 0;

  return (
    <>
      <PageHeader title={t('admin.overview.title')} description={t('admin.overview.description')} />

      <ContentPanel variant="full" className="@container space-y-8">
        {/* Setup progress: configure/deploy checklist */}
        <SetupProgress />

        {/* Platform KPIs */}
        <div className={FIGURES_GRID}>
          <KpiCard
            size="lg"
            tone="contrast"
            label={t('admin.overview.totalUsers')}
            value={users && number(users.total)}
            hint={number(signupsDiff / Math.max(users?.newLastMonth ?? 0, 1), {
              style: 'percent',
              signDisplay: 'exceptZero',
              minimumFractionDigits: 1,
              maximumFractionDigits: 1,
            })}
            positive={direction(signupsDiff)}
            icon={Users}
            trend={users?.weeklySignups.map((week) => week.count)}
            loading={statsLoading}
          />
          <KpiCard
            size="lg"
            tone="accent"
            label={t('admin.overview.newSignups')}
            value={users && number(users.newThisMonth)}
            hint={vsLastMonth(signupsDiff)}
            positive={direction(signupsDiff)}
            icon={UserPlus}
            trend={users?.weeklySignups.map((week) => week.count)}
            loading={statsLoading}
          />
          <KpiCard
            size="lg"
            tone="brand"
            label={t('admin.overview.activeUsers')}
            value={users && number(users.activeThisMonth)}
            hint={vsLastMonth(activeDiff)}
            positive={direction(activeDiff)}
            icon={Activity}
            loading={statsLoading}
          />
          <KpiCard
            size="lg"
            tone="contrast"
            label={t('admin.overview.organizations')}
            value={orgs && number(orgs.total)}
            hint={t('admin.overview.newThisMonth', { number: number(orgs?.newThisMonth ?? 0) })}
            positive={direction(orgs?.newThisMonth ?? 0)}
            icon={Globe}
            loading={statsLoading}
          />
        </div>

        {/* Security signals, last hour (lib/security-events.ts) */}
        <div className={FIGURES_GRID}>
          {SECURITY_FIGURES.map(({ kind, label, icon }) => {
            const counts = events?.counts[kind];
            return (
              <KpiCard
                key={kind}
                size="lg"
                label={t(label)}
                value={counts && number(counts.reduce((sum, n) => sum + n, 0))}
                hint={
                  counts && t('admin.overview.lastHour', { number: number(Math.max(0, ...counts)) })
                }
                icon={icon}
                trend={counts}
                loading={eventsLoading}
              />
            );
          })}
        </div>

        {/* Infrastructure */}
        <div className="grid grid-cols-1 items-start gap-6 @4xl:grid-cols-2">
          <ServicesStatus />
          <PerformanceMetrics />
        </div>
      </ContentPanel>
    </>
  );
}
