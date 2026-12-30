import { IconUser, IconUsers } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

import { PriceCard, PriceCards } from '../PriceCard';
import { SectionHeading } from '../SectionHeading';
import { Section } from '../ui/section';

/*
 * Pricing section. Adapted from Launch UI (MIT) for Vite: siteConfig removed,
 * lucide -> Tabler icons, and reframed from Launch UI's one-time purchase into
 * monthly subscription tiers (Starter / Pro / Team). The default copy is
 * `home.pricing.*` in the locale files.
 */

interface PlanProps {
  name: string;
  icon?: ReactNode;
  description: string;
  /** Dollars per month. */
  price: number;
  priceNote: string;
  cta: { label: string; href: string };
  features: string[];
  popular?: boolean;
}

interface PricingProps {
  title?: string;
  description?: string | false;
  plans?: PlanProps[] | false;
  className?: string;
}

export default function Pricing({
  title: titleProp,
  description: descriptionProp,
  plans: plansProp,
  className,
}: PricingProps) {
  const { t } = useTranslation();
  const title = titleProp ?? t('home.pricing.title');
  const description = descriptionProp ?? t('home.pricing.description');
  const plans: PlanProps[] | false = plansProp ?? [
    {
      name: t('home.pricing.starter.name'),
      description: t('home.pricing.starter.description'),
      price: 0,
      priceNote: t('home.pricing.starter.priceNote'),
      cta: { label: t('home.pricing.starter.cta'), href: '/signup' },
      features: [
        t('home.pricing.starter.feature1'),
        t('home.pricing.starter.feature2'),
        t('home.pricing.starter.feature3'),
      ],
    },
    {
      name: t('home.pricing.pro.name'),
      icon: <IconUser className="size-4" />,
      description: t('home.pricing.pro.description'),
      price: 29,
      priceNote: t('home.pricing.pro.priceNote'),
      cta: { label: t('home.pricing.pro.cta'), href: '/signup' },
      features: [
        t('home.pricing.pro.feature1'),
        t('home.pricing.pro.feature2'),
        t('home.pricing.pro.feature3'),
        t('home.pricing.pro.feature4'),
      ],
      popular: true,
    },
    {
      name: t('home.pricing.team.name'),
      icon: <IconUsers className="size-4" />,
      description: t('home.pricing.team.description'),
      price: 99,
      priceNote: t('home.pricing.team.priceNote'),
      cta: { label: t('home.pricing.team.cta'), href: '/signup' },
      features: [
        t('home.pricing.team.feature1'),
        t('home.pricing.team.feature2'),
        t('home.pricing.team.feature3'),
        t('home.pricing.team.feature4'),
      ],
    },
  ];

  return (
    <Section className={cn('px-5.25 py-15 lg:px-6 lg:pt-22 lg:pb-23', className)}>
      <SectionHeading size="home" title={title}>
        {description}
      </SectionHeading>
      {plans !== false && plans.length > 0 && (
        <PriceCards
          className={cn(
            'mt-12 [--gap:2rem]',
            plans.length === 4 ? 'max-w-page' : 'max-w-[52.75rem]'
          )}
        >
          {plans.map((plan, index) => (
            <PriceCard
              key={plan.name}
              layout="short"
              index={index}
              name={plan.name}
              icon={plan.icon}
              description={plan.description}
              price={<Price amount={plan.price} />}
              note={plan.priceNote}
              cta={plan.cta}
              features={plan.features.map((text) => ({ text, included: true }))}
              popular={plan.popular}
            />
          ))}
        </PriceCards>
      )}
    </Section>
  );
}

function Price({ amount }: { amount: number }) {
  const { t } = useTranslation();
  return (
    <div className="wrap-anywhere flex flex-wrap items-center gap-x-3">
      <span className="flex items-baseline gap-1">
        <span className="font-bold text-2xl text-muted-foreground tracking-normal">$</span>
        {amount}
      </span>
      <span className="flex min-h-10 flex-col font-normal text-sm tracking-normal">
        {amount > 0 ? (
          <>
            <span>{t('home.pricing.perMonth')}</span>
            <span className="text-muted-foreground">{t('home.pricing.billedMonthly')}</span>
          </>
        ) : (
          t('home.pricing.free')
        )}
      </span>
    </div>
  );
}
