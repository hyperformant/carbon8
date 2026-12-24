/**
 * Passkeys in the UI, over the real AuthProvider and a mocked auth client:
 * the sign-in button (only where the browser has passkeys), the list in
 * Settings > Security (add with a name, remove), and the step-up prompt for
 * an account whose second factor is a passkey.
 */

import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient, renderApp, resetAuthClient, signedIn, stubFetch } from './_auth-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: { name?: string }) => (o?.name ? `${k}:${o.name}` : k),
  }),
}));

import { PasskeyButton } from '@/components/auth/PasskeyButton';
import { PasskeySettings } from '@/components/auth/PasskeySettings';
import Login from '@/pages/Login';

const routes = (
  <>
    <Route path="/login" element={<Login />} />
    <Route path="/signup" element={<Login />} />
    <Route path="/settings/security" element={<PasskeySettings />} />
    <Route
      path="/button"
      element={<PasskeyButton label="use" onUse={() => Promise.reject(new Error('no'))} />}
    />
  </>
);
const LAPTOP = { id: 'pk-1', name: 'Laptop', createdAt: '2026-12-01T00:00:00Z' };
const listOnce = (...keys: object[]) =>
  authClient.passkey.listUserPasskeys.mockResolvedValueOnce({ data: keys, error: null });

beforeEach(() => {
  resetAuthClient();
  stubFetch();
  vi.stubGlobal('PublicKeyCredential', class {});
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sign-in page', () => {
  it('signs in with a passkey, asking for no email', async () => {
    await renderApp('/login', routes);
    authClient.signIn.passkey.mockImplementationOnce(async () => {
      signedIn({}, { twoFactorVerified: true });
      return { data: {}, error: null };
    });
    await userEvent.click(await screen.findByRole('button', { name: 'auth.signInWithPasskey' }));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('at:/dashboard'));
  });

  it('announces a passkey sign-in that did not finish', async () => {
    authClient.signIn.passkey.mockResolvedValueOnce({ data: null, error: { status: 400 } });
    await renderApp('/login', routes);
    await userEvent.click(await screen.findByRole('button', { name: 'auth.signInWithPasskey' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('auth.errors.passkeyFailed');
  });

  it('offers no passkey in a browser without them, or when signing up', async () => {
    const { unmount } = await renderApp('/signup', routes);
    await screen.findByRole('button', { name: 'auth.signUp' });
    expect(screen.queryByRole('button', { name: 'auth.signInWithPasskey' })).toBeNull();
    unmount();
    vi.stubGlobal('PublicKeyCredential', undefined);
    await renderApp('/login', routes);
    await screen.findByRole('button', { name: 'auth.signInAction' });
    expect(screen.queryByRole('button', { name: 'auth.signInWithPasskey' })).toBeNull();
  });
});

it('PasskeyButton says so when its action fails, and can be used again', async () => {
  await renderApp('/button', routes);
  await userEvent.click(await screen.findByRole('button', { name: 'use' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('auth.errors.passkeyFailed');
  expect(screen.getByRole('button', { name: 'use' })).toBeEnabled();
});

describe('Settings > Security', () => {
  it('adds a named passkey and lists it', async () => {
    signedIn();
    await renderApp('/settings/security', routes);
    expect(await screen.findByText('security.passkeys.empty')).toBeInTheDocument();
    listOnce(LAPTOP);
    await userEvent.type(screen.getByLabelText('security.passkeys.nameLabel'), ' Laptop ');
    await userEvent.click(screen.getByRole('button', { name: 'security.passkeys.add' }));
    const list = await screen.findByRole('list', { name: 'security.passkeys.title' });
    expect(within(list).getByText('Laptop')).toBeInTheDocument();
    expect(authClient.passkey.addPasskey).toHaveBeenCalledWith({ name: 'Laptop' });
  });

  it('removes one after a confirmation', async () => {
    signedIn({}, { twoFactorVerified: true });
    listOnce(LAPTOP);
    await renderApp('/settings/security', routes);
    await userEvent.click(
      await screen.findByRole('button', { name: 'security.passkeys.removeNamed:Laptop' })
    );
    expect(authClient.passkey.deletePasskey).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'common.remove' }));
    expect(await screen.findByText('security.passkeys.empty')).toBeInTheDocument();
    expect(authClient.passkey.deletePasskey).toHaveBeenCalledWith({ id: 'pk-1' });
  });

  it('an account whose only second factor is a passkey steps up with it, then retries', async () => {
    signedIn();
    authClient.passkey.listUserPasskeys.mockResolvedValue({ data: [LAPTOP], error: null });
    authClient.passkey.addPasskey.mockResolvedValueOnce({
      data: null,
      error: { status: 403, code: 'MFA_REQUIRED' },
    });
    await renderApp('/settings/security', routes);
    await userEvent.type(await screen.findByLabelText('security.passkeys.nameLabel'), 'Phone');
    await userEvent.click(screen.getByRole('button', { name: 'security.passkeys.add' }));

    expect(await screen.findByText('auth.stepUp.passkeyDescription')).toBeInTheDocument();
    expect(screen.queryByLabelText('auth.mfa.codeLabel')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'auth.stepUp.usePasskey' }));
    await waitFor(() => expect(authClient.passkey.addPasskey).toHaveBeenCalledTimes(2));
    expect(authClient.signIn.passkey).toHaveBeenCalledTimes(1);
    authClient.passkey.listUserPasskeys.mockResolvedValue({ data: [], error: null });
  });

  it('an old session is sent to sign in again', async () => {
    signedIn();
    authClient.passkey.addPasskey.mockResolvedValueOnce({
      data: null,
      error: { status: 403, code: 'REAUTH_REQUIRED' },
    });
    await renderApp('/settings/security', routes);
    await userEvent.type(await screen.findByLabelText('security.passkeys.nameLabel'), 'Phone');
    await userEvent.click(screen.getByRole('button', { name: 'security.passkeys.add' }));
    await waitFor(() =>
      expect(screen.getByTestId('location').textContent).toBe(
        'at:/login?reason=reauth&redirect=%2Fsettings%2Fsecurity'
      )
    );
  });

  it('says so where the browser has no passkeys', async () => {
    vi.stubGlobal('PublicKeyCredential', undefined);
    signedIn();
    await renderApp('/settings/security', routes);
    expect(await screen.findByText('security.passkeys.unsupported')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'security.passkeys.add' })).toBeNull();
  });
});
