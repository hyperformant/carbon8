/**
 * The signed-in app for the navigation tests: the real AppLayout, TopStrip and Theme
 * page over a stubbed /api. jsdom has no layout, so a test says whether the window is
 * a phone's, and everything is 0px wide unless it says more.
 *
 * Each test file mocks `@/lib/auth-client`, as _auth-harness.tsx says.
 */

import type { Navigation, Theme } from '@shared/theme';
import { screen } from '@testing-library/react';
import { type NavigateFunction, Route, useNavigate } from 'react-router';
import { vi } from 'vitest';
import { renderApp, resetAuthClient, signedIn } from './_auth-harness';

import '@/lib/i18n';
import { AppTheme } from '@/components/AppTheme';
import { AppLayout } from '@/components/layouts/AppLayout';
import { TopStrip } from '@/components/TopStrip';
import { type Notification, NotificationProvider } from '@/hooks/useNotifications';
import { OrganizationsProvider } from '@/hooks/useOrganizations';
import AdminTheme from '@/pages/admin/Theme';

/** What the server holds. A test changes it before it opens the app. */
export let server: {
  theme: Theme;
  organizations: { id: string; name: string }[];
  notifications: Partial<Notification>[];
  addons: string[];
};
/** Every request, as "GET /api/v1/me". */
export let requests: string[];
/** The body of every save of the theme. */
export let saves: Theme[];

/** Replaces the answer of one path. */
export const answer = new Map<string, () => Response | Promise<Response>>();

async function api(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const path = String(input);
  requests.push(`${init.method ?? 'GET'} ${path}`);
  const own = answer.get(path);
  if (own) return own();
  if (path === '/api/v1/admin/theme') {
    if (init.method === 'PATCH') saves.push(JSON.parse(String(init.body)));
    return Response.json({ theme: server.theme });
  }
  if (path === '/api/v1/me') {
    return Response.json({
      memberships: server.organizations.map((organization) => ({
        id: `member-${organization.id}`,
        role: 'OWNER',
        organization,
      })),
    });
  }
  if (path === '/api/v1/notifications') {
    return Response.json({ notifications: server.notifications });
  }
  const dismissed = /^\/api\/v1\/notifications\/(.+)\/dismiss$/.exec(path)?.[1];
  if (dismissed) {
    server.notifications = server.notifications.filter(({ id }) => id !== dismissed);
  }
  if (path === '/api/_internal/services/status') {
    return Response.json({ services: [], enabledAddons: server.addons });
  }
  return Response.json({});
}

const media = new Set<() => void>();
const sizes = new Set<() => void>();
let phone = false;

/** Whether the window is as narrow as a phone's. */
export function setPhone(narrow: boolean) {
  phone = narrow;
  for (const hear of media) hear();
}

/** Tells the app to measure its parts again. */
export function resized() {
  for (const changed of sizes) changed();
}

/** Before each test: a wide window, a server with two organizations, and no requests yet. */
export function reset() {
  resetAuthClient();
  localStorage.clear();
  answer.clear();
  server = {
    theme: {},
    organizations: [
      { id: 'org-1', name: 'Pantrykeep' },
      { id: 'org-2', name: 'Night Owl Pizza' },
    ],
    notifications: [],
    addons: [],
  };
  requests = [];
  saves = [];
  phone = false;
  media.clear();
  sizes.clear();
  vi.stubGlobal('fetch', vi.fn(api));
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      // The border of Tailwind's `md:`. With another one a window has no navigation at all.
      return query === '(width < 48rem)' && phone;
    },
    addEventListener: (_: string, hear: () => void) => media.add(hear),
    removeEventListener: (_: string, hear: () => void) => media.delete(hear),
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private targets = new Set<Element>();
      private changed: () => void;
      constructor(changed: (entries: { target: Element }[]) => void) {
        this.changed = () => changed([...this.targets].map((target) => ({ target })));
      }
      observe(target: Element) {
        this.targets.add(target);
        sizes.add(this.changed);
        this.changed();
      }
      unobserve(target: Element) {
        this.targets.delete(target);
      }
      disconnect() {
        sizes.delete(this.changed);
      }
    }
  );
}

/** Goes to another page as the browser's own buttons do, without a click in the app. */
export let goTo: NavigateFunction;
function Browser() {
  goTo = useNavigate();
  return null;
}

/** Opens a page of the signed-in app. */
export async function openApp(
  path: string,
  {
    navigation,
    role = 'super_admin',
    impersonated = false,
  }: { navigation?: Navigation; role?: string; impersonated?: boolean } = {}
) {
  if (navigation) server.theme = { ...server.theme, navigation };
  signedIn({ role }, { impersonatedBy: impersonated ? 'admin-1' : null });
  return renderApp(
    path,
    <Route element={<AppLayout />}>
      <Route path="/admin/theme" element={<AdminTheme />} />
      <Route path="*" element={<h1>The page</h1>} />
    </Route>,
    (app) => (
      <OrganizationsProvider>
        <NotificationProvider>
          <Browser />
          <AppTheme />
          <TopStrip />
          {app}
        </NotificationProvider>
      </OrganizationsProvider>
    )
  );
}

/** A link that does not fit stays in its bar to be measured, behind a class jsdom does not know. */
const isShown = (element: Element) => !element.closest('.invisible');

/** The links of the navigation to choose from now, without the logo and Back. */
export function links(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('nav li a, [role=dialog] li a')].filter(
    (link, at, all) =>
      isShown(link) && !link.closest('[aria-hidden=true]') && all.indexOf(link) === at
  );
}

export const names = (elements: Element[]) => elements.map((element) => element.textContent);

/** The names of the buttons a person can use now, in the order of the page. */
export const buttons = () =>
  screen
    .getAllByRole('button')
    .filter(isShown)
    .map((button) => button.getAttribute('aria-label') ?? button.textContent);
