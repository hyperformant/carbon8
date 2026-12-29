/**
 * The dashboard's invitations card over the real AuthProvider and the real
 * useInvitations hook, with fetch stubbed: it lists the invitations sent to
 * the signed-in user, accept and decline POST to the invitation and refresh
 * the list, a refusal shows the server's reason, and an unverified address
 * sees the verify prompt instead.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp, resetAuthClient, signedIn, stubFetch } from './_auth-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import { PendingInvitations } from '@/components/PendingInvitations';
import { type InvitationsResponse, useInvitations } from '@/hooks/api/useInvitations';

const LIST = '/api/v1/invitations';
const routes = <Route path="/dashboard" element={<PendingInvitations />} />;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const list = (body: Partial<InvitationsResponse>) =>
  json({ invitations: [], verifyEmail: false, ...body });

const acme = {
  id: 'inv-1',
  role: 'MEMBER' as const,
  expiresAt: '2027-01-01T00:00:00Z',
  organizationName: 'Acme',
};

function calls(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls.map(([url, init]) => `${init?.method ?? 'GET'} ${String(url)}`);
}

beforeEach(() => {
  resetAuthClient();
  signedIn();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PendingInvitations', () => {
  it('lists each invitation with its organization and role', async () => {
    stubFetch({ [LIST]: [list({ invitations: [acme] })] });
    await renderApp('/dashboard', routes);
    expect(await screen.findByText('Acme')).toBeInTheDocument();
    expect(screen.getByText('dashboard.roles.MEMBER')).toBeInTheDocument();
    expect(screen.getByText('invitations.description')).toBeInTheDocument();
  });

  it('renders nothing when there are no invitations', async () => {
    const fetchMock = stubFetch({ [LIST]: [list({})] });
    await renderApp('/dashboard', routes);
    await waitFor(() => expect(calls(fetchMock)).toContain(`GET ${LIST}`));
    expect(screen.queryByText('invitations.title')).not.toBeInTheDocument();
  });

  it('accepting POSTs the invitation and refreshes the list', async () => {
    const fetchMock = stubFetch({
      [LIST]: [list({ invitations: [acme] }), list({})],
      [`${LIST}/inv-1/accept`]: [json({ ok: true })],
    });
    await renderApp('/dashboard', routes);
    await userEvent.click(await screen.findByRole('button', { name: 'invitations.accept' }));

    await waitFor(() => expect(screen.queryByText('Acme')).not.toBeInTheDocument());
    expect(calls(fetchMock)).toContain(`POST ${LIST}/inv-1/accept`);
    expect(calls(fetchMock).filter((c) => c === `GET ${LIST}`)).toHaveLength(2);
  });

  it('declining POSTs the decline action, never accept', async () => {
    const fetchMock = stubFetch({
      [LIST]: [list({ invitations: [acme] }), list({})],
      [`${LIST}/inv-1/decline`]: [json({ ok: true })],
    });
    await renderApp('/dashboard', routes);
    await userEvent.click(await screen.findByRole('button', { name: 'invitations.decline' }));

    await waitFor(() => expect(calls(fetchMock)).toContain(`POST ${LIST}/inv-1/decline`));
    expect(calls(fetchMock)).not.toContain(`POST ${LIST}/inv-1/accept`);
  });

  it("shows the server's reason when accepting fails and keeps the invitation", async () => {
    stubFetch({
      [LIST]: [list({ invitations: [acme] })],
      [`${LIST}/inv-1/accept`]: [json({ error: 'Invitation expired' }, 410)],
    });
    await renderApp('/dashboard', routes);
    await userEvent.click(await screen.findByRole('button', { name: 'invitations.accept' }));

    expect(await screen.findByText('Invitation expired')).toBeInTheDocument();
    expect(screen.getByText('Acme')).toBeInTheDocument();
  });

  it('asks an unverified address to verify, with nothing to accept', async () => {
    stubFetch({ [LIST]: [list({ verifyEmail: true })] });
    await renderApp('/dashboard', routes);
    expect(await screen.findByText('invitations.verifyEmail')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'invitations.accept' })).not.toBeInTheDocument();
  });
});

describe('useInvitations', () => {
  it('does not ask for invitations while signed out', async () => {
    resetAuthClient();
    const fetchMock = stubFetch();
    const { AuthProvider } = await import('@/components/auth/AuthProvider');
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <AuthProvider>{children}</AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const { result } = renderHook(() => useInvitations(), { wrapper });

    await waitFor(() => expect(calls(fetchMock)).toContain('GET /api/v1/auth/settings'));
    expect(result.current.invitations).toEqual([]);
    expect(calls(fetchMock)).not.toContain(`GET ${LIST}`);
  });
});
