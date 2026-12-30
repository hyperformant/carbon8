import { IconArrowRight as ArrowRight, IconMenu2 as Menu, IconX as X } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useDocsVisibility } from '@/hooks/api';
import { cn } from '@/lib/utils';
import { useAuth } from './auth/AuthProvider';
import { GitHubStarsButton } from './GitHubStarsButton';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Wordmark } from './Logo';
import { buttonVariants } from './ui/button';

export function Nav() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [isScrolled, setIsScrolled] = useState(false);

  const { userDocsEnabled, apiDocsEnabled } = useDocsVisibility();
  const [mobileOpen, setMobileOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 0);
    };
    // A page can open scrolled, after a reload or from a link to one of its sections.
    handleScroll();

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setMobileOpen(false);
      menuButtonRef.current?.focus();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  const docsLinks = [
    ...(userDocsEnabled ? [{ to: '/docs', label: t('nav.docs') }] : []),
    ...(apiDocsEnabled ? [{ to: '/api/docs', label: t('nav.apiDocs') }] : []),
  ];

  return (
    <nav className="fixed inset-x-0 top-(--top-strip-h) z-50 h-20 px-(--safe-x)">
      {/* Always in the page's color, so the page never shows through it. Only the line fades in. */}
      <div
        className={cn(
          'absolute inset-0 border-b border-transparent bg-background transition-[border-color]',
          mobileOpen && 'max-lg:border-border',
          isScrolled && 'border-border'
        )}
      />
      <div className="relative mx-auto max-w-7xl h-full px-6 flex items-center justify-between">
        {/* Logo & Brand */}
        <Link to="/" className="tap-area relative">
          <Wordmark />
        </Link>

        {/* Desktop nav */}
        <div className="hidden lg:flex items-center gap-2">
          <GitHubStarsButton />
          <LanguageSwitcher />
          {docsLinks.map(({ to, label }) => (
            <Link key={to} to={to} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              {label}
            </Link>
          ))}
          {user ? (
            <Link to="/dashboard" className={cn(buttonVariants({ size: 'sm' }), 'gap-2')}>
              {t('nav.dashboard')}
              <ArrowRight />
            </Link>
          ) : (
            <>
              <Link to="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                {t('nav.logIn')}
              </Link>
              <Link to="/signup" className={buttonVariants({ size: 'sm' })}>
                {t('nav.signUp')}
              </Link>
            </>
          )}
        </div>

        {/* Mobile hamburger */}
        <button
          ref={menuButtonRef}
          type="button"
          className="relative lg:hidden cursor-pointer rounded-md p-2 text-muted-foreground hover:text-foreground transition-colors"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-expanded={mobileOpen}
          aria-controls="nav-menu"
          aria-label={mobileOpen ? t('nav.closeMenu') : t('nav.openMenu')}
        >
          {mobileOpen ? <X className="size-6" /> : <Menu className="size-6" />}
        </button>
      </div>

      {/* Mobile menu. A tap on any link in it closes it. */}
      {mobileOpen && (
        <div
          id="nav-menu"
          className="relative lg:hidden max-h-[calc(100dvh-5rem-var(--top-strip-h))] overflow-y-auto border-b bg-background px-6 py-4"
        >
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <GitHubStarsButton />
          </div>
          {docsLinks.map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              onClick={() => setMobileOpen(false)}
              className="flex min-h-11 items-center font-medium"
            >
              {label}
            </Link>
          ))}
          <div className="flex flex-col gap-3 pt-3 sm:max-w-sm">
            {user ? (
              <Link
                to="/dashboard"
                onClick={() => setMobileOpen(false)}
                className={cn(buttonVariants({ size: 'lg' }), 'gap-2 text-base')}
              >
                {t('nav.dashboard')}
                <ArrowRight />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'text-base')}
                >
                  {t('nav.logIn')}
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMobileOpen(false)}
                  className={cn(buttonVariants({ size: 'lg' }), 'text-base')}
                >
                  {t('nav.signUp')}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
