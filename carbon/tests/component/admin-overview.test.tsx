/**
 * The admin Overview over a stubbed fetch: the platform's figures with their
 * change since last month, and the security figures of the last hour. A figure
 * that could not be loaded says so, without the arrow of a change next to it, and
 * so does the setup card, which stays while a later read fails.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import '@/lib/i18n';
import AdminDashboard from '@/pages/admin/Dashboard';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const STATS = {
  users: {
    total: 1284,
    newThisMonth: 48,
    newLastMonth: 32,
    activeThisMonth: 610,
    activeLastMonth: 640,
    weeklySignups: [
      { week: '2026-12-14', count: 9 },
      { week: '2026-12-21', count: 14 },
    ],
  },
  orgs: { total: 96, newThisMonth: 0, newLastMonth: 4 },
};

const EVENTS = {
  minutes: [],
  counts: { failed_login: [1, 5, 2], rate_limited: [0, 0, 0], unauthorized: [3], forbidden: [] },
};

const SETUP = {
  email: true,
  oauth: false,
  analytics: false,
  payments: false,
  deployed: false,
  billingOptOut: false,
};

let answers: Record<string, unknown>;

beforeEach(() => {
  answers = {
    '/api/v1/admin/stats': STATS,
    '/api/v1/admin/security-events': EVENTS,
    '/api/v1/admin/setup': SETUP,
  };
  // Nothing can be changed here.
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) =>
    answers[path] && (init?.method ?? 'GET') === 'GET'
      ? Response.json(answers[path])
      : Response.json({ error: 'Database is down' }, { status: 500 })
  );
});

afterEach(() => vi.unstubAllGlobals());

function renderOverview() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/dashboard']}>
        <AdminDashboard />
      </MemoryRouter>
    </QueryClientProvider>
  );
  return client;
}

const figure = (label: string) =>
  screen.getByText(label).closest('[data-slot="card"]') as HTMLElement;
const arrow = (label: string) =>
  /trending-\w+/.exec(figure(label).querySelector('.size-3')?.getAttribute('class') ?? '')?.[0];

it('shows each figure with its change since last month', async () => {
  renderOverview();
  expect(await screen.findByText('1,284')).toBeInTheDocument();
  expect(figure('Total users')).toHaveTextContent('1,284+50.0%');
  expect(arrow('Total users')).toBe('trending-up');
  expect(figure('New signups')).toHaveTextContent('48+16 vs last month');
  expect(figure('Active users')).toHaveTextContent('610-30 vs last month');
  expect(arrow('Active users')).toBe('trending-down');
  // Nothing changed, so no arrow.
  expect(figure('Organizations')).toHaveTextContent('960 new this month');
  expect(arrow('Organizations')).toBeUndefined();
});

it('adds up the security events of the last hour and names the busiest minute', async () => {
  renderOverview();
  expect(await screen.findByText('last hour, peak 5 a minute')).toBeInTheDocument();
  expect(figure('Wrong passwords')).toHaveTextContent('8last hour, peak 5 a minute');
  expect(figure('Rate limited (429)')).toHaveTextContent('0last hour, peak 0 a minute');
  expect(figure('Unauthorized (401)')).toHaveTextContent('3last hour, peak 3 a minute');
  expect(figure('Forbidden (403)')).toHaveTextContent('0last hour, peak 0 a minute');
});

it('says what could not be loaded, without an arrow', async () => {
  answers = {};
  renderOverview();
  // The eight figures and the setup card.
  await vi.waitFor(() => expect(screen.getAllByText('Could not be loaded')).toHaveLength(9));
  expect(figure('Setup progress')).toHaveTextContent(/^Setup progressCould not be loaded$/);
  for (const label of ['Total users', 'New signups', 'Active users', 'Organizations']) {
    expect(arrow(label)).toBeUndefined();
  }
  expect(screen.queryByText(/last month|this month|last hour/)).toBeNull();
});

it('keeps the setup card when it cannot be read again', async () => {
  const client = renderOverview();
  expect(await screen.findByText('Next setup step, 3 of 7 done')).toBeInTheDocument();
  answers = {};
  await act(async () => {
    await client.refetchQueries({ queryKey: ['admin', 'setup-status'] });
    // The card hears of it one timer later.
    await new Promise((resolve) => setTimeout(resolve));
  });
  expect(client.getQueryState(['admin', 'setup-status'])?.status).toBe('error');
  expect(screen.getByText('Next setup step, 3 of 7 done')).toBeInTheDocument();
});

it('skips payments: it saves that, and shows the next step', async () => {
  answers['/api/v1/admin/setup'] = { ...SETUP, oauth: true, analytics: true };
  const read = globalThis.fetch;
  const saved = vi.fn();
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    if (init?.method !== 'PATCH') return read(path, init);
    saved(path, JSON.parse(String(init.body)));
    answers[path] = { ...SETUP, oauth: true, analytics: true, billingOptOut: true };
    return Response.json(answers[path]);
  });
  renderOverview();
  const skip = () => screen.queryByRole('button', { name: /Skip payments/ });
  expect(await screen.findByText('Next setup step, 5 of 7 done')).toBeInTheDocument();
  await userEvent.click(skip() as HTMLElement);
  expect(await screen.findByText('Next setup step, 6 of 7 done')).toBeInTheDocument();
  expect(saved.mock.calls).toEqual([['/api/v1/admin/setup', { billingOptOut: true }]]);
  expect(figure('Next setup step, 6 of 7 done')).toHaveTextContent('Deploy');
  expect(skip()).toBeNull();
});

it('says so when "Skip payments" fails', async () => {
  renderOverview();
  await userEvent.click(await screen.findByRole('button', { name: 'Payments' }));
  await userEvent.click(screen.getByRole('button', { name: /Skip payments/ }));
  await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('Database is down'));
});
