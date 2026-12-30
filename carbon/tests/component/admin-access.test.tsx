/**
 * The admin area of the real App: who gets in, and the notice above its pages.
 */

import { screen, waitFor } from '@testing-library/react';
import { Route } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '@/App';
import { NotificationProvider } from '@/hooks/useNotifications';
import { OrganizationsProvider } from '@/hooks/useOrganizations';
import { renderApp, signedIn } from './_auth-harness';
import { answer, requests, reset } from './_navigation-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);

beforeEach(reset);
afterEach(() => {
  vi.unstubAllGlobals();
  document.head.removeAttribute('data-app');
});

const openPage = (path: string, role: string, twoFactorVerified = true) => {
  signedIn({ role }, { twoFactorVerified });
  return renderApp(path, <Route path="*" element={<App />} />, (app) => (
    <OrganizationsProvider>
      <NotificationProvider>{app}</NotificationProvider>
    </OrganizationsProvider>
  ));
};

it('sends someone who is not a super admin to the dashboard, before a page asks for anything', async () => {
  await openPage('/admin/users', 'user');
  await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('at:/dashboard'));
  // The theme is what everybody may read: it says where the navigation is.
  expect(requests.filter((each) => each.includes('/admin/') && !each.endsWith('/theme'))).toEqual(
    []
  );
});

it('shows a super admin without a second factor where to set one up, and asks for no admin data', async () => {
  await openPage('/admin/jobs?page=2', 'super_admin', false);
  expect(await screen.findByRole('heading', { name: /needs two-factor/ })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Set up two-factor' })).toHaveAttribute(
    'href',
    '/settings/security?redirect=%2Fadmin%2Fjobs%3Fpage%3D2'
  );
  expect(screen.getByTestId('location')).toHaveTextContent('at:/admin/jobs');
  expect(
    requests.filter(
      (each) =>
        each.includes('/admin/') && !each.endsWith('/theme') && !each.includes('forwardauth-cookie')
    )
  ).toEqual([]);
});

// It is gray in the light theme from the first paint on, and a page to read is white.
it.each([
  ['stays on the page the browser opened', '/admin/jobs', 'super_admin', true],
  ['goes when another page is opened', '/admin/users', 'user', false],
])('the mark public/theme-init.js sets %s', async (_name, path, role, marked) => {
  document.head.setAttribute('data-app', '');
  await openPage(path, role);
  await waitFor(() =>
    expect(screen.getByTestId('location')).toHaveTextContent(marked ? path : 'at:/dashboard')
  );
  expect(document.head.hasAttribute('data-app')).toBe(marked);
});

it('tells a super admin on every admin page that a server waits for a restart', async () => {
  const web = { name: 'web-1', reporting: true, rebootRequired: true, since: null, packages: [] };
  answer.set('/api/v1/admin/host-maintenance', () =>
    Response.json({
      runtime: 'compose',
      envName: 'production',
      rebootRequired: true,
      since: null,
      servers: [web],
    })
  );
  await openPage('/admin/jobs', 'super_admin');
  expect(await screen.findByText(/A restart is needed/)).toBeInTheDocument();
});
