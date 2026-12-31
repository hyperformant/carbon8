/**
 * The pages around sign-in share one frame (AuthCardLayout). In every state the page has one
 * h1 that says where the visitor is, and a form starts with the cursor in its first field.
 */

import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authClient, renderApp, resetAuthClient, stubFetch } from './_auth-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import ForgotPassword from '@/pages/ForgotPassword';
import Login from '@/pages/Login';
import MFAVerify from '@/pages/MFAVerify';
import ResetPassword from '@/pages/ResetPassword';

const routes = (
  <>
    <Route path="/login" element={<Login />} />
    <Route path="/signup" element={<Login />} />
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route path="/mfa-verify" element={<MFAVerify />} />
  </>
);

const type = async (placeholder: string, text: string) =>
  userEvent.type(await screen.findByPlaceholderText(placeholder), text);
const click = async (name: string) =>
  userEvent.click(await screen.findByRole('button', { name }));

/** The page's only h1. */
async function title() {
  return (await screen.findByRole('heading', { level: 1 })).textContent;
}

beforeEach(() => {
  resetAuthClient();
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sign-in pages: the title and the first field', () => {
  it.each([
    ['/login', 'auth.signIn', 'auth.emailPlaceholder'],
    ['/signup', 'auth.createAccount', 'auth.namePlaceholder'],
    ['/forgot-password', 'auth.reset.forgotTitle', 'auth.emailPlaceholder'],
    ['/reset-password?token=t', 'auth.reset.title', 'auth.reset.newPassword'],
  ])('%s', async (path, heading, firstField) => {
    await renderApp(path, routes);
    expect(await title()).toBe(heading);
    expect(screen.getByPlaceholderText(firstField)).toHaveFocus();
  });

  it('the magic link form', async () => {
    await renderApp('/login', routes);
    await click('auth.signInWithMagicLink');
    expect(await title()).toBe('auth.signIn');
    expect(screen.getByPlaceholderText('auth.emailPlaceholder')).toHaveFocus();
  });
});

describe('sign-in pages: the title after a step', () => {
  it('a sent magic link', async () => {
    await renderApp('/login', routes);
    await click('auth.signInWithMagicLink');
    await type('auth.emailPlaceholder', 'jane@example.com');
    await click('auth.sendMagicLink');
    await screen.findByText('auth.magicLinkExpiry');
    expect(await title()).toBe('auth.checkYourEmail');
  });

  it('a new account that has to confirm its address', async () => {
    await renderApp('/signup', routes);
    await type('auth.namePlaceholder', 'Jane');
    await type('auth.emailPlaceholder', 'jane@example.com');
    await type('auth.passwordPlaceholder', 'new-pass-phrase-1');
    await click('auth.signUp');
    await screen.findByText('auth.verificationHint');
    expect(await title()).toBe('auth.checkYourEmail');
  });

  it('a new password', async () => {
    await renderApp('/reset-password?token=t', routes);
    await type('auth.reset.newPassword', 'new-pass-phrase-1');
    await type('auth.reset.confirmPassword', 'new-pass-phrase-1');
    await click('auth.reset.update');
    await screen.findByText('auth.reset.successDetail');
    expect(await title()).toBe('auth.reset.successTitle');
  });

  it('the second factor', async () => {
    authClient.signIn.email.mockResolvedValueOnce({
      data: { twoFactorRedirect: true, twoFactorMethods: ['totp'] },
      error: null,
    });
    await renderApp('/login', routes);
    await type('auth.emailPlaceholder', 'jane@example.com');
    await type('auth.passwordPlaceholder', 'whatever');
    await click('auth.signInAction');
    expect(await screen.findByLabelText('auth.mfa.codeLabel')).toHaveFocus();
    expect(await title()).toBe('auth.mfa.title');
  });
});

describe('sign-in pages: a dead end leads on with a link', () => {
  it.each([
    [
      '/reset-password?error=INVALID_TOKEN',
      'auth.reset.invalidTitle',
      'auth.reset.requestNew',
      '/forgot-password',
    ],
    ['/mfa-verify', 'auth.mfa.expiredTitle', 'auth.signIn', '/login'],
  ])('%s', async (path, heading, label, href) => {
    await renderApp(path, routes);
    expect(await title()).toBe(heading);
    expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', href);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
