/**
 * The end-user dashboard over a stubbed fetch. It renders for every signed-in
 * user and shows none of the platform's figures, which are on /admin. What is
 * loading or could not be loaded never reads as an answer: not as "none yet",
 * and not as the free plan for someone who pays.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '@/lib/i18n';
import { NotificationProvider } from '@/hooks/useNotifications';
import { OrganizationsProvider } from '@/hooks/useOrganizations';
import Dashboard from '@/pages/Dashboard';

const useAuthMock = vi.fn();
vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => useAuthMock(),
}));

const PAID = {
  subscription: {
    status: 'active',
    planId: 'starter',
    currentPeriodEnd: '2027-01-15T12:00:00Z',
    cancelAtPeriodEnd: false,
    product: { id: 'prod_1', name: 'Pro' },
    // Not the price in shared/pricing: what someone pays is what the provider says.
    price: { id: 'price_1', unitAmount: 2400, currency: 'usd', interval: 'month' },
  },
  status: 'active',
};
const paysWith = (over: object): Answer => [{ subscription: { ...PAID.subscription, ...over } }];

type Answer = [body: unknown, status?: number] | 'none';
/** What each path answers. A path that is not here is a 404. */
let answers: Record<string, Answer>;

const fetchMock = vi.fn((path: string) => {
  const answer = answers[path.split('?')[0]] ?? [{}, 404];
  if (answer === 'none') return new Promise<Response>(() => {});
  return Promise.resolve(Response.json(answer[0], { status: answer[1] ?? 200 }));
});

const PATHS = {
  organizations: '/api/v1/me',
  notifications: '/api/v1/notifications',
  plan: '/api/v1/billing/subscription',
  invitations: '/api/v1/invitations',
};
const ALL = Object.values(PATHS);

function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <OrganizationsProvider>
        <NotificationProvider>
          <MemoryRouter initialEntries={['/dashboard']}>
            <Dashboard />
          </MemoryRouter>
        </NotificationProvider>
      </OrganizationsProvider>
    </QueryClientProvider>
  );
}

const FREE = /starter|upgrade/i;
const FAILED = /could not be loaded/i;
const NOTHING_YET = /no organizations yet|caught up|none yet|no active org/i;

beforeEach(() => {
  useAuthMock.mockReturnValue({
    user: { id: 'u1', email: 'user@example.com', name: '' },
    isSuperAdmin: false,
  });
  answers = {
    [PATHS.organizations]: [{ memberships: [] }],
    [PATHS.notifications]: [{ notifications: [] }],
    [PATHS.plan]: [{ subscription: null, status: 'none' }],
    [PATHS.invitations]: [{ invitations: [], verifyEmail: false }],
  };
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe('Dashboard (end-user home)', () => {
  it.each([
    ['a user', false],
    ['a super admin', true],
  ])('is the same home for %s, without the figures of the platform', async (_name, isSuperAdmin) => {
    useAuthMock.mockReturnValue({
      user: { id: 'u1', email: 'user@example.com', name: '' },
      isSuperAdmin,
    });
    renderDashboard();

    expect(await screen.findByText('Starter plan')).toBeInTheDocument();
    expect(screen.getByText('Your organizations')).toBeInTheDocument();
    expect(screen.getByText('Quick actions')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument();
    expect(screen.getByText('Upgrade plan')).toBeInTheDocument();
    expect(screen.queryByText(/total users/i)).toBeNull();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('shows the plan someone pays for, its renewal and no upgrade', async () => {
    answers[PATHS.plan] = [PAID];
    renderDashboard();
    expect(await screen.findByText('Pro plan')).toBeInTheDocument();
    expect(screen.getByText('Renews Jan 15, 2027 · $24/mo')).toBeInTheDocument();
    expect(screen.getByText('Manage billing')).toBeInTheDocument();
    expect(screen.queryByText(FREE)).toBeNull();
  });

  // The server calls such a price `free`, because it opens nothing.
  it.each([
    ['with its name', { product: { id: 'prod_0', name: 'Classic' } }, 'Classic', ' · $24/mo'],
    ['that could not be read', { product: null, price: null }, 'Your plan', ''],
  ])('calls nobody with an old price %s a free customer', async (_name, over, plan, price) => {
    answers[PATHS.plan] = paysWith({ planId: 'free', ...over });
    renderDashboard();
    expect(await screen.findByText(`Renews Jan 15, 2027${price}`)).toBeInTheDocument();
    // The greeting, the figure and the plan card.
    expect(screen.getAllByText(plan)).toHaveLength(3);
    expect(screen.getByText('Manage billing')).toBeInTheDocument();
    expect(screen.queryByText(FREE)).toBeNull();
  });

  it('shows the role in the organization the person works in', async () => {
    const memberships = ['OWNER', 'MEMBER'].map((role, i) => ({
      id: `m${i}`,
      role,
      organization: { id: `o${i}`, name: `Team ${i}`, slug: `team-${i}` },
    }));
    answers[PATHS.organizations] = [{ memberships }];
    localStorage.setItem('selectedOrganizationId', 'o1');
    renderDashboard();
    const figure = (await screen.findByText('Your role')).closest('[data-slot="card"]');
    await vi.waitFor(() => expect(figure).toHaveTextContent('Your roleMemberTeam 1'));
    localStorage.clear();
  });

  it('says when a canceled plan ends, and no renewal', async () => {
    answers[PATHS.plan] = paysWith({ cancelAtPeriodEnd: true });
    renderDashboard();
    expect(await screen.findByText('Cancels on Jan 15, 2027')).toBeInTheDocument();
    expect(screen.queryByText(/renews/i)).toBeNull();
  });

  it('says what could not be loaded, and calls nobody a free customer', async () => {
    for (const path of ALL) answers[path] = [{ error: 'Database is down' }, 500];
    renderDashboard();
    expect(await screen.findByText('Your plan could not be loaded.')).toBeInTheDocument();
    expect(await screen.findByText('Your organizations could not be loaded.')).toBeInTheDocument();
    expect(await screen.findByText('Your notifications could not be loaded.')).toBeInTheDocument();
    expect(await screen.findByText('Your invitations could not be loaded.')).toBeInTheDocument();
    // The four figures.
    expect(screen.getAllByText('Could not be loaded')).toHaveLength(4);
    expect(screen.queryByText(FREE)).toBeNull();
    expect(screen.queryByText(NOTHING_YET)).toBeNull();
  });

  it('says nothing about what still loads', async () => {
    for (const path of ALL) answers[path] = 'none';
    renderDashboard();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByText(FREE)).toBeNull();
    expect(screen.queryByText(NOTHING_YET)).toBeNull();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('has no plan to load in an app without billing', async () => {
    answers[PATHS.plan] = [{ error: 'Billing is not configured' }, 503];
    renderDashboard();
    expect(await screen.findByText('Starter plan')).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});
