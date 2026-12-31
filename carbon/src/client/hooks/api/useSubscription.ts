import { getPlan, type PlanId } from '@shared/pricing';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ApiError, apiJson } from '@/lib/api';

export interface Subscription {
  id: string;
  status: string;
  priceId: string;
  /** `free` for a price that is not one of ours, an old one for example. */
  planId: PlanId;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** Null, like the price, when the payment provider could not be reached. */
  product: {
    id: string;
    name: string;
    description?: string;
  } | null;
  price: {
    id: string;
    unitAmount: number;
    currency: string;
    interval: string;
  } | null;
}

export interface SubscriptionResponse {
  subscription: Subscription | null;
  status: string;
}

async function fetchSubscription(
  type: 'user' | 'organization',
  organizationId?: string
): Promise<SubscriptionResponse> {
  const params = new URLSearchParams({ type });
  if (organizationId) params.set('organizationId', organizationId);
  try {
    return await apiJson<SubscriptionResponse>(
      `/api/v1/billing/subscription?${params}`,
      {},
      'Failed to fetch subscription'
    );
  } catch (err) {
    // An app without billing has no subscriptions, which is an answer. The text tells it
    // from the 503 of a proxy whose server is down (billing-routes.test.ts pins it).
    if (err instanceof ApiError && err.message === 'Billing is not configured') {
      return { subscription: null, status: 'none' };
    }
    throw err;
  }
}

export const subscriptionQueryKey = (type: 'user' | 'organization', organizationId?: string) =>
  ['subscription', type, organizationId ?? 'self'] as const;

export function useSubscription(options?: {
  type?: 'user' | 'organization';
  organizationId?: string;
}) {
  const { t, i18n } = useTranslation();
  const type = options?.type ?? 'user';
  const organizationId = options?.organizationId;

  const query = useQuery({
    queryKey: subscriptionQueryKey(type, organizationId),
    queryFn: () => fetchSubscription(type, organizationId),
    staleTime: 2 * 60 * 1000,
    gcTime: 5 * 60 * 1000,
  });

  const subscription = query.data?.subscription ?? null;
  // What the subscription opens, as on the server (requirePlan): nothing, with a price that
  // is not one of ours. Its customer still pays, so they are not on the free plan either.
  const planId: PlanId = subscription?.planId ?? 'free';
  const isFree = !!query.data && !subscription;
  const plan = isFree || planId !== 'free' ? getPlan(planId) : undefined;
  const price = subscription?.price;
  const isActive = subscription?.status === 'active' || subscription?.status === 'trialing';

  return {
    ...query,
    subscription,
    planId,
    /** Which of our plans they are on, once that is known. */
    plan,
    planName: plan?.name ?? subscription?.product?.name ?? t('billing.yourPlan'),
    /** What they pay, "$29/mo", when the provider could be reached. */
    priceLabel:
      price &&
      t(`billing.per.${price.interval}`, {
        price: new Intl.NumberFormat(i18n.resolvedLanguage, {
          style: 'currency',
          currency: price.currency,
          trailingZeroDisplay: 'stripIfInteger',
        }).format(price.unitAmount / 100),
      }),
    /** True once it is known that there is no subscription. */
    isFree,
    isActive,
    isTrialing: subscription?.status === 'trialing',
    isCanceling: subscription?.cancelAtPeriodEnd ?? false,
  };
}
