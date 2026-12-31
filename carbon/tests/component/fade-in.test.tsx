/**
 * A part that fades in is never hidden in the markup, so a page without scripts, or a visitor
 * who asked for less motion, sees it at once. It moves only when it was first seen below the
 * view, and only once.
 */

import { act, render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('framer-motion', () => ({ useReducedMotion: () => motion.reduced }));

import { FadeIn } from '@/components/FadeIn';

const animate = vi.fn();
const disconnect = vi.fn();
let seen: ((isIntersecting: boolean) => void) | undefined;

beforeEach(() => {
  motion.reduced = false;
  seen = undefined;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        seen = (isIntersecting) => act(() => callback([{ isIntersecting }]));
      }
      observe() {}
      disconnect = disconnect;
    }
  );
  // jsdom has no animations.
  Element.prototype.animate = animate;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  delete (Element.prototype as Partial<Element>).animate;
});

describe('<FadeIn />', () => {
  it('is visible in the markup', () => {
    expect(renderToStaticMarkup(<FadeIn className="mt-4">Text</FadeIn>)).toBe(
      '<div class="mt-4">Text</div>'
    );
  });

  it('fades in once when it is scrolled into view', () => {
    render(<FadeIn>Text</FadeIn>);
    seen?.(false);
    expect(animate).not.toHaveBeenCalled();
    seen?.(true);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(disconnect).toHaveBeenCalled();
  });

  it('stands still when it is on the screen as the page opens', () => {
    render(<FadeIn>Text</FadeIn>);
    seen?.(true);
    expect(animate).not.toHaveBeenCalled();
  });

  it('stands still with less motion', () => {
    motion.reduced = true;
    render(<FadeIn>Text</FadeIn>);
    seen?.(false);
    seen?.(true);
    expect(animate).not.toHaveBeenCalled();
  });

  it('shows its content in a browser without IntersectionObserver', () => {
    vi.unstubAllGlobals();
    const { container } = render(<FadeIn>Text</FadeIn>);
    expect(container).toHaveTextContent('Text');
  });
});
