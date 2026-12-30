/**
 * Which super admins see the admin pages, and which see the page that links to
 * the two-factor setup. admin-access.test.tsx has the gate in the real App.
 */

import { screen } from '@testing-library/react';
import { Route } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TwoFactorGate } from '@/components/admin/TwoFactorGate';
import { authClient, renderApp, resetAuthClient, signedIn, stubFetch } from './_auth-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeEach(() => {
  resetAuthClient();
  stubFetch();
  vi.stubGlobal('PublicKeyCredential', () => undefined);
});
afterEach(() => vi.unstubAllGlobals());

it.each([
  ['a session that passed two-factor', { twoFactorEnabled: true }, true, 0, true],
  ['an authenticator app, not asked for yet', { twoFactorEnabled: true }, false, 0, true],
  ['a passkey, not asked for yet', {}, false, 1, true],
  ['no second factor', {}, false, 0, false],
])('%s', async (_name, user, twoFactorVerified, passkeys, opens) => {
  signedIn({ role: 'super_admin', ...user }, { twoFactorVerified });
  authClient.passkey.listUserPasskeys.mockResolvedValue({
    data: Array.from({ length: passkeys }, (_, i) => ({ id: `k${i}` })),
    error: null,
  });
  // The session is there before the gate is, as in the App.
  const { useAuth } = await import('@/components/auth/AuthProvider');
  const Page = () =>
    useAuth().user && (
      <TwoFactorGate>
        <p>admin-page</p>
      </TwoFactorGate>
    );
  await renderApp('/admin/users', <Route path="*" element={<Page />} />);

  if (opens) {
    expect(await screen.findByText('admin-page')).toBeInTheDocument();
  } else {
    expect(await screen.findByRole('link', { name: 'admin.twoFactorGate.setUp' })).toBeInTheDocument();
    expect(screen.queryByText('admin-page')).toBeNull();
  }
});
