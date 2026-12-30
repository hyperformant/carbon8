/**
 * The table of measured times on /carbon8. Each tab is a command. Two of them have a pair of
 * times in every cell: which one is on top is said once, beside the first row and, where that
 * column has no room, below the table. The expected times come from the generated data.
 */

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import '@/lib/i18n';
import VendorMatrix from '@/components/sections/vendor-matrix';
import data from '@/components/sections/vendor-matrix-data.json';

const MODES = ['compose', 'k8s', 'k8s-ha'] as const;
const measured = data.providers as Record<
  string,
  { scenarios: Record<string, Record<string, number>> }
>;

/** The seconds that a time such as "1m 44s" or "14.8s" stands for. */
function seconds(time: string): number {
  const [, minutes = '0', rest] = /^(?:(\d+)m )?([\d.]+)s$/.exec(time) ?? [];
  return Number(minutes) * 60 + Number(rest);
}

/** What each cell says, top to bottom: `cells.hetzner.k8s`. */
function cells(): Record<string, Record<string, string[]>> {
  const [, ...rows] = within(screen.getByRole('table')).getAllByRole('row');
  return Object.fromEntries(
    rows.map((row) => {
      const [name, , ...modes] = within(row).getAllByRole('cell');
      const texts = modes.map((cell) =>
        [...cell.querySelectorAll('span')]
          .filter((span) => span.childElementCount === 0)
          .map((span) => span.textContent ?? '')
      );
      const id = (name.textContent ?? '').split(' ')[0].replace(/New$/, '').toLowerCase();
      return [id, Object.fromEntries(MODES.map((mode, i) => [mode, texts[i]]))];
    })
  );
}

const select = (name: string) => userEvent.click(screen.getByRole('tab', { name }));

/** Every cell with a measurement shows these commands, in this order. */
function expectTimes(...commands: string[]) {
  let checked = 0;
  for (const [provider, modes] of Object.entries(cells())) {
    for (const [mode, times] of Object.entries(modes)) {
      const expected = commands.map((command) => measured[provider].scenarios[mode]?.[command]);
      if (expected.some((time) => time === undefined)) continue;
      expect(times.length, `${provider} ${mode}`).toBe(commands.length);
      times.forEach((time, i) => {
        expect(Math.abs(seconds(time) - expected[i] / 1000), `${provider} ${mode} ${time}`).toBeLessThanOrEqual(0.5);
      });
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(0);
}

describe('<VendorMatrix />', () => {
  it('starts with a new deploy above a redeploy, and says so', () => {
    render(<VendorMatrix />);
    expectTimes('deploy', 'warm-deploy');
    const [above, below] = [screen.getByText('New Deploy'), screen.getByText('Redeploy')];
    expect(above.compareDocumentPosition(below)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getByText('Top: New Deploy. Bottom: Redeploy.')).toBeInTheDocument();
  });

  it('shows the times of the tab that is selected', async () => {
    render(<VendorMatrix />);
    await select('backup / restore');
    expectTimes('backup', 'restore');
    expect(screen.getByText('Top: Backup. Bottom: Restore.')).toBeInTheDocument();

    await select('scale');
    expectTimes('scale');
    expect(screen.queryByText(/^Top:/)).not.toBeInTheDocument();
  });

  it('has a dash where a command does not exist', async () => {
    render(<VendorMatrix />);
    await select('failover');
    for (const modes of Object.values(cells())) {
      expect([modes.compose, modes.k8s]).toEqual([['–'], ['–']]);
      expect(modes['k8s-ha']).not.toEqual(['–']);
    }
  });
});
