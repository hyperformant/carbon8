import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { hasExplicitLayout } from '@/lib/route-layout';
import { cn } from '@/lib/utils';
import { ImpersonationBanner } from './ImpersonationBanner';
import { NotificationBar } from './NotificationDrawer';
import { buttonVariants } from './ui/button';

/**
 * The first thing on every page: the bars that are about the whole app, one above the
 * other. They stay at the top while the page scrolls. `--top-strip-h` on <html> is their
 * height, and everything else that sticks to the top of the window starts below it.
 */
export function TopStrip() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    const { style } = document.documentElement;
    const observer = new ResizeObserver(() => {
      style.setProperty('--top-strip-h', `${element.getBoundingClientRect().height}px`);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      style.removeProperty('--top-strip-h');
    };
  }, []);

  return (
    <>
      {/* Here and not in AppLayout, so that it comes before the buttons of the bars. */}
      {hasExplicitLayout(pathname) && (
        <a
          href="#content"
          className={cn(
            buttonVariants(),
            'fixed top-2 left-2 z-60 -translate-y-20 focus:translate-y-0'
          )}
        >
          {t('navigation.skipToContent')}
        </a>
      )}
      <div ref={strip} data-top-strip className="sticky top-0 z-50">
        <ImpersonationBanner />
        <NotificationBar />
      </div>
    </>
  );
}
