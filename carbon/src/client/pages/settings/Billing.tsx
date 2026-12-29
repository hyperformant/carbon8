import { formatPlanPrice, type Plan, plans } from '@shared/pricing';
import {
  IconAlertCircle as AlertCircle,
  IconCheck as Check,
  IconCreditCard as CreditCard,
  IconExternalLink as ExternalLink,
  IconLoader2 as Loader2,
  IconX as X,
} from '@tabler/icons-react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Trans, useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth/AuthProvider';
import { PageHeader } from '@/components/PageHeader';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSubscription } from '@/hooks/api';
import { apiJson } from '@/lib/api';
import { ContentPanel } from '../../components/ContentPanel';

interface BillingStatus {
  configured: boolean;
  /**
   * The active provider's API key and webhook secret variables. The server
   * names them because only it knows BILLING_PROVIDER.
   */
  envVars: readonly [apiKey: string, webhookSecret: string];
}

interface PricesResponse {
  configured: boolean;
  plans: (Plan & {
    stripePriceIds: { monthly?: string } | null;
  })[];
}

export async function fetchBillingStatus(): Promise<BillingStatus> {
  return apiJson<BillingStatus>('/api/v1/billing/status', {}, 'Failed to fetch billing status');
}

async function fetchPrices(): Promise<PricesResponse> {
  return apiJson<PricesResponse>('/api/v1/billing/prices', {}, 'Failed to fetch prices');
}

async function createCheckout(priceId: string): Promise<{ url: string }> {
  return apiJson<{ url: string }>(
    '/api/v1/billing/checkout',
    { method: 'POST', body: { priceId, type: 'user' } },
    'Failed to create checkout'
  );
}

async function createSetupSession(): Promise<{ url: string }> {
  return apiJson<{ url: string }>(
    '/api/v1/billing/setup',
    { method: 'POST', body: { type: 'user' } },
    'Failed to create setup session'
  );
}

async function createPortalSession(): Promise<{ url: string }> {
  return apiJson<{ url: string }>(
    '/api/v1/billing/portal',
    { method: 'POST', body: { type: 'user' } },
    'Failed to create portal session'
  );
}

export default function Billing() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();

  const { data: billingStatus } = useQuery({
    queryKey: ['billing-status'],
    queryFn: fetchBillingStatus,
    enabled: !!user,
  });

  const { data: pricesData, isLoadingError: pricesFailed } = useQuery({
    queryKey: ['billing-prices'],
    queryFn: fetchPrices,
    enabled: !!user,
  });

  // The same cache entry the Dashboard and PlanGate read.
  const {
    subscription,
    plan: currentPlan,
    planName,
    priceLabel,
    isActive,
    isPending,
    isLoadingError,
    refetch,
  } = useSubscription();

  const checkoutMutation = useMutation({
    mutationFn: createCheckout,
    onSuccess: (data) => {
      window.location.href = data.url;
    },
  });

  const portalMutation = useMutation({
    mutationFn: createPortalSession,
    onSuccess: (data) => {
      window.location.href = data.url;
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const setupMutation = useMutation({
    mutationFn: createSetupSession,
    onSuccess: (data) => {
      window.location.href = data.url;
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const hasActiveSubscription = subscription && isActive;
  // While the status is not known, only the notice is missing.
  const notConfigured = billingStatus?.configured === false;
  const periodEnd =
    subscription?.currentPeriodEnd &&
    new Date(subscription.currentPeriodEnd).toLocaleDateString(i18n.resolvedLanguage, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

  type DisplayPlan = Plan & { stripePriceIds?: { monthly?: string } | null };
  const displayPlans: DisplayPlan[] = pricesData?.plans ?? plans;

  function getPriceId(plan: DisplayPlan): string | undefined {
    return plan.stripePriceIds?.monthly;
  }

  // Until the subscription is here nothing below is known, and a paying customer must not
  // read that their plan is the free one or that they have no card.
  if (isPending || isLoadingError) {
    return (
      <>
        <PageHeader title={t('billing.title')} description={t('billing.description')} />
        <ContentPanel variant="narrow">
          <Card>
            <CardContent className="flex flex-col items-center gap-4 py-8">
              {isLoadingError ? (
                <>
                  <p className="text-center text-destructive">{t('billing.planFailed')}</p>
                  <Button variant="outline" size="sm" onClick={() => refetch()}>
                    {t('common.retry')}
                  </Button>
                </>
              ) : (
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              )}
            </CardContent>
          </Card>
        </ContentPanel>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('billing.title')} description={t('billing.description')} />

      <ContentPanel variant="narrow">
        {notConfigured && (
          <Alert>
            <AlertCircle className="size-4" />
            <AlertDescription>
              <Trans
                i18nKey="billing.notConfigured"
                values={{
                  apiKey: billingStatus.envVars[0],
                  webhookSecret: billingStatus.envVars[1],
                }}
                components={{ code: <code className="bg-muted px-1 rounded-sm" /> }}
              />
            </AlertDescription>
          </Alert>
        )}

        {/* Current subscription status */}
        {hasActiveSubscription && (
          <Card>
            <CardHeader>
              <CardTitle>{t('billing.currentPlan')}</CardTitle>
              {currentPlan && (
                <CardDescription>
                  <Trans
                    i18nKey="billing.onPlan"
                    values={{ plan: currentPlan.name }}
                    components={{ strong: <strong className="font-semibold text-foreground" /> }}
                  />
                </CardDescription>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border p-4">
                <div className="min-w-0 flex-1 basis-32">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{planName}</p>
                    {subscription.status === 'trialing' && (
                      <Badge variant="secondary">{t('billing.trial')}</Badge>
                    )}
                  </div>
                  {priceLabel && <p className="text-sm text-muted-foreground">{priceLabel}</p>}
                  {subscription.cancelAtPeriodEnd && periodEnd && (
                    <p className="text-sm text-warning mt-1">
                      {t('billing.cancelsOn', { date: periodEnd })}
                    </p>
                  )}
                </div>
                <Button
                  variant="outline"
                  className="ml-auto"
                  onClick={() => portalMutation.mutate()}
                  disabled={portalMutation.isPending}
                >
                  {portalMutation.isPending ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <ExternalLink className="mr-2 size-4" />
                  )}
                  {t('common.manage')}
                </Button>
              </div>
              {periodEnd && (
                <p className="text-sm text-muted-foreground">
                  {t(
                    subscription.cancelAtPeriodEnd
                      ? 'billing.subscriptionEndsOn'
                      : 'billing.nextBillingDate',
                    { date: periodEnd }
                  )}
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* Plan selection */}
        <Card>
          <CardHeader>
            <CardTitle>
              {hasActiveSubscription ? t('billing.changePlan') : t('billing.choosePlan')}
            </CardTitle>
            <CardDescription>
              {hasActiveSubscription
                ? t('billing.changePlanDescription')
                : t('billing.choosePlanDescription')}
            </CardDescription>
          </CardHeader>
          <CardContent className="@container space-y-6">
            {pricesFailed && !hasActiveSubscription && (
              <p className="text-sm text-destructive">{t('billing.pricesFailed')}</p>
            )}
            {/* Plan cards */}
            <div className="grid grid-cols-1 gap-4 @xl:grid-cols-3">
              {displayPlans.map((plan) => {
                const isCurrentPlan = plan.id === currentPlan?.id;
                const priceId = getPriceId(plan);

                return (
                  <div
                    key={plan.id}
                    className={`relative rounded-lg border p-5 flex flex-col ${
                      plan.popular ? 'border-primary' : ''
                    } ${isCurrentPlan ? 'border-primary ring-1 ring-primary' : ''}`}
                  >
                    {plan.popular && (
                      <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                        <Badge className="bg-background">{t('common.popular')}</Badge>
                      </div>
                    )}
                    <div className="mb-4">
                      <h3 className="font-semibold text-lg">{plan.name}</h3>
                      <p className="text-sm text-muted-foreground mt-1">{plan.description}</p>
                    </div>
                    <div className="mb-4">
                      <span className="text-3xl font-bold">{formatPlanPrice(plan)}</span>
                    </div>
                    <ul className="space-y-2 mb-6 flex-1">
                      {plan.features.map((feature) => (
                        <li key={feature.text} className="flex items-center gap-2 text-sm">
                          {feature.included ? (
                            <Check className="size-4 text-primary shrink-0" />
                          ) : (
                            <X className="size-4 text-muted-foreground shrink-0" />
                          )}
                          <span className={feature.included ? '' : 'text-muted-foreground'}>
                            {feature.text}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {isCurrentPlan ? (
                      <Button variant="outline" disabled className="w-full">
                        {t('billing.currentPlanButton')}
                      </Button>
                    ) : hasActiveSubscription ? (
                      <Button
                        variant={plan.popular ? 'default' : 'outline'}
                        className="w-full"
                        onClick={() => portalMutation.mutate()}
                        disabled={portalMutation.isPending}
                      >
                        {portalMutation.isPending && (
                          <Loader2 className="mr-2 size-4 animate-spin" />
                        )}
                        {t('billing.switchPlan')}
                      </Button>
                    ) : plan.id === 'free' ? (
                      <Button variant="outline" disabled className="w-full">
                        {t('billing.currentPlanButton')}
                      </Button>
                    ) : (
                      <Button
                        variant={plan.popular ? 'default' : 'outline'}
                        className="w-full"
                        onClick={() => priceId && checkoutMutation.mutate(priceId)}
                        disabled={checkoutMutation.isPending || notConfigured || !priceId}
                      >
                        {checkoutMutation.isPending && (
                          <Loader2 className="mr-2 size-4 animate-spin" />
                        )}
                        {t('billing.upgrade')}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>

            {checkoutMutation.error && (
              <p className="text-sm text-destructive text-center">
                {checkoutMutation.error.message}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Payment method */}
        <Card>
          <CardHeader>
            <CardTitle>{t('billing.paymentMethod')}</CardTitle>
            <CardDescription>{t('billing.paymentMethodDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            {hasActiveSubscription ? (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border p-4">
                <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border-strong">
                    <CreditCard className="size-5 text-muted-foreground" />
                  </div>
                  <div>
                    <p className="font-medium">{t('billing.paymentOnFile')}</p>
                    <p className="text-sm text-muted-foreground">{t('billing.manageInPortal')}</p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  className="ml-auto"
                  onClick={() => portalMutation.mutate()}
                  disabled={portalMutation.isPending}
                >
                  {portalMutation.isPending ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <ExternalLink className="mr-2 size-4" />
                  )}
                  {t('common.update')}
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-dashed p-6">
                <div className="flex min-w-0 flex-1 basis-48 items-center gap-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border-strong">
                    <CreditCard className="size-5 text-muted-foreground" />
                  </div>
                  <div>
                    <p className="font-medium">{t('billing.noPaymentMethod')}</p>
                    <p className="text-sm text-muted-foreground">
                      {t('billing.addCardDescription')}
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  className="ml-auto"
                  onClick={() => setupMutation.mutate()}
                  disabled={setupMutation.isPending || notConfigured}
                >
                  {setupMutation.isPending ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <CreditCard className="mr-2 size-4" />
                  )}
                  {t('billing.addCard')}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Billing history */}
        <Card>
          <CardHeader>
            <CardTitle>{t('billing.billingHistory')}</CardTitle>
            <CardDescription>{t('billing.billingHistoryDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            {hasActiveSubscription ? (
              <div className="flex flex-col items-center justify-center py-6 text-center">
                <p className="text-muted-foreground mb-4">{t('billing.viewInPortal')}</p>
                <Button
                  variant="outline"
                  onClick={() => portalMutation.mutate()}
                  disabled={portalMutation.isPending}
                >
                  {portalMutation.isPending ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <ExternalLink className="mr-2 size-4" />
                  )}
                  {t('billing.viewInvoices')}
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <p className="text-muted-foreground">{t('billing.noBillingHistory')}</p>
                <p className="text-sm text-muted-foreground">{t('billing.invoicesAppearHere')}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </ContentPanel>
    </>
  );
}
