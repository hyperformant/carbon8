// The parts of the dashboard that also work outside the signed-in app, with sample
// data. They take plain props and read no hook that needs a signed-in user, a
// request or the chart library. Their columns follow the width of the `@container`
// around them, not the window, so a copy that is scaled down keeps its layout.
import {
  IconAlertCircle as AlertCircle,
  IconAlertTriangle as AlertTriangle,
  IconArrowRight as ArrowRight,
  IconBell as Bell,
  IconBuildingSkyscraper as Building,
  IconCircleCheck as CircleCheck,
  IconInfoCircle as InfoCircle,
  IconPlus as Plus,
  IconShieldCheck as ShieldCheck,
  IconSparkles as Sparkles,
} from '@tabler/icons-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { KpiCard } from '@/components/KpiCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import type { Notification, NotificationType } from '@/hooks/useNotifications';
import type { Membership } from '@/hooks/useOrganizations';
import { cn, getUserInitials } from '@/lib/utils';

/** What a request gave. `data` is missing while it loads and when it failed. */
export interface Loaded<T> {
  data: T | undefined;
  isLoading?: boolean;
}

export interface DashboardPlan {
  name: string;
  isFree: boolean;
  isActive: boolean;
}

function greetingKey(hour: number): string {
  if (hour < 12) return 'dashboard.greeting.morning';
  if (hour < 17) return 'dashboard.greeting.afternoon';
  return 'dashboard.greeting.evening';
}

export function DashboardGreeting({
  name,
  email,
  plan,
}: {
  name?: string | null;
  email: string;
  /** The plan's name, once it is known. */
  plan?: string;
}) {
  const { t, i18n } = useTranslation();
  const now = new Date();

  return (
    <Card className="panel-brand rounded-2xl">
      <CardHeader>
        <div className="flex flex-col gap-4 @xl:flex-row @xl:items-center @xl:justify-between">
          <div className="flex min-w-0 flex-col gap-4 @2xs:flex-row @2xs:items-center">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-foreground text-xl font-semibold text-background">
              {getUserInitials({ name, email })}
            </div>
            <div className="min-w-0">
              <CardTitle className="text-2xl/[1.2] font-semibold tracking-[-0.035em] @2xs:text-[2rem]/[1.2]">
                {t(greetingKey(now.getHours()), {
                  name: name?.trim().split(' ')[0] || email.split('@')[0],
                })}
              </CardTitle>
              <CardDescription className="mt-1">{email}</CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 @xl:shrink-0 @xl:flex-col @xl:items-end">
            {plan && (
              <Badge variant="outline" className="max-w-full gap-1.5">
                <Sparkles className="size-3" />
                <span className="truncate">{plan}</span>
              </Badge>
            )}
            <p className="rounded-4xl border border-border-strong px-3 py-1.5 text-xs text-muted-foreground">
              {now.toLocaleDateString(i18n.resolvedLanguage, {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}
            </p>
          </div>
        </div>
      </CardHeader>
    </Card>
  );
}

export function DashboardFigures({
  plan,
  memberships,
  selected,
  notifications,
}: {
  plan: Loaded<DashboardPlan>;
  memberships: Loaded<Membership[]>;
  /** The organization the person works in now. */
  selected?: Membership;
  notifications: Loaded<Notification[]>;
}) {
  const { t, i18n } = useTranslation();
  const count = (list?: unknown[]) => list?.length.toLocaleString(i18n.resolvedLanguage);

  return (
    <div className="grid grid-cols-1 gap-4 @xs:grid-cols-2 @4xl:grid-cols-4">
      <KpiCard
        tone="contrast"
        icon={Sparkles}
        label={t('dashboard.currentPlan')}
        value={plan.data?.name}
        hint={
          plan.data?.isFree
            ? t('dashboard.upgradeAvailable')
            : t(plan.data?.isActive ? 'dashboard.active' : 'dashboard.inactive')
        }
        loading={plan.isLoading}
      />
      <KpiCard
        tone="accent"
        icon={Building}
        label={t('dashboard.organizations')}
        value={count(memberships.data)}
        hint={
          selected
            ? t('dashboard.activeOrganization', { name: selected.organization.name })
            : t('dashboard.noneYet')
        }
        loading={memberships.isLoading}
      />
      <KpiCard
        tone="brand"
        icon={Bell}
        label={t('dashboard.notifications')}
        value={count(notifications.data)}
        hint={t('dashboard.unread', { count: notifications.data?.length })}
        loading={notifications.isLoading}
      />
      <KpiCard
        tone="contrast"
        icon={ShieldCheck}
        label={t('dashboard.yourRole')}
        value={memberships.data && (selected ? t(`dashboard.roles.${selected.role}`) : '–')}
        hint={selected?.organization.name ?? t('dashboard.noActiveOrganization')}
        loading={memberships.isLoading}
      />
    </div>
  );
}

const LETTER_TONES = ['panel-brand', 'panel-accent', 'panel-contrast'];

export function OrganizationsCard({ memberships }: { memberships: Loaded<Membership[]> }) {
  const { t } = useTranslation();

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 basis-40">
            <CardTitle>{t('dashboard.yourOrganizations')}</CardTitle>
            <CardDescription>{t('dashboard.yourOrganizationsDescription')}</CardDescription>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/settings/profile">
              <Plus className="size-4" />
              {t('dashboard.new')}
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {memberships.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-14 w-full rounded-lg" />
            <Skeleton className="h-14 w-full rounded-lg" />
          </div>
        ) : !memberships.data ? (
          <LoadFailed>{t('dashboard.organizationsFailed')}</LoadFailed>
        ) : memberships.data.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Building />
              </EmptyMedia>
              <EmptyTitle>{t('dashboard.noOrganizations')}</EmptyTitle>
              <EmptyDescription>{t('dashboard.noOrganizationsDescription')}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="-mx-3 flex flex-col">
            {memberships.data.map((membership, i) => (
              <OrganizationRow
                key={membership.organization.id}
                membership={membership}
                tone={LETTER_TONES[i % LETTER_TONES.length]}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function OrganizationRow({ membership, tone }: { membership: Membership; tone: string }) {
  const { t } = useTranslation();
  const { organization, role } = membership;

  return (
    <Link
      to={`/organizations/${organization.id}/details`}
      className="group flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg px-3 py-2.5 transition-colors hover:bg-accent"
    >
      <div
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-lg border text-sm font-semibold',
          tone
        )}
      >
        {organization.name.slice(0, 1).toUpperCase()}
      </div>
      <div className="min-w-0 flex-1 basis-28">
        <p className="truncate text-sm font-medium text-foreground">{organization.name}</p>
        <p className="truncate text-xs text-muted-foreground">/{organization.slug}</p>
      </div>
      <Badge variant="outline">{t(`dashboard.roles.${role}`)}</Badge>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </Link>
  );
}

export function ActivityCard({ notifications }: { notifications: Loaded<Notification[]> }) {
  const { t } = useTranslation();

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('dashboard.recentActivity')}</CardTitle>
        <CardDescription>{t('dashboard.recentActivityDescription')}</CardDescription>
      </CardHeader>
      <CardContent>
        {notifications.isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        ) : !notifications.data ? (
          <LoadFailed>{t('dashboard.activityFailed')}</LoadFailed>
        ) : notifications.data.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CircleCheck />
              </EmptyMedia>
              <EmptyTitle>{t('dashboard.allCaughtUp')}</EmptyTitle>
              <EmptyDescription>{t('dashboard.allCaughtUpDescription')}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="-mx-3 flex flex-col divide-y divide-border/60">
            {notifications.data.slice(0, 6).map((notification) => (
              <ActivityRow key={notification.id} notification={notification} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

const NOTIFICATION_ICON: Record<NotificationType, ComponentType<{ className?: string }>> = {
  info: InfoCircle,
  success: CircleCheck,
  warning: AlertTriangle,
  error: AlertCircle,
};

const NOTIFICATION_TONE: Record<NotificationType, string> = {
  info: 'text-primary',
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-destructive',
};

function ActivityRow({ notification }: { notification: Notification }) {
  const { t, i18n } = useTranslation();
  const Icon = NOTIFICATION_ICON[notification.type] ?? InfoCircle;
  const tone = NOTIFICATION_TONE[notification.type] ?? 'text-primary';

  return (
    <div className="flex items-start gap-3 px-3 py-2.5">
      <Icon className={cn('mt-0.5 size-4 shrink-0', tone)} />
      <div className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-3">
        <div className="min-w-0 flex-1 basis-28">
          <p className="text-sm font-medium text-foreground">{notification.title}</p>
          {notification.message && (
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
              {notification.message}
            </p>
          )}
        </div>
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {timeAgo(notification.createdAt, i18n.resolvedLanguage) ?? t('dashboard.justNow')}
        </span>
      </div>
    </div>
  );
}

/** "5m ago" in the given language, a date after 30 days, null within the last minute. */
function timeAgo(iso: string, language: string | undefined): string | null {
  const then = new Date(iso);
  const minutes = Math.round((Date.now() - then.getTime()) / 60_000);
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return null;
  const relative = new Intl.RelativeTimeFormat(language, { style: 'narrow' });
  if (minutes < 60) return relative.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return relative.format(-hours, 'hour');
  const days = Math.round(hours / 24);
  if (days < 30) return relative.format(-days, 'day');
  return then.toLocaleDateString(language, { month: 'short', day: 'numeric' });
}

function LoadFailed({ children }: { children: string }) {
  return <p className="py-8 text-center text-sm text-destructive">{children}</p>;
}
