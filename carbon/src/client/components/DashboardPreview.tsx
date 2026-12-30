/**
 * The dashboard as a picture on the public pages. It is the real one with sample data, so it has
 * the owner's colors, logo and language. `app-window` (index.css) gives it the colors of an app
 * page, whatever it lies on. It fills the box around it.
 */

import { catalogTiers, getPlan } from '@shared/pricing';
import { IconLayoutSidebar as PanelLeft } from '@tabler/icons-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Membership } from '@/hooks/useOrganizations';
import { linksForArea } from '@/lib/navigation';
import { cn } from '@/lib/utils';
import {
  ActivityCard,
  DashboardFigures,
  DashboardGreeting,
  OrganizationsCard,
} from './DashboardParts';
import { DockedMenu, type NavigationProps } from './navigation/DockedMenu';
import { PhoneMenu } from './navigation/PhoneMenu';
import { Button } from './ui/button';

const PERSON = { name: 'Sam Rivera', email: 'sam@example.com' };

const MEMBERSHIPS = (
  [
    ['Pantrykeep', 'pantrykeep', 'OWNER'],
    ['Night Owl Pizza', 'night-owl-pizza', 'ADMIN'],
    ['Pickle and Rye', 'pickle-and-rye', 'MEMBER'],
  ] as const
).map(
  ([name, slug, role]): Membership => ({
    id: slug,
    role,
    organization: { id: slug, name, slug, plan: 'PRO', created_at: '', updated_at: '' },
  })
);

/** What happened, and how many hours ago. The texts are `dashboard.sample` in the locale files. */
const ACTIVITY = [
  ['warning', 'payment', 1],
  ['success', 'backup', 9],
  ['info', 'member', 28],
] as const;

/** The least width with the menu beside the page. A smaller window has the phone's layout. */
const WIDE = 1024;

/**
 * How wide the window of the app is that a frame of this width shows, in px. On a computer it is
 * at least two thirds as large as life, so its text can be read, and on a phone never larger.
 */
function windowFor(frame: number): number {
  const wide = Math.min(1440, frame * 1.5);
  return wide < WIDE ? Math.max(390, frame) : wide;
}

export function DashboardPreview({ className }: { className?: string }) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const [{ width, scale }, setWindow] = useState({ width: 390, scale: 1 });
  const phone = width < WIDE;

  // Before the first paint, and again when the frame gets another width.
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => {
      // It is rounded. With one more the drawing never ends before its frame.
      const frame = element.clientWidth + 1;
      const width = windowFor(frame);
      // A rem is 16px in the app, and here 18px, or more with larger text.
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      setWindow({ width, scale: frame / ((width / 16) * rem) || 1 });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const selected = MEMBERSHIPS[0];
  const memberships = { data: MEMBERSHIPS };
  const notifications = {
    data: ACTIVITY.map(([type, event, hours]) => ({
      id: event,
      type,
      title: t(`dashboard.sample.${event}.title`),
      message: t(`dashboard.sample.${event}.message`),
      dismissible: true,
      createdAt: new Date(Date.now() - hours * 3_600_000).toISOString(),
    })),
  };
  // As on /pricing: the owner's products, and until there are any the sample plans.
  const plan = catalogTiers.at(-1)?.name ?? getPlan('pro')?.name ?? '';
  const menu: NavigationProps = {
    current: '/dashboard',
    links: linksForArea('app', t),
    switcher: {
      organizations: MEMBERSHIPS.map(({ organization }) => organization),
      selected: selected.organization,
      onSelect: () => {},
      onCreate: async () => {},
    },
    account: { ...PERSON, isSuperAdmin: false, onSignOut: () => {} },
  };

  return (
    <div
      ref={root}
      inert
      aria-hidden="true"
      // A search result does not quote the sample data.
      data-nosnippet=""
      className={cn(
        // The bars at the top of this page are not in the picture.
        'app-window relative isolate h-full overflow-hidden bg-background text-left text-foreground [--top-strip-h:0px]',
        className
      )}
    >
      <div
        className={cn('absolute top-0 left-0 flex origin-top-left text-base', phone && 'flex-col')}
        style={{ width: `${width / 16}rem`, height: `${100 / scale}%`, scale }}
      >
        {phone ? (
          <PhoneMenu from="left" {...menu} />
        ) : (
          // AppSidebar without ui/sidebar, whose parts stand at the edge of the browser's window.
          <div className="flex w-60 shrink-0 flex-col gap-4 border-r border-sidebar-border bg-sidebar p-3 text-sidebar-foreground">
            <DockedMenu
              {...menu}
              action={
                <Button variant="ghost" size="icon-sm" className="text-muted-foreground">
                  <PanelLeft />
                </Button>
              }
            />
          </div>
        )}
        <div className={cn('min-w-0 flex-1', phone ? 'px-4 pt-6' : 'px-8 pt-10')}>
          <p className="text-2xl font-semibold tracking-tight">{t('dashboard.title')}</p>
          <div className="@container mt-6 space-y-8">
            <DashboardGreeting {...PERSON} plan={plan} />
            <DashboardFigures
              plan={{ data: { name: plan, isFree: false, isActive: true } }}
              memberships={memberships}
              selected={selected}
              notifications={notifications}
            />
            <div className="grid gap-6 @4xl:grid-cols-2">
              <OrganizationsCard memberships={memberships} />
              <ActivityCard notifications={notifications} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
