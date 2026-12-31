/**
 * The terminal in the hero of /carbon8 types `carbon8 create` line by line. It has more lines
 * than room, and its last one is always in view. Then the app it made is there for a moment.
 * With less motion the terminal stands there finished, and stays: nothing is typed and the
 * picture does not change.
 */

import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('framer-motion', async (original) => ({
  ...(await original<typeof import('framer-motion')>()),
  useReducedMotion: () => motion.reduced,
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('@/components/DashboardPreview', () => ({ DashboardPreview: () => <p>the app</p> }));

import Hero from '@/components/Hero';

const LAST_LINE = /Happy building!/;

/** The last line is there, and the box that cuts off what does not fit cuts at its other end. */
function expectLastLineInView() {
  // jsdom has no layout, so this asks for the rules that keep the end of the text in view.
  const box = screen.getByText(LAST_LINE).closest('.overflow-hidden');
  expect(box).toHaveClass('flex', 'flex-col-reverse');
  // One child only: several would stand in reverse order. Its margin holds a short text at the top.
  expect(box?.children).toHaveLength(1);
  expect(box?.firstElementChild).toHaveClass('mb-auto');
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

async function waitFor(text: string | RegExp) {
  for (let i = 0; i < 200 && !screen.queryByText(text); i++) {
    await act(() => vi.advanceTimersByTimeAsync(100));
  }
  expect(screen.getByText(text)).toBeInTheDocument();
}

describe('<Hero /> terminal', () => {
  it('types its way to the last line, then shows the app, and starts again', async () => {
    motion.reduced = false;
    render(<Hero />);
    expect(screen.queryByText(LAST_LINE)).not.toBeInTheDocument();
    await waitFor(LAST_LINE);
    expectLastLineInView();

    await waitFor('the app');
    // Its window has no height of its own and fills these two boxes.
    const app = screen.getByText('the app');
    expect(app.parentElement).toHaveClass('h-full');
    expect(app.parentElement?.parentElement).toHaveClass('h-full');
    expect(screen.queryByText(LAST_LINE)).not.toBeInTheDocument();
    await waitFor(LAST_LINE);
    expect(screen.queryByText('the app')).not.toBeInTheDocument();
  });

  it('is finished from the start with less motion, and stays', async () => {
    motion.reduced = true;
    render(<Hero />);
    expectLastLineInView();

    const before = document.body.innerHTML;
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(document.body.innerHTML).toBe(before);
  });
});
