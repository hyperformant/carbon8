/**
 * A failed request shows its error, never the "nothing here yet" state, an
 * empty map or a switch that is off. A list that is there stays when it cannot
 * be read again.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType, ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '@/lib/i18n';

// The header pulls in the notification and account menus; this test is about
// the list body only.
vi.mock('@/components/PageHeader', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock('@/components/auth/AuthProvider', () => ({
  useAuth: () => ({ user: { id: 'me' }, impersonateUser: vi.fn() }),
}));

import AdminContactSubmissions from '@/pages/admin/ContactSubmissions';
import AdminCrawlers from '@/pages/admin/Crawlers';
import Infrastructure from '@/pages/admin/Infrastructure';
import AdminJobs from '@/pages/admin/Jobs';
import AdminNewsletter from '@/pages/admin/Newsletter';
import AdminNotifications from '@/pages/admin/Notifications';
import AdminOrganizations from '@/pages/admin/Organizations';
import AdminSecurityEvents from '@/pages/admin/SecurityEvents';
import AdminSettings from '@/pages/admin/Settings';
import AdminUsers from '@/pages/admin/Users';

const failed = async () => Response.json({ error: 'Database unavailable' }, { status: 500 });
const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(failed);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderPage(page: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{page}</MemoryRouter>
    </QueryClientProvider>
  );
  return queryClient;
}

describe('admin pages when the request fails', () => {
  it('Newsletter shows the error instead of "No subscribers yet."', async () => {
    renderPage(<AdminNewsletter />);

    expect(await screen.findByText('Database unavailable')).toBeInTheDocument();
    expect(screen.queryByText('No subscribers yet.')).toBeNull();
    // Its four figures.
    await vi.waitFor(() => expect(screen.getAllByText('Could not be loaded')).toHaveLength(4));
  });

  it('Jobs shows the error in both lists instead of their empty text', async () => {
    renderPage(<AdminJobs />);

    expect(await screen.findAllByText('Database unavailable')).toHaveLength(2);
    expect(screen.queryByText(/No job history yet/)).toBeNull();
    expect(screen.queryByText('No execution history yet.')).toBeNull();
  });

  it('Contact Submissions shows the error instead of "No contact submissions yet."', async () => {
    renderPage(<AdminContactSubmissions />);

    expect(await screen.findByText('Database unavailable')).toBeInTheDocument();
    expect(screen.queryByText('No contact submissions yet.')).toBeNull();
  });

  it('AI Visibility shows the error instead of "No crawler visits yet"', async () => {
    renderPage(<AdminCrawlers />);

    expect(await screen.findByText('Database unavailable')).toBeInTheDocument();
    expect(screen.queryByText('No crawler visits yet')).toBeNull();
  });

  it('Infrastructure says that the topology and the environment are not known', async () => {
    renderPage(<Infrastructure />);

    expect(await screen.findByText('Could not be loaded')).toBeInTheDocument();
    expect(screen.getByText('Environment').parentElement).toHaveTextContent('Environment–');
    expect(screen.getByText('HA Mode').parentElement).toHaveTextContent('HA Mode–');
  });

  it('Settings shows no switch, and names each one once the settings are there', async () => {
    renderPage(<AdminSettings />);
    // This request is tried twice, one second apart.
    expect(
      await screen.findAllByText('Could not be loaded', {}, { timeout: 3000 })
    ).toHaveLength(3);
    expect(screen.queryByRole('switch')).toBeNull();
    cleanup();

    const settings = { mfaEnabled: true, userDocsEnabled: true, apiDocsEnabled: false };
    fetchMock.mockImplementation(async () => Response.json({ settings, lockedAccounts: [] }));
    renderPage(<AdminSettings />);
    expect(await screen.findByRole('switch', { name: 'User Docs' })).toBeChecked();
    expect(screen.getByRole('switch', { name: /^API/ })).not.toBeChecked();
    for (const control of screen.getAllByRole('switch')) expect(control).toHaveAccessibleName();
  });

  it('still shows the empty state when the request succeeds with no rows', async () => {
    fetchMock.mockImplementation(
      async () =>
        Response.json({ subscribers: [], total: 0, active: 0, pending: 0, unsubscribed: 0 })
    );
    renderPage(<AdminNewsletter />);

    expect(await screen.findByText('No subscribers yet.')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox'), 'x');
    expect(await screen.findByText('No subscribers match your search.')).toBeInTheDocument();
  });

  it('Jobs does not call the history empty while it loads', async () => {
    fetchMock.mockImplementation(async (path: string) =>
      path.includes('/history')
        ? new Promise(() => {})
        : Response.json({ jobs: [], history: [] })
    );
    renderPage(<AdminJobs />);

    expect(await screen.findByText(/No job history yet/)).toBeInTheDocument();
    expect(screen.queryByText('No execution history yet.')).toBeNull();
  });
});

describe('admin lists when a later request fails', () => {
  const id = '1';
  const createdAt = '2026-12-20T10:00:00Z';
  const pagination = { total: 1, totalPages: 1 };

  it.each<[string, ComponentType, object, string]>([
    [
      'Newsletter',
      AdminNewsletter,
      {
        subscribers: [{ id, email: 'reader@example.com', name: null, status: 'active', created_at: createdAt }],
        ...{ total: 1, active: 1, pending: 0, unsubscribed: 0 },
      },
      'reader@example.com',
    ],
    [
      'Jobs',
      AdminJobs,
      { jobs: [], history: [{ id, job_name: 'cleanup', status: 'failed', started_at: createdAt, error: 'Disk is full' }] },
      'Disk is full',
    ],
    [
      'Contact Submissions',
      AdminContactSubmissions,
      { submissions: [{ id, name: 'Jane', email: 'jane@example.com', subject: 'A question', message: '', status: 'read', created_at: createdAt }], total: 1 },
      'A question',
    ],
    [
      'Users',
      AdminUsers,
      { users: [{ id, email: 'jane@example.com', name: 'Jane', organizationCount: 1, lastSignIn: null, createdAt }], pagination },
      'jane@example.com',
    ],
    [
      'Organizations',
      AdminOrganizations,
      { organizations: [{ id, name: 'Acme', slug: 'acme', plan: 'FREE', memberCount: 1, createdAt }], pagination },
      'Acme',
    ],
    [
      'Security Events',
      AdminSecurityEvents,
      { events: [{ id, type: 'session_revoked', occurredAt: createdAt, actorEmail: 'jane@example.com', metadata: {} }], pagination },
      'jane@example.com',
    ],
    [
      'Notifications',
      AdminNotifications,
      { notifications: [{ id, title: 'Back at noon', type: 'info', visibility: 'all', dismissible: true, isActive: true, createdAt, updatedAt: createdAt }] },
      'Back at noon',
    ],
  ])('%s keeps what it shows', async (_name, Page, body, row) => {
    fetchMock.mockImplementation(async () => Response.json(body));
    const queryClient = renderPage(<Page />);
    expect(await screen.findByText(row)).toBeInTheDocument();

    fetchMock.mockReset().mockImplementation(failed);
    await act(async () => {
      await queryClient.refetchQueries();
      // The page hears of it one timer later.
      await new Promise((resolve) => setTimeout(resolve));
    });
    expect(fetchMock).toHaveBeenCalled();
    expect(screen.getByText(row)).toBeInTheDocument();
    expect(screen.queryByText('Database unavailable')).toBeNull();
  });
});
