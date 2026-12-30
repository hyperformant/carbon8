import {
  IconBook2 as BookOpen,
  IconChevronRight as ChevronRight,
  IconMenu2 as Menu,
  IconSearch as Search,
  IconX as X,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { Nav } from '@/components/Nav';
import { SEO } from '@/components/SEO';
import FooterSection from '@/components/sections/footer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  type PackageManager,
  replacePackageManager,
  SHOW_PACKAGE_MANAGER_SWITCHER,
  usePackageManager,
} from '@/hooks/usePackageManager';
import { getPage, pages } from '@/lib/docs';
import { type SearchResult, searchDocs } from '@/lib/docs-search';
import { cn } from '@/lib/utils';

function DocsSearch({ onNavigate }: { onNavigate?: () => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSearch = useCallback((value: string) => {
    setQuery(value);
    if (value.length >= 2) {
      setResults(searchDocs(value));
      setIsOpen(true);
    } else {
      setResults([]);
      setIsOpen(false);
    }
  }, []);

  const handleSelect = () => {
    setQuery('');
    setIsOpen(false);
    onNavigate?.();
  };

  // Cmd+K / Ctrl+K keyboard shortcut
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setIsOpen(false);
        inputRef.current?.blur();
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);

  return (
    <search
      className="relative mb-4 block"
      // The results stay open while the focus is in them, so Tab gets there from the field.
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setIsOpen(false);
      }}
    >
      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
        <Input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          onFocus={() => query.length >= 2 && setIsOpen(true)}
          placeholder="Search docs..."
          className="pl-8 pr-14"
        />
        <Kbd className="absolute right-2 top-1/2 hidden -translate-y-1/2 sm:inline-flex">⌘K</Kbd>
      </div>

      {/* Results dropdown */}
      {isOpen && results.length > 0 && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-border-strong bg-popover p-1.5">
          {results.map((result) => (
            <Link
              key={result.slug}
              to={`/docs/${result.slug}`}
              onClick={handleSelect}
              // Safari does not focus a pressed link: the field would lose the focus to
              // nothing, and the results close before the click.
              onMouseDown={(e) => e.preventDefault()}
              className="block rounded-md px-3 py-2 text-sm hover:bg-accent transition-colors focus-visible:-outline-offset-2"
            >
              <div className="font-medium">{result.title}</div>
              <div className="text-xs text-muted-foreground truncate">{result.snippet}</div>
            </Link>
          ))}
        </div>
      )}

      {isOpen && query.length >= 2 && results.length === 0 && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-border-strong bg-popover p-3">
          <p className="text-sm text-muted-foreground">No results found.</p>
        </div>
      )}
    </search>
  );
}

function DocsSidebar({
  currentSlug,
  onNavigate,
}: {
  currentSlug: string;
  onNavigate?: () => void;
}) {
  return (
    <nav className="space-y-1">
      <DocsSearch onNavigate={onNavigate} />
      {pages.map((page) => (
        <Link
          key={page.slug}
          to={`/docs/${page.slug}`}
          onClick={onNavigate}
          aria-current={page.slug === currentSlug ? 'page' : undefined}
          className={cn(
            'flex items-center gap-2 rounded-md border px-3 py-2 text-sm transition-colors focus-visible:-outline-offset-2',
            page.slug === currentSlug
              ? 'panel-brand font-medium text-foreground'
              : 'border-transparent text-muted-foreground hover:text-foreground hover:bg-accent-strong'
          )}
        >
          {page.frontmatter.title}
        </Link>
      ))}
    </nav>
  );
}

export function DocsIndex() {
  // Redirect to the first doc page
  if (pages.length > 0) {
    return <Navigate to={`/docs/${pages[0].slug}`} replace />;
  }

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <main className="mx-auto max-w-3xl px-6 pt-32 pb-24 text-center">
        <h1 className="mb-4 text-2xl">No documentation yet</h1>
        <p className="text-muted-foreground">Check back soon!</p>
      </main>
    </div>
  );
}

const PM_OPTIONS: PackageManager[] = ['npm', 'pnpm', 'bun'];

// Docs are authored against npm; only rewrite snippets that actually invoke
// it. Word-boundary matched so `npm_config_*` and the like are left alone.
const NPM_INVOCATION = /\bnpm\b/;

function PackageManagerSwitcher({
  pm,
  onChange,
}: {
  pm: PackageManager;
  onChange: (pm: PackageManager) => void;
}) {
  return (
    <ToggleGroup
      value={[pm]}
      onValueChange={(values) => {
        const next = values[0] as PackageManager | undefined;
        if (next) onChange(next);
      }}
      variant="outline"
      size="sm"
      className="shrink-0"
    >
      {PM_OPTIONS.map((option) => (
        <ToggleGroupItem key={option} value={option} className="text-xs px-2.5">
          {option}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function DocsPage() {
  const { t } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const { hash } = useLocation();
  const page = slug ? getPage(slug) : undefined;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pm, setPm] = usePackageManager();

  const mdxComponents = useMemo(
    () => ({
      code: ((rawProps: unknown) => {
        const { children, ...props } = rawProps as Record<string, unknown> & {
          children?: React.ReactNode;
        };
        const content =
          typeof children === 'string' && NPM_INVOCATION.test(children)
            ? replacePackageManager(children, pm)
            : children;
        return <code {...props}>{content}</code>;
      }) as React.ComponentType<unknown>,
    }),
    [pm]
  );

  // Opened by its address, this page waits for a setting (App.tsx), so ScrollToTarget looks
  // for the heading before there is one.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  if (!page) {
    return (
      <div className="min-h-screen bg-background">
        <Nav />
        <main className="mx-auto max-w-3xl px-6 pt-32 pb-24 text-center">
          <h1 className="mb-4 text-2xl">Page not found</h1>
          <Button variant="outline" asChild>
            <Link to="/docs" className="inline-flex items-center gap-2">
              <BookOpen className="size-4 shrink-0" />
              Browse docs
            </Link>
          </Button>
        </main>
      </div>
    );
  }

  // Find prev/next pages
  const currentIndex = pages.findIndex((p) => p.slug === slug);
  const prevPage = currentIndex > 0 ? pages[currentIndex - 1] : null;
  const nextPage = currentIndex < pages.length - 1 ? pages[currentIndex + 1] : null;

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <SEO title={page.frontmatter.title} description={page.frontmatter.description} />

      <div className="mx-auto max-w-7xl px-6 pt-28 pb-24">
        <div className="flex gap-10">
          {/* Desktop sidebar */}
          <aside className="hidden lg:block w-56 shrink-0 sticky top-[calc(7rem+var(--top-strip-h))] h-[calc(100vh-8rem-var(--top-strip-h))] overflow-y-auto">
            <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Documentation
            </h3>
            <DocsSidebar currentSlug={slug || ''} />
          </aside>

          {/* Mobile sidebar toggle */}
          <Button
            variant="outline"
            size="icon-sm"
            className="fixed right-[calc(1.5rem+var(--safe-x))] bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-50 bg-background hover:bg-background lg:hidden"
            aria-label={t('common.docsMenu')}
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(!sidebarOpen)}
          >
            {sidebarOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </Button>

          {/* Mobile sidebar overlay */}
          {sidebarOpen && (
            <div className="fixed inset-0 z-40 lg:hidden">
              {/* Out of the Tab order: the button above opens and closes the menu there. */}
              <button
                type="button"
                tabIndex={-1}
                aria-label={t('common.closeDocsMenu')}
                className="absolute inset-0 size-full bg-overlay"
                onClick={() => setSidebarOpen(false)}
              />
              <aside className="absolute left-0 top-[calc(5rem+var(--top-strip-h))] bottom-0 w-[calc(16rem+var(--safe-x))] bg-background border-r p-6 pl-[calc(1.5rem+var(--safe-x))] pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto">
                <h3 className="mb-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Documentation
                </h3>
                <DocsSidebar currentSlug={slug || ''} onNavigate={() => setSidebarOpen(false)} />
              </aside>
            </div>
          )}

          {/* Main content */}
          <main className="min-w-0 flex-1">
            <header className="mb-10">
              <div className="flex items-start justify-between gap-4">
                <h1 className="mb-3 text-4xl">{page.frontmatter.title}</h1>
                {SHOW_PACKAGE_MANAGER_SWITCHER && (
                  <PackageManagerSwitcher pm={pm} onChange={setPm} />
                )}
              </div>
              {page.frontmatter.description && (
                <p className="text-lg text-muted-foreground">{page.frontmatter.description}</p>
              )}
            </header>

            <article className="prose max-w-none">
              <page.Component components={mdxComponents} />
            </article>

            {/* Prev / Next navigation */}
            <div className="mt-16 border-t pt-8 flex items-center justify-between gap-4">
              {prevPage ? (
                <Link
                  to={`/docs/${prevPage.slug}`}
                  className="group flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  <ChevronRight className="size-4 rotate-180 group-hover:-translate-x-0.5 transition-transform" />
                  {prevPage.frontmatter.title}
                </Link>
              ) : (
                <div />
              )}
              {nextPage && (
                <Link
                  to={`/docs/${nextPage.slug}`}
                  className="group flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
                >
                  {nextPage.frontmatter.title}
                  <ChevronRight className="size-4 group-hover:translate-x-0.5 transition-transform" />
                </Link>
              )}
            </div>
          </main>
        </div>
      </div>

      <FooterSection />
    </div>
  );
}

/** Default export for React.lazy() route-level code splitting */
export default function DocsRoute() {
  const { slug } = useParams<{ slug: string }>();
  return slug ? <DocsPage /> : <DocsIndex />;
}
