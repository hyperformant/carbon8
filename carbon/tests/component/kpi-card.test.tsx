import { IconUsers } from '@tabler/icons-react';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import '@/lib/i18n';
import { KpiCard } from '@/components/KpiCard';

// The figure card of the dashboard and the admin pages: outlined, or on a panel with
// `tone`. Only a card with a trend may load the chart library, because the home page
// shows cards without one. The first test counts on nothing having loaded it before.

const charts = vi.hoisted(() => ({ loaded: false }));
vi.mock('recharts', async (load) => {
  charts.loaded = true;
  return load();
});

const card = () => screen.getByText('Total users').closest('[data-slot="card"]') as HTMLElement;
const strip = () => card().querySelector('[aria-hidden="true"].absolute');

it('loads the chart library only for a card that has a trend', async () => {
  const { rerender } = render(<KpiCard label="Total users" value="12" icon={IconUsers} />);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(charts.loaded).toBe(false);
  expect(strip()).toBeNull();

  rerender(<KpiCard label="Total users" value="12" icon={IconUsers} trend={[1, 2, 3]} />);
  // The library is large, so on a busy machine it takes seconds to arrive.
  await vi.waitFor(() => expect(strip()?.querySelector('[data-slot="chart"]')).toBeInTheDocument(), {
    timeout: 8000,
  });
  expect(charts.loaded).toBe(true);
});

it.each(['contrast', 'accent', 'brand'] as const)('puts a %s card on its panel', (tone) => {
  render(<KpiCard label="Total users" value="12" icon={IconUsers} tone={tone} />);
  expect(card()).toHaveClass(`panel-${tone}`);
});

it('is outlined without a tone', () => {
  render(<KpiCard label="Total users" value="12" icon={IconUsers} />);
  expect(card().className).not.toContain('panel-');
});

it('colors a change on an outlined card, and never on a panel', () => {
  const props = { label: 'Total users', value: '12', icon: IconUsers, hint: '+17 vs last month' };
  const line = () => screen.getByText('+17 vs last month').parentElement as HTMLElement;

  const { rerender } = render(<KpiCard {...props} positive />);
  expect(line()).toHaveClass('text-success');
  expect(line().querySelector('svg')).not.toBeNull();
  rerender(<KpiCard {...props} positive={false} />);
  expect(line()).toHaveClass('text-destructive');

  rerender(<KpiCard {...props} positive tone="brand" />);
  expect(line()).toHaveClass('text-muted-foreground');
  expect(line().querySelector('svg')).not.toBeNull();

  // No direction, no arrow and no color.
  rerender(<KpiCard {...props} />);
  expect(line()).toHaveClass('text-muted-foreground');
  expect(line().querySelector('svg')).toBeNull();
});

it('says that a value could not be loaded, without a change next to it', () => {
  render(
    <KpiCard label="Total users" value={undefined} icon={IconUsers} hint="+0 vs last month" positive />
  );
  expect(screen.getByText('Could not be loaded')).toBeInTheDocument();
  expect(screen.queryByText('+0 vs last month')).toBeNull();
  expect(card().querySelectorAll('svg')).toHaveLength(1);
});

it('says nothing about the value while it loads', () => {
  render(<KpiCard label="Total users" value={undefined} icon={IconUsers} trend={[1, 2]} loading />);
  expect(screen.queryByText('Could not be loaded')).toBeNull();
  expect(screen.queryByText('–')).toBeNull();
  expect(strip()).toBeNull();
});
