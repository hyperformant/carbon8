import { IconArrowRight } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';

import { SectionHeading } from '../SectionHeading';
import { LinkButton, type LinkButtonProps } from '../ui/link-button';
import { Section } from '../ui/section';

/*
 * Closing call-to-action. Adapted from Launch UI (MIT) for Vite: siteConfig
 * removed and links inlined.
 */

interface CTAButtonProps extends Omit<LinkButtonProps, 'children'> {
  text: string;
}

interface CTAProps {
  title?: string;
  buttons?: CTAButtonProps[] | false;
  className?: string;
}

export default function CTA({ title: titleProp, buttons: buttonsProp, className }: CTAProps) {
  const { t } = useTranslation();
  const title = titleProp ?? t('home.cta.title');
  const buttons: CTAButtonProps[] | false = buttonsProp ?? [
    {
      href: '/signup',
      text: t('home.cta.button'),
      iconRight: <IconArrowRight className="ml-2 size-4" />,
    },
  ];
  return (
    <Section tone="brand" className={cn('py-13 lg:py-22', className)}>
      <SectionHeading size="home" title={title} />
      {buttons !== false && buttons.length > 0 && (
        <div className="mt-6 flex flex-wrap justify-center gap-4 lg:mt-8">
          {buttons.map((button) => (
            <LinkButton
              key={`${button.href}-${button.text}`}
              variant={button.variant}
              href={button.href}
              icon={button.icon}
              iconRight={button.iconRight}
            >
              {button.text}
            </LinkButton>
          ))}
        </div>
      )}
    </Section>
  );
}
