/**
 * SmoothScroll lifecycle: the recursive requestAnimationFrame loop must be
 * cancelled on unmount (it previously re-scheduled forever, calling lenis.raf()
 * on a destroyed instance), and Lenis must not initialize under reduced-motion.
 */

import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const destroy = vi.fn();
const lenisRaf = vi.fn();
const construct = vi.fn();

vi.mock('lenis', () => ({
  default: class {
    constructor(public options: unknown) {
      construct(options);
    }
    raf(t: number) {
      lenisRaf(t);
    }
    destroy() {
      destroy();
    }
  },
}));

import { SmoothScroll } from '@/components/SmoothScroll';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

function setReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    onchange: null,
    dispatchEvent: vi.fn(),
  }));
}

describe('SmoothScroll', () => {
  beforeEach(() => {
    construct.mockClear();
    destroy.mockClear();
    lenisRaf.mockClear();
  });

  afterEach(() => vi.restoreAllMocks());

  it('cancels the rAF loop and destroys Lenis on unmount', () => {
    setReducedMotion(false);
    const cancelSpy = vi.spyOn(globalThis, 'cancelAnimationFrame');

    const { unmount } = render(<SmoothScroll>hi</SmoothScroll>);
    expect(construct).toHaveBeenCalledTimes(1);

    unmount();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('leaves the wheel to the browser while a dialog holds the page still', async () => {
    setReducedMotion(false);
    const page = (open: boolean) => (
      <SmoothScroll>
        <Dialog open={open}>
          <DialogContent>
            <DialogTitle>Leave the team?</DialogTitle>
          </DialogContent>
        </Dialog>
      </SmoothScroll>
    );
    const { rerender } = render(page(false));
    const takesTheWheel = () => construct.mock.calls[0][0].virtualScroll();
    expect(takesTheWheel()).toBe(true);

    rerender(page(true));
    await waitFor(() => expect(takesTheWheel()).toBe(false));

    rerender(page(false));
    await waitFor(() => expect(takesTheWheel()).toBe(true));
  });

  it('glides for as long as the Theme page says, and at 0 not at all', () => {
    setReducedMotion(false);
    render(<SmoothScroll>hi</SmoothScroll>);
    const options = construct.mock.calls[0][0];
    const set = (enabled: boolean, intensity: number) =>
      document.dispatchEvent(
        new CustomEvent('theme:scroll-settings', { detail: { enabled, intensity } })
      );

    set(true, 100);
    expect(options).toMatchObject({ smoothWheel: true, duration: 2 });
    set(true, 5);
    expect(options).toMatchObject({ smoothWheel: true, duration: 0.1 });
    set(true, 0);
    expect(options.smoothWheel).toBe(false);
    set(false, 100);
    expect(options.smoothWheel).toBe(false);

    // Most of the way is still ahead after a tenth of the time, so a longer time shows.
    expect(options.easing(0.1)).toBeLessThan(0.3);
    expect(options.easing(1)).toBe(1);
  });

  it('does not initialize Lenis under reduced-motion', () => {
    setReducedMotion(true);
    const { unmount } = render(<SmoothScroll>hi</SmoothScroll>);
    expect(construct).not.toHaveBeenCalled();
    unmount();
    expect(destroy).not.toHaveBeenCalled();
  });
});
