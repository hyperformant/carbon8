import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';

import '@/lib/i18n';
import Docs from '@/pages/Docs';

// The user docs from the keyboard: the search works inside the menu of a narrow screen,
// and its results open like any other link. An address with a # opens at that heading.

vi.mock('@/components/Nav', () => ({ Nav: () => null }));
vi.mock('@/components/sections/footer', () => ({ default: () => null }));
vi.mock('@/components/SEO', () => ({ SEO: () => null }));

vi.mock('@/lib/docs', () => {
  const pages = ['Start', 'Deploy'].map((title) => ({
    slug: title.toLowerCase(),
    frontmatter: { title, description: '' },
    Component: () => <h2 id={`${title}-smtp`}>SMTP</h2>,
  }));
  return { pages, getPage: (slug: string) => pages.find((page) => page.slug === slug) };
});
vi.mock('@/lib/docs-search', () => ({
  searchDocs: () => [{ slug: 'deploy', title: 'Deploy', snippet: 'your own server' }],
}));

const open = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/docs/:slug" element={<Docs />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

it('opens at the heading that the address names', () => {
  // jsdom has no layout, and no scrollIntoView.
  const reached = vi.fn();
  Element.prototype.scrollIntoView = function () {
    reached(this.id);
  };
  try {
    open('/docs/deploy#Deploy-smtp');
    expect(reached).toHaveBeenCalledExactlyOnceWith('Deploy-smtp');
  } finally {
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  }
});

it('searches the docs in the menu of a narrow screen, with the keyboard only', async () => {
  const user = userEvent.setup();
  open('/docs/start');

  const toggle = screen.getByRole('button', { name: 'Documentation menu' });
  toggle.focus();
  await user.keyboard('{Enter}');
  // jsdom draws both the menu beside the text and this one.
  const menu = () => screen.getAllByRole('complementary')[1];
  await user.tab();
  expect(menu()).toContainElement(document.activeElement as HTMLElement);

  // Neither a space nor Enter closes the menu they are typed in.
  await user.keyboard('your own{Enter}');
  expect(within(menu()).getByRole('textbox')).toHaveValue('your own');

  await user.tab();
  expect(document.activeElement).toHaveTextContent('your own server');
  await user.keyboard('{Enter}');
  expect(screen.getByRole('heading', { level: 1, name: 'Deploy' })).toBeInTheDocument();
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
});
