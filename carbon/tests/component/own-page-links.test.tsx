/**
 * Links from a public page to another page of the app: they open in the same tab without
 * loading the app again, and one with a `#` stops at that part of the page. No two links of a
 * footer go to the same place.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/lib/i18n';
import { Carbon8Footer } from '@/components/Carbon8Footer';
import { ScrollToTarget } from '@/components/ScrollToTarget';
import FAQ from '@/components/sections/faq';
import Footer from '@/components/sections/footer';
import { LinkButton } from '@/components/ui/link-button';
import en from '@/locales/en.json';
import { LocationProbe } from './_auth-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
vi.mock('@/hooks/api', () => ({
  useDocsVisibility: () => ({ userDocsEnabled: true, apiDocsEnabled: true, isLoading: false }),
}));

// jsdom has no layout. These record which part of the page was brought into view.
const reached = vi.fn();
beforeEach(() => {
  vi.stubGlobal('scrollTo', () => reached('top'));
  Element.prototype.scrollIntoView = function () {
    reached(this.id);
  };
});
afterEach(() => {
  reached.mockReset();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

const open = (path: string, content: ReactNode) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ScrollToTarget />
      <Routes>
        <Route path="/" element={<div id="features" />} />
        <Route path="*" element={null} />
      </Routes>
      {content}
      <LocationProbe />
    </MemoryRouter>
  );
const location = () => screen.getByTestId('location').textContent;

describe('a link with a #', () => {
  it('goes from /pricing to that part of the home page, and there again', async () => {
    open('/pricing', <Footer />);
    const link = screen.getByRole('link', { name: en.footer.product.features });
    expect(link).not.toHaveAttribute('target');

    await userEvent.click(link);
    expect(location()).toBe('at:/');
    expect(reached).toHaveBeenLastCalledWith('features');

    reached.mockReset();
    await userEvent.click(link);
    expect(reached).toHaveBeenCalledExactlyOnceWith('features');
  });

  it('without one a page opens at its top', async () => {
    open('/', <Footer />);
    reached.mockReset();
    await userEvent.click(screen.getByRole('link', { name: en.footer.product.pricing }));
    expect(location()).toBe('at:/pricing');
    expect(reached).toHaveBeenCalledExactlyOnceWith('top');
  });
});

describe('the links of a footer', () => {
  const app = readFileSync(join(process.cwd(), 'src', 'client', 'App.tsx'), 'utf8');
  const pages = [...app.matchAll(/path="(\/[^":]*)"/g)].map((match) => match[1]);

  it.each([
    ['every public page', Footer],
    ['/carbon8', Carbon8Footer],
  ])('on %s: each goes somewhere else, to a page that exists', (_where, AnyFooter) => {
    open('/', <AnyFooter />);
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href') ?? '');
    expect(hrefs.filter((href, i) => hrefs.indexOf(href) !== i)).toEqual([]);
    const own = hrefs.filter((href) => href.startsWith('/')).map((href) => href.split('#')[0]);
    expect(own.filter((path) => !pages.includes(path))).toEqual([]);
  });

  it('"API reference" is the API reference, not the user docs', () => {
    open('/', <Footer />);
    const link = screen.getByRole('link', { name: en.footer.docs.apiReference });
    expect(link).toHaveAttribute('href', '/api/docs');
  });
});

describe('a link to a page of the app', () => {
  it('is opened by the router', async () => {
    open('/', <LinkButton href="/signup">Start</LinkButton>);
    await userEvent.click(screen.getByRole('link', { name: 'Start' }));
    expect(location()).toBe('at:/signup');
  });

  it('also in the answer of a question', async () => {
    open('/', <FAQ />);
    await userEvent.click(screen.getByRole('button', { name: en.home.faq.docs.question }));
    await userEvent.click(await screen.findByRole('link', { name: en.home.faq.docs.link }));
    expect(location()).toBe('at:/docs');
  });

  // The router has no page for it and would say "not found".
  it.each(['/terms.pdf', '/terms.pdf#page=2'])('but the file %s is not', async (href) => {
    // After React: jsdom cannot open an address.
    document.addEventListener('click', (event) => event.preventDefault(), { once: true });
    open('/', <LinkButton href={href}>Read them</LinkButton>);
    await userEvent.click(screen.getByRole('link', { name: 'Read them' }));
    expect(location()).toBe('at:/');
  });

  it.each(['https://example.com/', '//example.com/', '#pricing', 'mailto:jane@example.com'])(
    'but %s is a plain link',
    (href) => {
      open('/', <LinkButton href={href}>Elsewhere</LinkButton>);
      expect(screen.getByRole('link', { name: 'Elsewhere' })).toHaveAttribute('href', href);
    }
  );
});
