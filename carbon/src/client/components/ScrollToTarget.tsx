import { useEffect, useLayoutEffect, useState } from 'react';
import { useLocation } from 'react-router';

/**
 * A page opens at its top, and a link such as `/#features` at that part of it. The router
 * changes the page without scrolling. How far below the header a part stops is in index.css.
 */
export function ScrollToTarget() {
  const { pathname, hash, key } = useLocation();
  const [opened] = useState(key);

  // public/theme-init.js marks the page the browser opened. The next ones mark themselves.
  useLayoutEffect(() => {
    if (key !== opened) document.head.removeAttribute('data-app');
  }, [key, opened]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional trigger on route change
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the same link clicked again has a new key
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash, key]);

  return null;
}
