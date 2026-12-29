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
});

const openPage = (path: string, role: string) => {
  signedIn({ role });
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
