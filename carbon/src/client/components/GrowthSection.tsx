import {
  IconAtom as Atom,
  IconHexagon as Hexagon,
  IconShieldCheck as Shield,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useDocsVisibility } from '@/hooks/api';
import { cn } from '@/lib/utils';
import { FadeIn } from './FadeIn';
import { SectionHeading } from './SectionHeading';
import { Badge } from './ui/badge';
import { buttonVariants } from './ui/button';
import { Section } from './ui/section';

/*
 * The three deploy modes as cards like the plans on /pricing, with no price:
 * the same app runs in every mode, chosen per environment. A user's own plans
 * live on /pricing.
 */
const MODES = [
  { id: 'launch', icon: Hexagon, tone: 'panel-pale' },
  { id: 'supercharge', icon: Atom, tone: 'panel-brand' },
  { id: 'fortify', icon: Shield, tone: 'panel-accent' },
] as const;

export function GrowthSection() {
  const { t } = useTranslation();
  const { userDocsEnabled } = useDocsVisibility();

  // The CTA sends people to the getting-started guide. With user docs turned
  // off there is no guide to send them to, so the button falls back to signup
  // rather than pointing at a route that now 404s.
  const ctaHref = userDocsEnabled ? '/docs/getting-started' : '/signup';

  return (
    <Section id="grow" className="py-24 md:py-36">
      <div className="mx-auto max-w-7xl">
        <FadeIn className="mb-16">
          <SectionHeading
            mark="teal"
            title={t('landing.growth.headline')}
            highlight={t('landing.growth.headlineHighlight')}
          >
            {t('landing.growth.subheading')}
          </SectionHeading>
        </FadeIn>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          {MODES.map(({ id, icon: Icon, tone }, i) => (
            <FadeIn
              key={id}
              delay={i * 100}
              className={cn('rounded-[calc(var(--radius)*2)] border p-8 max-[22rem]:px-5', tone)}
            >
              <div className="mb-3 flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-[calc(var(--radius)*1.1)] bg-foreground text-background">
                  <Icon className="size-5" />
                </span>
                <h3 className="text-[1.4rem] tracking-[-0.035em]">
                  {t(`landing.growth.${id}.name`)}
                </h3>
              </div>
              {/* The deploy mode behind the benefit. */}
              <Badge variant="filled" className="h-5 px-2.5 font-normal">
                {t(`landing.growth.${id}.mode`)}
              </Badge>
              <p className="mt-6 border-t pt-6 text-muted-foreground text-sm">
                {t(`landing.growth.${id}.tagline`)}
              </p>
            </FadeIn>
          ))}
        </div>

        <div className="mt-12 flex justify-center">
          <Link to={ctaHref} className={buttonVariants({ size: 'lg' })}>
            {t('landing.growth.launch.cta')}
          </Link>
        </div>
      </div>
    </Section>
  );
}
