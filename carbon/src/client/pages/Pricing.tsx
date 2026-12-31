import { catalogTiers, formatPlanPrice, formatTierPrice, plans } from '@shared/pricing';
import { useTranslation } from 'react-i18next';
import { Nav } from '@/components/Nav';
import { PriceCard, PriceCards } from '@/components/PriceCard';
import { SEO } from '@/components/SEO';
import FooterSection from '@/components/sections/footer';

export default function Pricing() {
  const { t } = useTranslation();
  const ctaLabel = (name: string, free: boolean) =>
    free ? t('pricing.getStarted') : t('pricing.choose', { name });

  // The plans of the billing provider once it is set up, else the demo plans.
  const cards =
    catalogTiers.length > 0
      ? catalogTiers.map((tier) => ({
          key: tier.priceId,
          name: tier.name,
          description: tier.description,
          price: formatTierPrice(tier),
          features: tier.features.map((text) => ({ text, included: true })),
          cta: { label: ctaLabel(tier.name, tier.amount === 0), href: '/signup' },
        }))
      : plans.map((plan) => ({
          key: plan.id,
          name: plan.name,
          description: plan.description,
          price: formatPlanPrice(plan),
          features: plan.features,
          cta: { label: ctaLabel(plan.name, plan.id === 'free'), href: '/signup' },
          popular: plan.popular,
        }));

  return (
    <>
      <Nav />
      <SEO title={t('pricing.title')} description={t('pricing.seoDescription')} />

      <main className="mx-auto max-w-6xl px-6 pt-32 pb-24">
        <h1 className="text-center text-[2.22rem] leading-[1.08] tracking-[-0.04em] lg:text-[3.33rem]">
          {t('pricing.heading')}
        </h1>
        <p className="mx-auto mt-4 mb-16 max-w-[31.5rem] text-balance text-center text-lg text-muted-foreground lg:mt-3 lg:text-pretty">
          {t('pricing.subheading')}
        </p>

        <PriceCards>
          {cards.map(({ key, ...card }, index) => (
            <PriceCard key={key} index={index} {...card} />
          ))}
        </PriceCards>
      </main>

      <FooterSection />
    </>
  );
}
