/**
 * "Navigation" on the Theme page: four positions, of which one is picked. The bar moves
 * at once, the page under it stays as it is, and the choice is saved like every other
 * change on that page.
 */

import { NAVIGATIONS, type Navigation } from '@shared/theme';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openApp, requests, reset, saves, setPhone } from './_navigation-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);

const NAMES: Record<Navigation, string> = {
  'docked-left': 'Docked left',
  'docked-top': 'Docked top',
  'floating-left': 'Floating left',
  'floating-top': 'Floating top',
};
/** Moves the clock, and lets the requests and renders that follow finish. */
const wait = (ms = 10) => act(() => vi.advanceTimersByTimeAsync(ms));
const radio = (name: Navigation) => screen.getByRole('radio', { name: NAMES[name] });
/** Which bar is on the page, by the place it says it is in. */
const bar = () => {
  const element = document.querySelector('main')?.previousElementSibling as HTMLElement;
  if (element.querySelector('[data-slot=sidebar]')) return 'docked-left';
  if (!element.querySelector('.panel-contrast')) return 'docked-top';
  return element.querySelector('header.w-18') ? 'floating-left' : 'floating-top';
};

beforeEach(() => {
  reset();
  vi.useFakeTimers();
});
afterEach(async () => {
  await vi.advanceTimersByTimeAsync(1000);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the Navigation setting', () => {
  it.each(NAVIGATIONS)('has the saved position picked: %s', async (navigation) => {
    await openApp('/admin/theme', { navigation });
    await wait();
    expect(screen.getByRole('radiogroup', { name: 'Navigation' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio').map((each) => each.getAttribute('aria-checked'))).toEqual(
      NAVIGATIONS.map((name) => String(name === navigation))
    );
    expect(radio(navigation)).toHaveAccessibleDescription();
    expect(bar()).toBe(navigation);
  });

  it('moves the bar at once, keeps the page, and saves only the position', async () => {
    await openApp('/admin/theme');
    await wait();
    const page = screen.getByRole('main');
    const title = screen.getByRole('heading', { level: 1 });
    expect(bar()).toBe('docked-left');

    for (const navigation of [...NAVIGATIONS.slice(1), 'docked-left'] as const) {
      fireEvent.click(radio(navigation));
      await wait(0);
      expect(bar()).toBe(navigation);
      expect(radio(navigation)).toHaveAttribute('aria-checked', 'true');
      // The same elements, so nothing on the page starts again.
      expect(screen.getByRole('main')).toBe(page);
      expect(screen.getByRole('heading', { level: 1 })).toBe(title);

      const saved = saves.length;
      await wait(400);
      expect(saves).toHaveLength(saved);
      await wait(200);
      // The default is not stored: null takes the field out.
      expect(saves.slice(saved)).toEqual([
        { navigation: navigation === 'docked-left' ? null : navigation },
      ]);
    }
  });

  it('does the same on a phone', async () => {
    setPhone(true);
    await openApp('/admin/theme');
    await wait();
    const page = screen.getByRole('main');
    fireEvent.click(radio('floating-left'));
    await wait();
    expect(screen.getByRole('button', { name: 'More' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBe(page);
  });

  it('goes back to Docked left with "Reset to defaults"', async () => {
    await openApp('/admin/theme', { navigation: 'floating-top' });
    await wait();
    fireEvent.click(screen.getByRole('button', { name: /Reset/ }));
    await wait(600);
    expect(bar()).toBe('docked-left');
    expect(saves).toEqual([expect.objectContaining({ navigation: null })]);
    expect(requests.filter((request) => request.startsWith('PATCH'))).toHaveLength(1);
  });
});
