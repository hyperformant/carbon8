/**
 * `carbon8 configure payments` saves the Stripe price each plan charges.
 * Checkout reads STRIPE_PRICE_STARTER and STRIPE_PRICE_PRO
 * (carbon/src/server/billing/price-ids.ts), and without them every Upgrade
 * button stays disabled.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const CANCEL = Symbol.for('cancel');
const clackMock = await vi.hoisted(async () => {
  const { clackFake } = await import('../../_shared/clack-fake.js');
  return clackFake({
    fns: ['select', 'password', 'multiselect', 'note'],
    log: ['info', 'warn', 'success'],
    with: { isCancel: vi.fn((v: unknown) => v === Symbol.for('cancel')) },
  });
});
vi.mock('@clack/prompts', () => clackMock);
vi.mock('../../../src/lib/cli/progress.js', () => ({
  spinner: () => ({ start: vi.fn(), stop: vi.fn(), message: vi.fn() }),
}));
const billing = vi.hoisted(() => ({ prices: [] as unknown[] }));
vi.mock('../../../src/lib/billing/stripe-catalog.js', async (orig) => ({
  ...(await orig<object>()),
  listStripePrices: async () => billing.prices,
}));
vi.mock('../../../src/lib/billing/write-catalog.js', () => ({ writeBillingCatalog: () => true }));

import { FEATURES } from '../../../src/configure.js';

type Price = { priceId: string; amount: number; type: string };
type Select = { message: string; options: { value: string }[]; initialValue: string };

const price = (priceId: string, amount: number, type = 'recurring') => ({
  priceId,
  name: priceId,
  amount,
  currency: 'usd',
  interval: type === 'recurring' ? 'month' : 'one_time',
  type,
});

const payments = (FEATURES as { value: string; promptFn: (...a: unknown[]) => unknown }[]).find(
  (f) => f.value === 'billing',
);

/** Runs the real prompt with these prices activated and these plan answers. */
async function configure(prices: Price[], answers: unknown[], env = {}) {
  billing.prices = prices;
  clackMock.password.mockResolvedValueOnce('sk_test_x').mockResolvedValueOnce('whsec_x');
  clackMock.multiselect.mockResolvedValueOnce(prices.map((p) => p.priceId));
  for (const answer of answers) clackMock.select.mockResolvedValueOnce(answer);
  return (await payments?.promptFn(env, {}, { provider: 'stripe' })) as Record<
    string,
    string
  > | null;
}

const asked = () => clackMock.select.mock.calls.map(([call]) => call as Select);

beforeEach(() => {
  for (const fn of ['select', 'password', 'multiselect']) clackMock[fn].mockReset();
  clackMock.log.warn.mockReset();
});

describe('configure payments: the price of each plan', () => {
  it('saves the chosen price ids, and offers one price to one plan only', async () => {
    const saved = await configure([price('p1', 900), price('p2', 2900)], ['p2', 'p1']);
    expect(saved).toMatchObject({ STRIPE_PRICE_STARTER: 'p2', STRIPE_PRICE_PRO: 'p1' });
    expect(asked()[1].options.map((o) => o.value)).toEqual(['p1', '']);
  });

  it('offers paid recurring prices only: checkout sells subscriptions', async () => {
    await configure([price('free', 0), price('once', 500, 'one_time'), price('p1', 900)], ['p1']);
    expect(asked().map((q) => q.options.map((o) => o.value))).toEqual([['p1', '']]);
  });

  it('starts at the price that is saved already', async () => {
    const env = { STRIPE_PRICE_STARTER: 'p2' };
    await configure([price('p1', 900), price('p2', 2900)], ['p2', 'p1'], env);
    expect(asked().map((q) => q.initialValue)).toEqual(['p2', 'p1']);
  });

  it('empties the id of a plan that is not sold', async () => {
    const saved = await configure([price('p1', 900)], [''], { STRIPE_PRICE_STARTER: 'old' });
    expect(saved?.STRIPE_PRICE_STARTER).toBe('');
  });

  it('says so when no price can be sold, and keeps what is saved', async () => {
    const saved = await configure([price('once', 500, 'one_time')], []);
    expect(saved).not.toHaveProperty('STRIPE_PRICE_STARTER');
    expect(clackMock.log.warn).toHaveBeenCalledWith(expect.stringContaining('cannot upgrade'));
  });

  it('saves nothing when the question is cancelled', async () => {
    expect(await configure([price('p1', 900)], [CANCEL])).toBeNull();
  });
});
