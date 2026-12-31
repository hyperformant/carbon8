import { useReducedMotion } from 'framer-motion';
import { type ReactNode, useEffect, useRef } from 'react';

interface FadeInProps {
  children: ReactNode;
  className?: string;
  /** Milliseconds, for parts that appear one after another. */
  delay?: number;
}

/**
 * Fades its content in once, when it is scrolled into view. The content is never hidden in
 * the markup: without this script, with less motion, and for what is on the screen when the
 * page opens, it is simply there.
 */
export function FadeIn({ children, className, delay = 0 }: FadeInProps) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();

  useEffect(() => {
    const element = ref.current;
    if (still || !element || !('IntersectionObserver' in window)) return;
    let wasBelow = false;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        wasBelow = true;
        return;
      }
      observer.disconnect();
      if (!wasBelow) return;
      element.animate([{ opacity: 0, transform: 'translateY(8px)' }, {}], {
        duration: 500,
        delay,
        easing: 'ease-out',
        fill: 'backwards',
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [still, delay]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
