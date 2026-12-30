import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ActivityCard,
  DashboardFigures,
  DashboardGreeting,
  OrganizationsCard,
} from '@/components/DashboardParts';
import type { Notification } from '@/hooks/useNotifications';
import type { Membership } from '@/hooks/useOrganizations';
import i18n from '@/lib/i18n';

// The parts of the dashboard with sample data. Nothing wraps them here but a router, so a
// hook that needs a signed-in user or a query client breaks every test in this file.

const charts = vi.hoisted(() => ({ loaded: false }));
vi.mock('recharts', async (load) => {
  charts.loaded = true;
  return load();
});
const fetchMock = vi.fn();

const NOW = new Date('2026-12-29T09:30:00');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

const membership = (name: string, role: Membership['role']): Membership => ({
  id: name,
  role,
  organization: {
    id: name.toLowerCase(),
    name,
    slug: name.toLowerCase(),
    plan: 'FREE',
    created_at: '',
    updated_at: '',
  },
});
const MEMBERSHIPS = [
  membership('Acme', 'OWNER'),
  membership('Beta', 'ADMIN'),
  membership('Core', 'MEMBER'),
  membership('Delta', 'MEMBER'),
];
const notification = (title: string, createdAt: string): Notification => ({
  id: title,
  title,
  type: 'info',
  dismissible: true,
  createdAt,
});

const inRouter = (ui: React.ReactNode) => render(<MemoryRouter>{ui}</MemoryRouter>);
const figure = (label: string) =>
  screen.getByText(label).closest('[data-slot="card"]') as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  await i18n.changeLanguage('en');
});

describe('with data', () => {
  it('shows it, without a request and without the chart library', async () => {
    inRouter(
      <>
        <DashboardGreeting name="Jane Doe" email="jane@example.com" plan="Pro" />
        <DashboardFigures
          plan={{ data: { name: 'Pro', isFree: false, isActive: true } }}
          memberships={{ data: MEMBERSHIPS }}
          selected={MEMBERSHIPS[1]}
          notifications={{ data: [notification('Backup finished', minutesAgo(5))] }}
        />
        <OrganizationsCard memberships={{ data: MEMBERSHIPS }} />
        <ActivityCard notifications={{ data: [notification('Hello', minutesAgo(5))] }} />
      </>
    );

    expect(screen.getByText('Good morning, Jane!')).toBeInTheDocument();
    expect(screen.queryByText(/jane@/)).toBeNull();
    expect(screen.getByText('Tuesday, December 29')).toBeInTheDocument();
    expect(figure('Current plan')).toHaveTextContent('ProActive');
    expect(figure('Organizations')).toHaveTextContent('4Active: Beta');
    expect(figure('Notifications')).toHaveTextContent('1unread message');
    expect(figure('Your role')).toHaveTextContent('AdminBeta');
    expect(screen.getByRole('link', { name: /Acme/ })).toHaveAttribute(
      'href',
      '/organizations/acme/details'
    );

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(charts.loaded).toBe(false);
  });

  it('greets a person without a name by the first part of the address', () => {
    inRouter(<DashboardGreeting name="  " email="jane@example.com" />);
    expect(screen.getByText('Good morning, jane!')).toBeInTheDocument();
  });

  it('gives the letters of the organizations the three panels in turn', () => {
    inRouter(<OrganizationsCard memberships={{ data: MEMBERSHIPS }} />);
    const panels = ['A', 'B', 'C', 'D'].map(
      (letter) => /panel-\w+/.exec(screen.getByText(letter).className)?.[0]
    );
    expect(panels).toEqual(['panel-brand', 'panel-accent', 'panel-contrast', 'panel-brand']);
  });

  it.each([
    [0.4, 'just now'],
    [5, '5m ago'],
    [180, '3h ago'],
    [60 * 24 * 3, '3d ago'],
    [60 * 24 * 40, 'Nov 19'],
  ])('says when something happened %d minutes ago: %s', (minutes, text) => {
    inRouter(<ActivityCard notifications={{ data: [notification('Hello', minutesAgo(minutes))] }} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('writes dates and times in the chosen language', async () => {
    i18n.addResourceBundle('de', 'translation', { dashboard: { title: 'Übersicht' } });
    await i18n.changeLanguage('de');
    inRouter(
      <>
        <DashboardGreeting name="Jane" email="jane@example.com" />
        <ActivityCard notifications={{ data: [notification('Hello', minutesAgo(180))] }} />
      </>
    );
    expect(screen.getByText('Dienstag, 29. Dezember')).toBeInTheDocument();
    expect(screen.getByText(/^vor 3 /)).toBeInTheDocument();
  });
});

describe('without data', () => {
  const figures = (state: { data: undefined; isLoading?: boolean }) => (
    <DashboardFigures plan={state} memberships={state} notifications={state} />
  );
  const lists = (state: { data: [] | undefined; isLoading?: boolean }) => (
    <>
      <OrganizationsCard memberships={state} />
      <ActivityCard notifications={state} />
    </>
  );
  const NOTHING_YET = /no organizations yet|caught up|none yet|no active org/i;
  const FAILED = /could not be loaded/i;

  it('says what could not be loaded, and never that there is nothing', () => {
    inRouter(
      <>
        {figures({ data: undefined })}
        {lists({ data: undefined })}
      </>
    );
    for (const label of ['Current plan', 'Organizations', 'Notifications', 'Your role']) {
      expect(within(figure(label)).getByText('Could not be loaded')).toBeInTheDocument();
    }
    expect(screen.getByText('Your organizations could not be loaded.')).toBeInTheDocument();
    expect(screen.getByText('Your notifications could not be loaded.')).toBeInTheDocument();
    expect(screen.queryByText(NOTHING_YET)).toBeNull();
  });

  it('says neither while it loads', () => {
    inRouter(
      <>
        {figures({ data: undefined, isLoading: true })}
        {lists({ data: undefined, isLoading: true })}
      </>
    );
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.queryByText(NOTHING_YET)).toBeNull();
  });

  it('says that there is nothing when the lists are empty', () => {
    inRouter(lists({ data: [] }));
    expect(screen.getByText('No organizations yet')).toBeInTheDocument();
    expect(screen.getByText("You're all caught up")).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});
