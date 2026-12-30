import { IconArrowRight as ArrowRightIcon } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useDocsVisibility } from '@/hooks/api';
import { isDocsHrefVisible } from '@/lib/docs-links';
import { cn } from '@/lib/utils';
import { DashboardPreview } from '../DashboardPreview';
import { Badge } from '../ui/badge';
import { LinkButton, type LinkButtonProps } from '../ui/link-button';
import { Section } from '../ui/section';

/*
 * Marketing hero. Adapted from Launch UI (MIT) for Vite: lucide -> Tabler,
 * next/* removed, and the content genericized as a starting point for the
 * generated app. The default copy is `home.hero.*` in the locale files;
 * replace it and the mockup with your own.
 */

interface HeroButtonProps extends Omit<LinkButtonProps, 'children'> {
  text: string;
}

interface HeroProps {
  title?: string;
  description?: string;
  /** In a glass frame that the end of the panel cuts off. */
  mockup?: ReactNode | false;
  badge?: ReactNode | false;
  buttons?: HeroButtonProps[] | false;
  className?: string;
}

export default function Hero({
  title: titleProp,
  description: descriptionProp,
  mockup: mockupProp,
  badge: badgeProp,
  buttons: buttonsProp,
  className,
}: HeroProps) {
  const { t } = useTranslation();
  const docsVisibility = useDocsVisibility();

  const title = titleProp ?? t('home.hero.title');
  const description = descriptionProp ?? t('home.hero.description');
  const buttons: HeroButtonProps[] | false = buttonsProp ?? [
    { href: '/signup', text: t('home.hero.primaryCta') },
    { href: '/docs', text: t('home.hero.docsCta'), variant: 'outline' },
  ];
  const badge = badgeProp ?? (
    <Badge variant="filled" className="h-7.25 px-3 text-sm">
      {t('home.hero.badge')}
    </Badge>
  );
  const mockup = mockupProp ?? (
    // The window of the app goes on below the end of the panel, on a phone right after the
    // greeting. With `min-h-0` it is cut off there and does not make the box higher.
    <div className="aspect-6/5 min-h-0 overflow-clip md:aspect-9/5">
      <DashboardPreview className="h-5/4" />
    </div>
  );

  // The default "View docs" CTA disappears with user docs turned off; the
  // primary "Get started" button carries the section on its own.
  const visibleButtons =
    buttons === false ? false : buttons.filter((b) => isDocsHrefVisible(b.href, docsVisibility));

  return (
    <Section
      tone="brand"
      className={cn(
        'mt-0 mb-[12px] px-3.25 pt-9.75 lg:mt-0 lg:mb-[20px] lg:pt-17.25',
        // Cuts the frame off at the panel's outer edge. `overflow` would stop at its border. A
        // layer of its own keeps the panel from shining through the last row of pixels.
        '[clip-path:inset(0_round_calc(var(--radius)*2.2))] will-change-transform lg:[clip-path:inset(0_round_calc(var(--radius)*2.8))]',
        className
      )}
    >
      <div className="mx-auto flex max-w-page flex-col items-center gap-4.5 text-center lg:gap-5.75">
        {badge !== false && badge}
        <h1 className="max-w-[45.5rem] text-[2.45rem] leading-[1.02] tracking-[-0.042em] lg:text-[4.22rem]">
          {title}
        </h1>
        <p className="max-w-[34.5rem] text-balance text-[0.95rem] leading-[1.55] lg:text-xl lg:leading-[1.4]">
          {description}
        </p>
        {visibleButtons !== false && visibleButtons.length > 0 && (
          <div className="flex flex-wrap justify-center gap-4">
            {visibleButtons.map((button) => (
              <LinkButton
                key={`${button.href}-${button.text}`}
                variant={button.variant}
                href={button.href}
                icon={button.icon}
                iconRight={button.iconRight ?? <ArrowRightIcon className="ml-2 size-4" />}
              >
                {button.text}
              </LinkButton>
            ))}
          </div>
        )}
        {mockup !== false && (
          <div className="glass mt-12 -mb-1 w-full rounded-t-[calc(var(--radius)*2.1)] px-1.75 pt-1.75 lg:rounded-t-[calc(var(--radius)*2.6)] lg:px-2.75 lg:pt-2.75">
            <div className="overflow-hidden rounded-t-xl lg:rounded-t-[calc(var(--radius)*1.6)]">
              {mockup}
            </div>
          </div>
        )}
      </div>
    </Section>
  );
}
