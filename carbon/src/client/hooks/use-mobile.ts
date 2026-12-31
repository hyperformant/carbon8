import { useSyncExternalStore } from 'react';

/** Where Tailwind's `md:` does not apply. In rem as well: both move with the reader's text size. */
const PHONE = '(width < 48rem)';

function subscribe(onChange: () => void) {
  const query = window.matchMedia(PHONE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** Whether the window is as narrow as a phone's. Right from the first render on. */
export function useIsMobile(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE).matches);
}
