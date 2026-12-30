import type { PlanId } from '@shared/pricing';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useSubscription } from '@/hooks/api';

const planHierarchy: Record<PlanId, number> = {
  free: 0,
  starter: 1,
  pro: 2,
};

interface PlanGateProps {
  plan: PlanId;
  children: ReactNode;
  fallback?: ReactNode;
}

/**
 * Gate content behind a minimum plan requirement. The fallback is for someone whose plan is
 * known to be too low: a plan that still loads shows nothing, one that could not be loaded
 * says so.
 *
 * Usage:
 *   <PlanGate plan="pro">
 *     <SecretFeature />
 *   </PlanGate>
 *
 *   <PlanGate plan="starter" fallback={<UpgradePrompt />}>
 *     <PaidFeature />
 *   </PlanGate>
 */
export function PlanGate({ plan, children, fallback = null }: PlanGateProps) {
  const { t } = useTranslation();
  const { planId, isActive, isPending, isLoadingError } = useSubscription();

  const hasAccess = isActive ? planHierarchy[planId] >= planHierarchy[plan] : plan === 'free';

  if (hasAccess) return <>{children}</>;
  if (isPending) return null;
  if (isLoadingError) return <p className="text-destructive">{t('billing.planFailed')}</p>;
  return <>{fallback}</>;
}
