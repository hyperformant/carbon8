import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';

import '@/lib/i18n';
import { OrganizationNotFound } from '@/components/OrganizationNotFound';
import { OrganizationsProvider } from '@/hooks/useOrganizations';
import Members from '@/pages/organizations/Members';

// What an organization's page shows without its organization. Before the organizations
// are read, and when they cannot be read, it must not say that this one does not exist.

vi.mock('@/components/PageHeader', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'user-1', email: 'jane@example.com' } }),
}));

afterEach(() => vi.unstubAllGlobals());

function renderPage(page: ReactNode) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <OrganizationsProvider>
        <MemoryRouter>{page}</MemoryRouter>
      </OrganizationsProvider>
    </QueryClientProvider>
  );
}

it.each<[string, () => Promise<Response>, string, string[]]>([
  ['is loading', () => new Promise(() => {}), 'Loading...', []],
  [
    'failed',
    async () => Response.json({ error: 'Database is down' }, { status: 500 }),
    'Could not be loaded',
    ['Database is down'],
  ],
  [
    'has no such organization',
    async () => Response.json({ memberships: [] }),
    'Organization Not Found',
    ["The organization you're looking for doesn't exist or you don't have access."],
  ],
])('says so when the list %s', async (_name, answer, title, texts) => {
  vi.stubGlobal('fetch', answer);
  renderPage(<OrganizationNotFound />);
  expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
  for (const text of texts) expect(screen.getByText(text)).toBeInTheDocument();
});

it('has the title of the Members page while the organization loads', () => {
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  renderPage(<Members />);
  expect(screen.getByRole('heading', { level: 1, name: 'Team Members' })).toBeInTheDocument();
});
