import {
  IconCreditCard,
  IconLanguage,
  IconLayoutDashboard,
  IconShieldLock,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { cn } from '@/lib/utils';
import { SectionHeading } from '../SectionHeading';
import {
  FeatureItem,
  FeatureItemDescription,
  FeatureItemIcon,
  FeatureItemTitle,
} from '../ui/feature-item';
import { Section } from '../ui/section';

/*
 * Feature grid. Adapted from Launch UI's "items" section (MIT) for Vite:
 * lucide -> Tabler icons, and the copy genericized as a starting point for the
 * generated app. The default copy is `home.features.*` in the locale files;
 * swap these for the capabilities that matter to your product.
 */

interface FeatureProps {
  title: string;
  description: string;
  icon: ReactNode;
}

interface FeaturesProps {
  title?: string;
  items?: FeatureProps[] | false;
  className?: string;
}

export default function Features({ title: titleProp, items: itemsProp, className }: FeaturesProps) {
  const { t } = useTranslation();
  const title = titleProp ?? t('home.features.title');
  const items: FeatureProps[] | false = itemsProp ?? [
    {
      title: t('home.features.auth.title'),
      description: t('home.features.auth.description'),
      icon: <IconShieldLock stroke={1.6} />,
    },
    {
      title: t('home.features.billing.title'),
      description: t('home.features.billing.description'),
      icon: <IconCreditCard stroke={1.6} />,
    },
    {
      title: t('home.features.admin.title'),
      description: t('home.features.admin.description'),
      icon: <IconLayoutDashboard stroke={1.6} />,
    },
    {
      title: t('home.features.docs.title'),
      description: t('home.features.docs.description'),
      icon: <IconLanguage stroke={1.6} />,
    },
  ];
  return (
    <Section tone="deep" className={cn('px-4.25 py-13 lg:px-4.25 lg:pt-20 lg:pb-19', className)}>
      <SectionHeading size="home" title={title} />
      {items !== false && items.length > 0 && (
        <div className="mx-auto mt-13 grid max-w-[64.5rem] gap-9.25 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4 lg:gap-x-2 xl:gap-x-4">
          {items.map((item) => (
            <FeatureItem key={item.title}>
              <FeatureItemTitle>
                <FeatureItemIcon>{item.icon}</FeatureItemIcon>
                {item.title}
              </FeatureItemTitle>
              <FeatureItemDescription>{item.description}</FeatureItemDescription>
            </FeatureItem>
          ))}
        </div>
      )}
    </Section>
  );
}
