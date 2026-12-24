/**
 * The admin Security Events page: lists what the API returns, sends the
 * user and date filters as query params, and shows a failed load as an
 * error, never as an empty list.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/PageHeader', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

import '@/lib/i18n';
import AdminSecurityEvents from '@/pages/admin/SecurityEvents';

const fetchMock = vi.fn();

const event = {
  id: 'e1',
  occurredAt: '2026-12-23T10:00:00+00:00',
  type: 'sign_in_failed',
  actorUserId: null,
  actorEmail: null,
  subjectUserId: 'u1',
  subjectEmail: 'owner@example.test',
  organizationId: null,
  ip: '203.0.113.5',
  userAgent: 'UA',
  metadata: { email: 'owner@example.test' },
};

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AdminSecurityEvents />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const lastQuery = () =>
  new URL(String(fetchMock.mock.calls.at(-1)?.[0]), 'http://app.test').searchParams;

describe('AdminSecurityEvents', () => {
  it('lists the events with their label, account and IP', async () => {
    fetchMock.mockResolvedValue(ok({ events: [event], pagination: { total: 1, totalPages: 1 } }));
    renderPage();

    expect(await screen.findByText('Sign-in failed')).toBeInTheDocument();
    expect(screen.getByText('owner@example.test')).toBeInTheDocument();
    expect(screen.getByText('203.0.113.5')).toBeInTheDocument();
    expect(screen.getByText('Events (1)')).toBeInTheDocument();
    expect(lastQuery().get('page')).toBe('1');
  });

  it('sends the account and date filters to the API', async () => {
    fetchMock.mockResolvedValue(ok({ events: [], pagination: { total: 0, totalPages: 1 } }));
    renderPage();
    expect(await screen.findByText('No security events match these filters.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Account id or email'), {
      target: { value: 'owner@example.test' },
    });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });

    await waitFor(() => {
      expect(lastQuery().get('user')).toBe('owner@example.test');
      expect(lastQuery().get('from')).toBe('2026-12-01');
    });
    expect(lastQuery().has('type')).toBe(false);
  });

  it('shows a failed load as an error, not as an empty list', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'Database unavailable' }), { status: 500 })
    );
    renderPage();

    expect(await screen.findByText('Database unavailable')).toBeInTheDocument();
    expect(screen.queryByText('No security events match these filters.')).toBeNull();
  });
});
