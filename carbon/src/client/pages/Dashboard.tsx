import {
  IconArrowRight as ArrowRight,
  IconBook as Book,
  IconCreditCard as CreditCard,
  IconShieldLock as ShieldLock,
  IconUser as User,
  IconUsers as Users,
} from '@tabler/icons-react';
import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useAuth } from '../components/auth/AuthProvider';
import { ContentPanel } from '../components/ContentPanel';
import {
  ActivityCard,
  DashboardFigures,
  DashboardGreeting,
  OrganizationsCard,
} from '../components/DashboardParts';
import { PageHeader } from '../components/PageHeader';
import { PendingInvitations } from '../components/PendingInvitations';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent } from '../components/ui/card';
import { Skeleton } from '../components/ui/skeleton';
import { useDocsVisibility, useSubscription } from '../hooks/api';
import { useNotifications } from '../hooks/useNotifications';
import { useOrganizations } from '../hooks/useOrganizations';

function QuickAction({
  to,
  icon: Icon,
  label,
}: {
  to: string;
  icon: ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <Link
      to={to}
      className="flex flex-col items-start gap-3 rounded-xl border border-card-line bg-card p-4 transition-colors hover:border-primary hover:ring-1 hover:ring-primary"
    >
      <div className="flex size-9 items-center justify-center rounded-lg border border-border-strong text-primary">
        <Icon className="size-4" />
      </div>
      <span className="text-sm font-medium text-foreground">{label}</span>
    </Link>
  );
}

/** The plan with its price and renewal. A plan that is not known is never called free. */
function PlanCard() {
  const { t, i18n } = useTranslation();
  const {
    data,
    isLoading,
    plan,
    planName,
    priceLabel,
    isFree,
    isActive,
    isCanceling,
    subscription,
  } = useSubscription();
  const date =
    subscription?.currentPeriodEnd &&
    new Date(subscription.currentPeriodEnd).toLocaleDateString(i18n.resolvedLanguage, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

  return (
    <Card>
      <CardContent className="flex flex-col gap-4 py-6 @xl:flex-row @xl:items-center @xl:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-border-strong text-primary">
            <CreditCard className="size-5" />
          </div>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-24 rounded-md" />
              <Skeleton className="h-4 w-44 rounded-md" />
            </div>
          ) : !data ? (
            <p className="text-sm text-destructive">{t('billing.planFailed')}</p>
          ) : (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-semibold text-foreground">
                  {plan ? t('dashboard.planName', { name: plan.name }) : planName}
                </p>
                {!isFree && (
                  <Badge variant={isActive ? 'default' : 'outline'}>
                    {t(isActive ? 'dashboard.active' : 'dashboard.inactive')}
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {isFree
                  ? t('dashboard.upgradeReason')
                  : [
                      date &&
                        t(isCanceling ? 'dashboard.cancelsOn' : 'dashboard.renewsOn', { date }),
                      !isCanceling && priceLabel,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </p>
            </div>
          )}
        </div>
        <Button asChild variant={isFree ? 'default' : 'outline'}>
          <Link to="/settings/billing">
            {t(isFree ? 'dashboard.upgradePlan' : 'dashboard.manageBilling')}
            <ArrowRight className="size-4" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const orgs = useOrganizations();
  const { data: billing, isLoading: planLoading, planName, isFree, isActive } = useSubscription();
  const activity = useNotifications();
  const { userDocsEnabled } = useDocsVisibility();

  // A failed request leaves an empty list, which must not read as "none yet".
  const memberships = {
    data: orgs.isLoadingError ? undefined : orgs.memberships,
    isLoading: orgs.isLoading,
  };
  const notifications = {
    data: activity.isLoadingError ? undefined : activity.notifications,
    isLoading: activity.isLoading,
  };
  const selected = orgs.memberships.find(
    (m) => m.organization.id === orgs.selectedOrganization?.id
  );

  return (
    <>
      <PageHeader title={t('dashboard.title')} />

      <ContentPanel variant="full" className="@container space-y-8">
        {user && (
          <DashboardGreeting name={user.name} email={user.email} plan={billing && planName} />
        )}

        <PendingInvitations />

        <DashboardFigures
          plan={{
            data: billing && { name: planName, isFree, isActive },
            isLoading: planLoading,
          }}
          memberships={memberships}
          selected={selected}
          notifications={notifications}
        />

        <div className="grid gap-6 @4xl:grid-cols-2">
          <OrganizationsCard memberships={memberships} />
          <ActivityCard notifications={notifications} />
        </div>

        <PlanCard />

        <div>
          <h2 className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {t('dashboard.quickActions')}
          </h2>
          <div className="grid grid-cols-1 gap-4 @xs:grid-cols-2 @xl:grid-cols-3 @4xl:grid-cols-5">
            <QuickAction to="/settings/profile" icon={User} label={t('profile.title')} />
            <QuickAction to="/settings/security" icon={ShieldLock} label={t('security.title')} />
            <QuickAction to="/settings/billing" icon={CreditCard} label={t('billing.title')} />
            <QuickAction
              to={
                selected
                  ? `/organizations/${selected.organization.id}/members`
                  : '/settings/profile'
              }
              icon={Users}
              label={t('dashboard.members')}
            />
            {userDocsEnabled && <QuickAction to="/docs" icon={Book} label={t('dashboard.docs')} />}
          </div>
        </div>
      </ContentPanel>
    </>
  );
}
