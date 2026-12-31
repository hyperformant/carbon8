import { scrollSeconds, THEME_DEFAULTS } from '@shared/theme';
import Lenis from 'lenis';
import { useEffect, useRef } from 'react';

export function SmoothScroll({ children }: { children: React.ReactNode }) {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    // Respect reduced-motion: skip smooth-scroll hijacking entirely for users
    // who ask for less motion (WCAG 2.2.2). Nothing to clean up in that case.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const lenis = new Lenis({
      duration: scrollSeconds(THEME_DEFAULTS.smoothScrollIntensity),
      // Slows down evenly. With most of the way done at once, 1 second and 2 feel the same.
      easing: (t) => 1 - (1 - t) ** 3,
      smoothWheel: true,
      touchMultiplier: 2,
      // `overflow: hidden` does not stop Lenis. An open dialog or menu sets it to hold the
      // page still, so then the wheel is left to the browser.
      virtualScroll: () =>
        ![document.documentElement, document.body].some(
          ({ style }) => style.overflowY === 'hidden'
        ),
    });
    lenisRef.current = lenis;

    // Guard + cancel the rAF loop on unmount. Without this the recursive raf
    // re-schedules forever and keeps calling lenis.raf() on a destroyed
    // instance after cleanup (a real leak, worse under StrictMode double-mount).
    let rafId = 0;
    let cancelled = false;
    function raf(time: number) {
      if (cancelled) return;
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    }
    rafId = requestAnimationFrame(raf);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  // Listen for theme scroll settings changes and mutate Lenis options at runtime
  useEffect(() => {
    const handler = (e: Event) => {
      const { enabled, intensity } = (e as CustomEvent).detail;
      const lenis = lenisRef.current;
      if (!lenis) return;

      // Lenis reads a duration of 0 as none, and then glides at a pace of its own.
      lenis.options.smoothWheel = enabled && intensity > 0;
      lenis.options.duration = scrollSeconds(intensity);
    };

    document.addEventListener('theme:scroll-settings', handler);
    return () => document.removeEventListener('theme:scroll-settings', handler);
  }, []);

  return <>{children}</>;
}
