import { useTheme } from 'next-themes';
import { useTranslation } from 'react-i18next';
import agenticDarkUrl from '../assets/pillars/agentic-dark.svg';
import agenticLightUrl from '../assets/pillars/agentic-light.svg';
import agnosticDarkUrl from '../assets/pillars/agnostic-dark.svg';
import agnosticLightUrl from '../assets/pillars/agnostic-light.svg';
import groundedDarkUrl from '../assets/pillars/grounded-dark.svg';
import groundedLightUrl from '../assets/pillars/grounded-light.svg';
import sovereignDarkUrl from '../assets/pillars/sovereign-dark.svg';
import sovereignLightUrl from '../assets/pillars/sovereign-light.svg';
import { FadeIn } from './FadeIn';
import { SectionHeading } from './SectionHeading';
import { Section } from './ui/section';

/**
 * The four pillars as a ledger, not a card grid. Registry order (Sovereign,
 * Agnostic, Grounded, Agentic) is pinned by
 * tests/unit/docs/terminology-census.test.ts. Each row: name left, definition
 * and belief line right, the pillar's mark (assets/pillars/, light/dark pairs;
 * the name is the label) on a center spine. The spine is a piece above and one
 * below each mark, so the marks need no fill to hide a line behind them.
 * No numbering: the pillars are independent guarantees, not a sequence.
 */

const PILLAR_KEYS = ['sovereign', 'agnostic', 'grounded', 'agentic'] as const;

const PILLAR_MARKS: Record<(typeof PILLAR_KEYS)[number], { light: string; dark: string }> = {
  sovereign: { light: sovereignLightUrl, dark: sovereignDarkUrl },
  agnostic: { light: agnosticLightUrl, dark: agnosticDarkUrl },
  grounded: { light: groundedLightUrl, dark: groundedDarkUrl },
  agentic: { light: agenticLightUrl, dark: agenticDarkUrl },
};

// The marks alternate the two brand accents down the spine (teal, magenta,
// teal, magenta); each tagline takes its own mark's accent so the pair reads
// as one unit.
const PILLAR_ACCENT: Record<(typeof PILLAR_KEYS)[number], string> = {
  sovereign: 'text-primary',
  agnostic: 'text-secondary-accent',
  grounded: 'text-primary',
  agentic: 'text-secondary-accent',
};

export function PillarsSection() {
  const { t } = useTranslation();
  const { resolvedTheme } = useTheme();
  const markTheme = resolvedTheme === 'light' ? 'light' : 'dark';
  const spine = <div className="hidden w-px flex-1 bg-border md:block" />;

  return (
    <Section id="pillars" className="py-24 md:py-36">
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <SectionHeading
            title={t('landing.pillars.headline')}
            highlight={t('landing.pillars.headlineHighlight')}
          />
        </FadeIn>

        <div className="mt-16 md:mt-20">
          {PILLAR_KEYS.map((key) => (
            <FadeIn
              key={key}
              className="grid gap-5 py-8 md:grid-cols-12 md:items-center md:gap-10 md:py-0"
            >
              <h3 className="text-4xl tracking-[-0.035em] md:col-span-5 md:py-14 md:text-right md:text-5xl lg:text-6xl">
                {t(`landing.pillars.${key}.name`)}
              </h3>

              <div className="order-first flex md:order-none md:col-span-2 md:h-full md:flex-col md:items-center">
                {spine}
                <img
                  src={PILLAR_MARKS[key][markTheme]}
                  alt=""
                  className="size-16 md:my-4 md:size-24"
                />
                {spine}
              </div>

              <div className="max-w-xl md:col-span-5 md:py-14">
                <p
                  className={`font-mono text-xs uppercase tracking-[0.18em] ${PILLAR_ACCENT[key]}`}
                >
                  {t(`landing.pillars.${key}.definition`)}
                </p>
                <p className="mt-3 text-muted-foreground leading-relaxed md:text-lg">
                  {t(`landing.pillars.${key}.belief`)}
                </p>
              </div>
            </FadeIn>
          ))}
        </div>
      </div>
    </Section>
  );
}
