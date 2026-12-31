/**
 * The price cards of the home page and /pricing. The billing catalog decides how many plans
 * there are, so the colors go by a card's place, and what a color or an icon says about a
 * plan is also there as text.
 */

import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/lib/i18n';
import { PriceCard, type PriceCardProps } from '@/components/PriceCard';
import HomePricing from '@/components/sections/pricing';
import en from '@/locales/en.json';

// They hold links of their own.
vi.mock('@/components/Nav', () => ({ Nav: () => null }));
vi.mock('@/components/sections/footer', () => ({ default: () => null }));

const plan = {
  index: 0,
  name: 'Pro',
  description: 'For products with paying customers.',
  price: '$29',
  features: [
    { text: 'Priority support', included: true },
    { text: 'Audit logs', included: false },
  ],
  cta: { label: 'Choose Pro', href: '/signup' },
} satisfies PriceCardProps;

const renderCard = (props: Partial<PriceCardProps> = {}) =>
  render(
    <MemoryRouter>
      <PriceCard {...plan} {...props} />
    </MemoryRouter>
  );

describe('<PriceCard />', () => {
  it('says in words which features a plan leaves out', () => {
    renderCard();
    const [included, leftOut] = screen.getAllByRole('listitem');
    expect(included).toHaveTextContent(/^Priority support$/);
    expect(leftOut).toHaveTextContent(/^Not included: Audit logs$/);
  });

  it('has one link, to the plan', () => {
    renderCard();
    expect(screen.getByRole('link', { name: 'Choose Pro' })).toHaveAttribute('href', '/signup');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('marks the popular plan with a label and the filled button', () => {
    renderCard({ popular: true });
    expect(screen.getByText(en.pricing.popular)).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveClass('bg-button');
  });

  it('gives every other plan an outlined button and no label', () => {
    renderCard();
    expect(screen.queryByText(en.pricing.popular)).not.toBeInTheDocument();
    expect(screen.getByRole('link')).not.toHaveClass('bg-button');
  });

  it('lists the features before the button on /pricing and after it on the home page', () => {
    const buttonIsBeforeList = () =>
      Boolean(
        screen.getByRole('link').compareDocumentPosition(screen.getByRole('list')) &
          Node.DOCUMENT_POSITION_FOLLOWING
      );

    const { unmount } = renderCard({ layout: 'full' });
    expect(buttonIsBeforeList()).toBe(false);
    unmount();

    renderCard({ layout: 'short', note: 'Billed monthly.' });
    expect(buttonIsBeforeList()).toBe(true);
    expect(screen.getByText('Billed monthly.')).toBeInTheDocument();
  });
});

describe('the plans on the home page', () => {
  it('say what is paid per month, and not of a free plan', () => {
    render(
      <MemoryRouter>
        <HomePricing />
      </MemoryRouter>
    );
    const card = (plan: string) =>
      within(screen.getByRole('heading', { name: plan }).parentElement as HTMLElement);
    const { free, perMonth, starter, pro } = en.home.pricing;
    expect(card(starter.name).getByText(free)).toBeInTheDocument();
    expect(card(starter.name).queryByText(perMonth)).not.toBeInTheDocument();
    expect(card(pro.name).getByText(perMonth)).toBeInTheDocument();
    expect(card(pro.name).queryByText(free)).not.toBeInTheDocument();
  });
});

describe('/pricing', () => {
  afterEach(() => {
    vi.doUnmock('@shared/billing-catalog');
    vi.resetModules();
  });

  /** Opens the page with this many plans in the billing catalog, or none. */
  async function renderPricing(count: number) {
    vi.resetModules();
    vi.doMock('@shared/billing-catalog', () => ({
      billingCatalog: {
        tiers: Array.from({ length: count }, (_, i) => ({
          priceId: `price_${i}`,
          name: `Plan ${i + 1}`,
          description: null,
          amount: i * 1000 + (i === 2 ? 50 : 0),
          currency: 'usd',
          interval: 'month',
          type: 'recurring',
          features: ['Email support'],
        })),
      },
    }));
    const { default: Pricing } = await import('@/pages/Pricing');
    return render(
      <MemoryRouter>
        <Pricing />
      </MemoryRouter>
    );
  }

  /** The panel color of each card, in order. */
  const tones = () =>
    screen
      .getAllByRole('heading', { level: 2 })
      .map((name) => /panel-\w+/.exec(name.closest('[class*="panel-"]')?.className ?? '')?.[0]);

  it.each([
    [1, ['panel-pale']],
    [2, ['panel-pale', 'panel-accent']],
    [4, ['panel-pale', 'panel-accent', 'panel-brand', 'panel-pale']],
    [5, ['panel-pale', 'panel-accent', 'panel-brand', 'panel-pale', 'panel-accent']],
  ])('shows every plan of a billing catalog with %i, the colors in turn', async (count, colors) => {
    await renderPricing(count);
    expect(tones()).toEqual(colors);
    expect(screen.getAllByRole('link')).toHaveLength(count);
  });

  it('shows the demo plans until a billing provider is set up', async () => {
    await renderPricing(0);
    expect(tones()).toEqual(['panel-pale', 'panel-accent', 'panel-brand']);
    expect(screen.getAllByText(en.pricing.popular)).toHaveLength(1);
  });

  it('formats the prices of a billing catalog', async () => {
    await renderPricing(3);
    const prices = screen
      .getAllByRole('heading', { level: 2 })
      .map((name) => name.parentElement?.querySelector('.text-4xl')?.textContent);
    expect(prices).toEqual(['Free', '$10/mo', '$20.50/mo']);
  });

  it('starts with one h1, and a free plan offers to start', async () => {
    await renderPricing(2);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(en.pricing.heading);
    const [free, paid] = screen.getAllByRole('link');
    expect(free).toHaveTextContent(en.pricing.getStarted);
    expect(within(paid).getByText('Choose Plan 2')).toBeInTheDocument();
  });
});
