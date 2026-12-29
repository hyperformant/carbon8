import { useCallback, useState } from 'react';
import { fitLinks } from '@/lib/fit-links';
import type { NavLink } from '@/lib/navigation';

/**
 * How many links of a bar fit in it. `list` goes on the list that holds them, with
 * the More button as its last item. Every item is always in the list, so that it can
 * be measured: its size follows the language, the font and the reader's text size.
 * The ones that do not fit are out of the row and hidden.
 */
export function useFittingLinks(links: NavLink[], vertical = false) {
  const [fits, setFits] = useState(links.length);
  const paths = links.map((link) => link.to).join();

  // Runs again for every new list element: turning a phone puts another bar on the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: other links are other items to measure
  const list = useCallback(
    (bar: HTMLUListElement) => {
      const measure = () => {
        const size = (element: Element) => {
          const { width, height } = element.getBoundingClientRect();
          return vertical ? height : width;
        };
        const sizes = [...bar.children].map(size);
        const more = sizes.pop() ?? 0;
        const { rowGap, columnGap } = getComputedStyle(bar);
        const gap = Number.parseFloat(vertical ? rowGap : columnGap) || 0;
        setFits(fitLinks(size(bar), sizes, gap, more));
      };
      measure();
      const observer = new ResizeObserver(measure);
      for (const element of [bar, ...bar.children]) observer.observe(element);
      return () => observer.disconnect();
    },
    [paths, vertical]
  );

  return { list, fits };
}

/** For an item of that list that does not fit. It keeps the size it has in the row. */
export const HIDDEN_ITEM = 'invisible absolute w-max';
