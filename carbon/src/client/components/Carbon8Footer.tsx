import {
  IconBrandDiscord,
  IconBrandGithub,
  IconBrandNpm,
  IconShieldCheck,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { PROJECT_DISPLAY_NAME, Wordmark } from '@/components/Logo';
import { useDocsVisibility } from '@/hooks/api';
import { isDocsHrefVisible } from '@/lib/docs-links';
import { IconColumn, LinkColumn } from './sections/footer';

/*
 * Footer for Carbon8's own page (/carbon8). Every other public page has the
 * generic one (components/sections/footer.tsx), whose columns this one lays out
 * for its own links: Product, Company and a Developers column of icon buttons.
 * Links to docs routes that are switched off are filtered out.
 */

export function Carbon8Footer() {
  const { t } = useTranslation();
  const docsVisibility = useDocsVisibility();

  const devServices = [
    {
      label: 'GitHub',
      href: 'https://github.com/hyperformant/carbon8/',
      icon: <IconBrandGithub className="size-5" />,
    },
    {
      label: 'npm',
      href: 'https://www.npmjs.com/package/carbon8',
      icon: <IconBrandNpm className="size-5" />,
    },
    {
      label: 'Discord',
      href: 'https://discord.gg/up8Z9sX6M6',
      icon: <IconBrandDiscord className="size-5" />,
    },
    {
      label: t('landing.footer.security'),
      href: 'https://github.com/hyperformant/carbon8/blob/main/SECURITY.md',
      icon: <IconShieldCheck className="size-5" />,
    },
  ];

  const columns = [
    {
      title: t('landing.footer.groups.product'),
      links: [
        { text: t('landing.footer.pricing'), href: '/pricing' },
        { text: t('landing.footer.blog'), href: '/blog' },
        { text: t('landing.footer.changelog'), href: '/changelog' },
        { text: t('landing.footer.userDocs'), href: '/docs' },
        { text: t('landing.footer.apiDocs'), href: '/api/docs' },
      ],
    },
    {
      title: t('landing.footer.groups.company'),
      links: [
        { text: t('landing.footer.contact'), href: '/contact' },
        { text: t('landing.footer.privacy'), href: '/privacy' },
        { text: t('landing.footer.terms'), href: '/terms' },
      ],
    },
  ];

  const visibleColumns = columns
    .map((column) => ({
      ...column,
      links: column.links.filter((link) => isDocsHrefVisible(link.href, docsVisibility)),
    }))
    .filter((column) => column.links.length > 0);

  return (
    <footer className="mx-auto max-w-7xl px-6 py-16">
      <div className="grid grid-cols-2 gap-x-8 gap-y-12 md:grid-cols-12">
        <div className="col-span-2 md:col-span-3 lg:col-span-4">
          <Link to="/" aria-label={PROJECT_DISPLAY_NAME} className="tap-area relative inline-block">
            <Wordmark />
          </Link>
        </div>
        {visibleColumns.map((column) => (
          <div key={column.title} className="md:col-span-3">
            <LinkColumn {...column} />
          </div>
        ))}
        <div className="md:col-span-3 lg:col-span-2">
          <IconColumn title={t('landing.footer.groups.developers')} links={devServices} />
        </div>
      </div>
    </footer>
  );
}
