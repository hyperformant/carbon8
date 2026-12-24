/**
 * The banner a super admin sees while viewing as another user: it names the
 * user, Stop returns to the admin session, and it is absent otherwise.
 */

import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient, renderApp, resetAuthClient, signedIn, stubFetch } from './_auth-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, string>) => (o?.email ? `${k}:${o.email}` : k),
  }),
}));

import { ImpersonationBanner } from '@/components/ImpersonationBanner';

const routes = <Route path="/dashboard" element={<ImpersonationBanner />} />;

beforeEach(() => {
  resetAuthClient();
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ImpersonationBanner', () => {
  it('names the user being viewed', async () => {
    signedIn({ email: 'target@example.com' }, { impersonatedBy: 'admin-1' });
    await renderApp('/dashboard', routes);
    expect(
      await screen.findByText('admin.impersonating:target@example.com')
    ).toBeInTheDocument();
  });

  it('Stop returns to the admin session and the banner goes away', async () => {
    signedIn({ email: 'target@example.com' }, { impersonatedBy: 'admin-1' });
    await renderApp('/dashboard', routes);
    authClient.admin.stopImpersonating.mockImplementationOnce(async () => {
      signedIn({ role: 'super_admin', email: 'admin@example.com' });
      return { data: {}, error: null };
    });

    await userEvent.click(await screen.findByRole('button', { name: 'admin.stopImpersonating' }));

    expect(authClient.admin.stopImpersonating).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.queryByText(/admin\.impersonating/)).not.toBeInTheDocument()
    );
  });

  it('is absent for an ordinary session', async () => {
    signedIn();
    await renderApp('/dashboard', routes);
    expect(await screen.findByText('at:/dashboard')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'admin.stopImpersonating' })).not.toBeInTheDocument();
  });
});
