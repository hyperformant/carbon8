/**
 * Where a social or magic-link sign-in lands: with no session it goes back to
 * sign-in with an error, with one it goes to the dashboard, and a super admin
 * gets the ForwardAuth cookie minted before leaving.
 */

import { screen, waitFor } from '@testing-library/react';
import { Route } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderApp, resetAuthClient, signedIn, signedOut, stubFetch } from './_auth-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import AuthCallback from '@/pages/AuthCallback';

const routes = <Route path="/auth/callback" element={<AuthCallback />} />;
const COOKIE = '/api/v1/admin/forwardauth-cookie';

beforeEach(() => {
  resetAuthClient();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AuthCallback', () => {
  it('sends a visitor with no session back to sign-in with an error', async () => {
    signedOut();
    stubFetch();
    await renderApp('/auth/callback', routes);
    expect(await screen.findByText('at:/login?error=auth_failed')).toBeInTheDocument();
  });

  it('sends a signed-in user to the dashboard without minting the admin cookie', async () => {
    signedIn();
    const fetchMock = stubFetch();
    await renderApp('/auth/callback', routes);
    expect(await screen.findByText('at:/dashboard')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain(COOKIE);
  });

  it('waits for the super admin ForwardAuth cookie, then goes to the dashboard', async () => {
    signedIn({ role: 'super_admin' });
    const fetchMock = stubFetch();
    const answer = fetchMock.getMockImplementation();
    let release: () => void = () => {};
    const minted = new Promise<void>((r) => {
      release = r;
    });
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input) === COOKIE) {
        await minted;
        return new Response(null, { status: 204 });
      }
      return answer?.(input, init) ?? new Response(null, { status: 204 });
    });

    await renderApp('/auth/callback', routes);
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(COOKIE, expect.objectContaining({ method: 'POST' }))
    );
    expect(screen.getByText('at:/auth/callback')).toBeInTheDocument();

    release();
    expect(await screen.findByText('at:/dashboard')).toBeInTheDocument();
  });
});
