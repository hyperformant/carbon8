/**
 * Login follows the server's account-protection settings: SIGNUP_ENABLED=false
 * hides every way to sign up, and a Turnstile site key holds the submit until
 * the widget has a token, which then travels as `x-captcha-response`.
 */

import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient, renderApp, resetAuthClient, stubFetch } from './_auth-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import Login from '@/pages/Login';

const routes = (
  <>
    <Route path="/login" element={<Login />} />
    <Route path="/signup" element={<Login />} />
  </>
);

beforeEach(() => {
  resetAuthClient();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete window.turnstile;
});

describe('Login and the account-protection settings', () => {
  it('offers sign-up while it is open', async () => {
    stubFetch();
    await renderApp('/login', routes);
    expect(await screen.findByRole('button', { name: 'nav.signUp' })).toBeInTheDocument();
  });

  it('with sign-up closed, /signup shows sign-in and nothing offers sign-up', async () => {
    stubFetch({}, { signUpEnabled: false });
    await renderApp('/signup', routes);
    expect(await screen.findByRole('button', { name: 'auth.signInAction' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'nav.signUp' })).not.toBeInTheDocument()
    );
    expect(screen.queryByPlaceholderText('auth.namePlaceholder')).not.toBeInTheDocument();
  });

  // Cloudflare's normal box is 300px wide, and a small phone has less room than that.
  it.each([
    [240, 'compact'],
    [299, 'compact'],
    [300, 'normal'],
  ])('in a column of %ipx the captcha is %s', async (width, size) => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
    const render = vi.fn<NonNullable<typeof window.turnstile>['render']>(() => 'widget-1');
    window.turnstile = { render, reset: vi.fn(), remove: vi.fn() };
    stubFetch({}, { turnstileSiteKey: '1x00000000000000000000AA' });
    await renderApp('/login', routes);
    await waitFor(() => expect(render).toHaveBeenCalledTimes(1));
    expect(render.mock.calls[0][1].size).toBe(size);
  });

  it('holds the submit for a Turnstile token, then sends it as x-captcha-response', async () => {
    let solve: (token: string) => void = () => {};
    let theme = '';
    window.turnstile = {
      render: (_el, opts) => {
        solve = opts.callback;
        theme = opts.theme;
        return 'widget-1';
      },
      reset: vi.fn(),
      remove: vi.fn(),
    };
    stubFetch({}, { turnstileSiteKey: '1x00000000000000000000AA' });
    authClient.signIn.email.mockResolvedValueOnce({
      data: null,
      error: { status: 401, code: 'INVALID_EMAIL_OR_PASSWORD', message: 'no' },
    });
    await renderApp('/login', routes);

    await userEvent.type(await screen.findByPlaceholderText('auth.emailPlaceholder'), 'jane@example.com');
    await userEvent.type(screen.getByPlaceholderText('auth.passwordPlaceholder'), 'whatever');
    const submit = screen.getByRole('button', { name: 'auth.signInAction' });
    await waitFor(() => expect(submit).toBeDisabled());
    // It stands on the brand panel, which is the same in the light and the dark theme.
    expect(theme).toBe('light');

    solve('token-abc');
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    await waitFor(() =>
      expect(authClient.signIn.email).toHaveBeenCalledWith(
        expect.objectContaining({
          fetchOptions: { headers: { 'x-captcha-response': 'token-abc' } },
        })
      )
    );
  });
});
