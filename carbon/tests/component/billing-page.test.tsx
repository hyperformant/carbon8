/**
 * The Billing settings page over a stubbed fetch.
 *
 * Subscription: Billing reads it through useSubscription, so it shares one
 * cache entry with every other reader (the Dashboard, PlanGate). It used to
 * keep its own query under a different key, so opening Billing fetched the
 * same subscription a second time.
 *
 * Not-configured notice: it names the environment variables of the active
 * billing provider, which /api/v1/billing/status reports as envVars, not
 * always Stripe's. The names come from the server: a client source spelling
 * POLAR's access token variable would trip the no-session-token invariant
 * in tests/structural/security-invariants.test.ts.
 *
 * Failed or still loading: nobody is told that billing is switched off or that
 * their plan is the free one before the answer is there. Only the subscription
 * decides that, so a failed status or price list does not replace the page.
 *
 * Who pays is never on the free plan, also with a price that is not one of ours
 * and while the payment provider cannot be reached for its name and amount.
 */

import { plans } from '@shared/pricing';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '@/lib/i18n';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/components/PageHeader', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'jane@example.com' } }),
}));

import { useSubscription } from '@/hooks/api';
import Billing from '@/pages/settings/Billing';

const STATUS = '/api/v1/billing/status';
const PRICES = '/api/v1/billing/prices';
const SUBSCRIPTION = '/api/v1/billing/subscription';
const DOWN: Answer = [{ error: 'Database is down' }, 500];

const PAID = {
  status: 'active',
  planId: 'starter',
  currentPeriodEnd: '2027-01-15T12:00:00Z',
  cancelAtPeriodEnd: false,
  product: { id: 'prod_1', name: 'Pro' },
  price: { id: 'price_starter', unitAmount: 2900, currency: 'usd', interval: 'month' },
};

type Answer = [body: unknown, status?: number] | 'none';
/** What each path answers. A path that is not here is a 404. */
let answers: Record<string, Answer>;

const fetchMock = vi.fn((path: string) => {
  const answer = answers[path.split('?')[0]] ?? [{}, 404];
  if (answer === 'none') return new Promise<Response>(() => {});
  return Promise.resolve(Response.json(answer[0], { status: answer[1] ?? 200 }));
});

const paysWith = (over: object = {}): Answer => [{ subscription: { ...PAID, ...over } }];
const subscriptionCalls = () =>
  fetchMock.mock.calls.filter(([path]) => path.startsWith(SUBSCRIPTION));

beforeEach(() => {
  fetchMock.mockClear();
  vi.mocked(toast.error).mockClear();
  answers = {
    [STATUS]: [{ configured: true, provider: 'stripe' }],
    [PRICES]: [
      {
        configured: true,
        plans: plans.map((plan) => ({
          ...plan,
          stripePriceIds: plan.id === 'free' ? null : { monthly: `price_${plan.id}` },
        })),
      },
    ],
    [SUBSCRIPTION]: [{ subscription: null, status: 'none' }],
  };
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Another reader of the subscription, as the Dashboard and PlanGate are. */
function PlanProbe() {
  const { planId, isSuccess } = useSubscription();
  return <p>{isSuccess ? `plan:${planId}` : 'plan:loading'}</p>;
}

function renderBilling(withProbe = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      {withProbe && <PlanProbe />}
      <Billing />
    </QueryClientProvider>
  );
}

/** What the button of each plan's card says. */
const planButtons = () =>
  plans.map((plan) => {
    const card = screen.getByRole('heading', { name: plan.name }).closest('.border') as HTMLElement;
    return within(card).getByRole('button').textContent;
  });

describe('Billing subscription', () => {
  it('shares one subscription request with the other useSubscription readers', async () => {
    renderBilling(true);

    expect(await screen.findByText('plan:free')).toBeInTheDocument();
    expect(await screen.findByText('Choose a Plan')).toBeInTheDocument();
    // Let any second, differently keyed request start before counting.
    await new Promise((r) => setTimeout(r, 50));

    expect(subscriptionCalls()).toHaveLength(1);
    expect(subscriptionCalls()[0][0]).toBe('/api/v1/billing/subscription?type=user');
  });

  it('marks the plan someone is on, and no other, as the current one', async () => {
    answers[SUBSCRIPTION] = paysWith();
    renderBilling();
    expect(await screen.findByText('Next billing date: January 15, 2027')).toBeInTheDocument();
    expect(screen.getByText('$29/mo', { selector: 'p' })).toBeInTheDocument();
    expect(planButtons()).toEqual(['Switch plan', 'Current plan', 'Switch plan']);
  });

  it('says when a canceled subscription ends', async () => {
    answers[SUBSCRIPTION] = paysWith({ cancelAtPeriodEnd: true });
    renderBilling();
    expect(await screen.findByText('Cancels on January 15, 2027')).toBeInTheDocument();
    expect(
      screen.getByText('Your subscription will end on January 15, 2027')
    ).toBeInTheDocument();
    expect(screen.queryByText(/Next billing date/)).toBeNull();
  });

  const unreachable = { product: null, price: null };
  it.each([
    [
      'an old price',
      { planId: 'free', product: { id: 'prod_0', name: 'Classic' }, price: { ...PAID.price, unitAmount: 1250 } },
      { name: 'Classic', price: '$12.50/mo', current: 'Switch plan' },
    ],
    [
      'an old price whose name could not be read',
      { planId: 'free', ...unreachable },
      { name: 'Your plan', price: null, current: 'Switch plan' },
    ],
    [
      'one of our prices whose amount could not be read',
      unreachable,
      { name: 'Pro', price: null, current: 'Current plan' },
    ],
  ])('shows a customer with %s as someone who pays', async (_name, over, shown) => {
    answers[SUBSCRIPTION] = paysWith(over);
    renderBilling(true);
    const row = (await screen.findByRole('button', { name: 'Manage' })).parentElement as HTMLElement;
    expect(within(row).getByText(shown.name)).toBeInTheDocument();
    if (shown.price) expect(within(row).getByText(shown.price)).toBeInTheDocument();
    else expect(row).not.toHaveTextContent('/');
    expect(planButtons()).toEqual(['Switch plan', shown.current, 'Switch plan']);
    // What it opens is the server's answer, and that is nothing for an old price.
    expect(screen.getByText(`plan:${'planId' in over ? 'free' : 'starter'}`)).toBeInTheDocument();
  });

  it.each([
    ['Manage', paysWith()],
    ['View Invoices', paysWith()],
    ['Add card', [{ subscription: null }] as Answer],
  ])('says so when "%s" fails', async (name, subscription) => {
    answers[SUBSCRIPTION] = subscription;
    answers['/api/v1/billing/portal'] = answers['/api/v1/billing/setup'] = DOWN;
    renderBilling();
    await userEvent.click(await screen.findByRole('button', { name }));
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('Database is down'));
  });
});

describe('Billing not-configured notice', () => {
  it.each([
    ['stripe', ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET']],
    ['paddle', ['PADDLE_API_KEY', 'PADDLE_WEBHOOK_SECRET']],
    ['polar', ['POLAR_ACCESS_TOKEN', 'POLAR_WEBHOOK_SECRET']],
  ])('names the %s variables', async (provider, names) => {
    answers[STATUS] = [{ configured: false, provider, envVars: names }];
    renderBilling();

    expect(await screen.findByText(/Billing is not configured/)).toHaveTextContent(
      `Billing is not configured. Set ${names[0]} and ${names[1]} in your environment to enable billing.`
    );
    expect(screen.getByRole('button', { name: 'Add card' })).toBeDisabled();
  });
});

describe('Billing without an answer', () => {
  const expectNoClaims = () => {
    expect(screen.queryByText(/Billing is not configured/)).toBeNull();
    expect(screen.queryByText('Current plan')).toBeNull();
    expect(screen.queryByText('No payment method')).toBeNull();
  };

  it('says that the plan could not be loaded, and reads it again on Retry', async () => {
    answers[SUBSCRIPTION] = DOWN;
    renderBilling();
    expect(await screen.findByText('Your plan could not be loaded.')).toBeInTheDocument();
    expectNoClaims();

    answers[SUBSCRIPTION] = paysWith();
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Payment method on file')).toBeInTheDocument();
  });

  it('claims nothing while the plan loads, whatever else is there', async () => {
    answers[SUBSCRIPTION] = 'none';
    renderBilling();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    // Let the status and the prices arrive.
    await new Promise((r) => setTimeout(r, 50));
    expectNoClaims();
    expect(screen.queryByText('Your plan could not be loaded.')).toBeNull();
  });

  it('leaves out only the notice when the status cannot be read', async () => {
    answers[STATUS] = DOWN;
    renderBilling();
    expect(await screen.findByText('No payment method')).toBeInTheDocument();
    expect(screen.queryByText(/Billing is not configured/)).toBeNull();
    for (const button of await screen.findAllByRole('button', { name: 'Upgrade' })) {
      await vi.waitFor(() => expect(button).toBeEnabled());
    }
  });

  it('says why nobody can upgrade when the prices cannot be read', async () => {
    answers[PRICES] = DOWN;
    renderBilling();
    expect(await screen.findByText(/The prices could not be loaded/)).toBeInTheDocument();
    expect(planButtons()).toEqual(['Current plan', 'Upgrade', 'Upgrade']);
  });
});
