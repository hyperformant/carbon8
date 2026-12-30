/**
 * The dashboard on the public pages. It is a picture made of the real parts, so it works with no
 * session and no request, and it is not a second page to a keyboard or a screen reader.
 */

import { catalogTiers } from '@shared/pricing';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/lib/i18n';
import { DashboardPreview } from '@/components/DashboardPreview';
import HomeHero from '@/components/sections/hero';
import en from '@/locales/en.json';

const loaded = vi.hoisted(() => ({ charts: false }));
vi.mock('recharts', () => {
  loaded.charts = true;
  return {};
});

let frame = 0;
let resized = () => {};
const fetch = vi.fn();

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => frame);
  vi.stubGlobal('fetch', fetch);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private changed: () => void) {}
      observe(element: Element) {
        if (element.matches('.app-window')) resized = this.changed;
      }
      disconnect() {}
    }
  );
  // What a public page has: text of 18px.
  document.documentElement.style.fontSize = '18px';
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.style.fontSize = '';
});

/** Draws it in a frame of this width. */
function open(width: number) {
  frame = width;
  const { container } = render(
    <MemoryRouter>
      <DashboardPreview />
    </MemoryRouter>
  );
  const box = container.firstElementChild as HTMLElement;
  const drawing = () => (box.firstElementChild as HTMLElement).style;
  return {
    box,
    /** How wide the window of the app is, in px of the app. */
    drawn: () => Math.floor(Number.parseFloat(drawing().width) * 16),
    /** How much wider than its frame it is on the page. The browser rounds the frame's width. */
    over: () => Number.parseFloat(drawing().width) * 18 * Number(drawing().scale) - frame,
  };
}

const phoneMenu = () => screen.queryByLabelText(en.navigation.openMenu);
const sidebar = () => screen.queryByText(en.sidebar.charts);

describe('<DashboardPreview />', () => {
  it('shows the parts of the dashboard with sample data, in the language of the page', () => {
    open(1256);
    for (const text of [
      en.dashboard.title,
      en.dashboard.currentPlan,
      en.dashboard.yourOrganizations,
      en.dashboard.recentActivity,
      en.dashboard.sample.payment.title,
      'Night Owl Pizza',
      '1h ago',
    ]) {
      expect(screen.getAllByText(text)[0]).toBeInTheDocument();
    }
  });

  it('asks the server for nothing and loads no chart library', async () => {
    open(1256);
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(fetch).not.toHaveBeenCalled();
    expect(loaded.charts).toBe(false);
  });

  it.each([326, 1256])('is only a picture in a frame of %ipx', (width) => {
    const { box } = open(width);
    expect(box.querySelectorAll('a, button').length).toBeGreaterThan(0);
    // Nothing in it takes the focus or a click. A screen reader and a search result skip it.
    expect(box).toHaveAttribute('inert');
    expect(box).toHaveAttribute('aria-hidden', 'true');
    expect(box).toHaveAttribute('data-nosnippet');
    expect(box.querySelector('h1')).toBeNull();
  });

  it.each([
    [270, 390],
    [326, 390],
    [681, 682],
  ])('a frame of %ipx shows the phone of the app, %ipx wide', (width, app) => {
    const { drawn, over } = open(width);
    expect(phoneMenu()).toBeInTheDocument();
    expect(sidebar()).not.toBeInTheDocument();
    expect(drawn()).toBe(app);
    expect(over()).toBeCloseTo(1);
  });

  it.each([
    [682, 1024],
    [850, 1276],
    [1256, 1440],
  ])('a frame of %ipx shows the app on a wide screen, %ipx wide', (width, app) => {
    const { drawn, over } = open(width);
    expect(sidebar()).toBeInTheDocument();
    expect(phoneMenu()).not.toBeInTheDocument();
    expect(drawn()).toBe(app);
    expect(over()).toBeCloseTo(1);
  });

  it("names the owner's largest plan, as /pricing does", () => {
    catalogTiers.push({
      priceId: 'price_1',
      name: 'Bakery Plus',
      description: null,
      features: [],
      amount: 4900,
      currency: 'usd',
      interval: 'month',
      type: 'recurring',
    });
    try {
      open(1256);
      expect(screen.getAllByText('Bakery Plus')[0]).toBeInTheDocument();
    } finally {
      catalogTiers.pop();
    }
  });

  it('is in the hero of the home page, cut off at the end of a box of a fixed shape', () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <HomeHero />
        </MemoryRouter>
      </QueryClientProvider>
    );
    const app = container.querySelector('.app-window');
    expect(app).toHaveTextContent('Night Owl Pizza');
    // jsdom has no layout. Without `min-h-0` the box grows with the app instead of cutting it off.
    expect(app).toHaveClass('h-5/4', 'overflow-hidden', '[--top-strip-h:0px]');
    expect(app?.parentElement).toHaveClass(
      'aspect-6/5',
      'md:aspect-9/5',
      'min-h-0',
      'overflow-clip'
    );
  });

  it('changes with its frame, as when a phone is turned', () => {
    const { over } = open(326);
    frame = 780;
    act(resized);
    expect(sidebar()).toBeInTheDocument();
    expect(over()).toBeCloseTo(1);
  });
});
