/**
 * The navigation of the signed-in pages: the same links in all four positions, wide and
 * on a phone, menus that work with the keyboard, and a bar that never moves on its own.
 * What the bars look like is checked on the built page, not here: jsdom has no layout.
 */

import { NAVIGATIONS, type Navigation } from '@shared/theme';
import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useIsMobile } from '@/hooks/use-mobile';
import { authClient } from './_auth-harness';
import {
  answer,
  buttons,
  goTo,
  links,
  names,
  openApp,
  requests,
  reset,
  resized,
  server,
  setPhone,
} from './_navigation-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
const setTheme = vi.fn();
vi.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'dark', setTheme }) }));

const ADMIN = [
  'Overview',
  'Users',
  'Organizations',
  'Contact',
  'Newsletter',
  'Notifications',
  'AI Visibility',
  'Security Events',
  'Jobs',
  'Logs',
  'Traefik',
  'Theme',
  'Settings',
];
const button = (name: string | RegExp) => screen.getByRole('button', { name });
/** One of the links to choose from now. */
const link = (name: string) => links().find((found) => found.textContent === name) as HTMLElement;
const item = (name: string) => screen.findByRole('menuitem', { name });
const location = () => screen.getByTestId('location').textContent;
/** The button that opens the rest of the links on a phone. */
const opener = (navigation: Navigation) => (navigation.startsWith('docked') ? 'Open menu' : 'More');
const FLOATING = ['floating-left', 'floating-top'] as const;

beforeEach(reset);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each(NAVIGATIONS)('%s', (navigation) => {
  it('has every link in a wide window, and marks the one of this page', async () => {
    await openApp('/admin/theme', { navigation });
    await screen.findByRole('link', { name: /Traefik/ });
    expect(names(links())).toEqual(ADMIN);

    for (const each of links()) {
      const here = each.textContent === 'Theme';
      expect(each.getAttribute('aria-current')).toBe(here ? 'page' : null);
      expect(each.classList.contains('panel-brand')).toBe(here);
      // The line of a brand color that is almost the page's (index.css).
      expect(each).toHaveClass('border');
    }
    expect(link('Traefik')).toHaveAttribute('target', '_blank');
    expect(link('Traefik')).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/dashboard');
  });

  it('has the same links on a phone, some of them in its menu', async () => {
    setPhone(true);
    await openApp('/admin/users', { navigation });
    await screen.findByRole('button', { name: opener(navigation) });
    const inBar = names(links());
    expect(inBar).toEqual(navigation.startsWith('docked') ? [] : ADMIN.slice(0, 3));

    await userEvent.click(button(opener(navigation)));
    expect(names(links()).sort()).toEqual([...ADMIN].sort());
    expect(link('Users')).toHaveAttribute('aria-current', 'page');
  });

  it('opens and closes that menu with the keyboard, and closes it on a link', async () => {
    setPhone(true);
    await openApp('/admin/users', { navigation });
    const open = await screen.findByRole('button', { name: opener(navigation) });
    open.focus();
    await userEvent.keyboard('{Enter}');
    const menu = await screen.findByRole('dialog');
    await waitFor(() => expect(menu).toContainElement(document.activeElement as HTMLElement));

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button(opener(navigation))).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    await screen.findByRole('dialog');
    await userEvent.click(link('Newsletter'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(location()).toBe('at:/admin/newsletter');
  });

  it('closes that menu when the browser goes to another page or the window becomes wide', async () => {
    setPhone(true);
    await openApp('/admin/users', { navigation });
    const open = async () => {
      await userEvent.click(await screen.findByRole('button', { name: opener(navigation) }));
      await screen.findByRole('dialog');
    };
    await open();
    act(() => void goTo('/admin/jobs'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    await open();
    act(() => setPhone(false));
    act(() => setPhone(true));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it.each([false, true])(
    'starts below the bars at the top of the page (phone: %s)',
    async (phone) => {
      setPhone(phone);
      await openApp('/dashboard', { navigation });
      await screen.findByText('The page');
      const bar = document.querySelector('header, [data-slot=sidebar-container]') as Element;
      // On a phone, Floating left is at the bottom.
      const atBottom = navigation === 'floating-left' && phone;
      expect(bar.className.includes('--top-strip-h')).toBe(!atBottom);
    }
  );
});

describe('the links that do not fit', () => {
  /** What the bar has for its links and More, which are 100px long each. */
  let room: number;
  /** A bar at the left counts by its height. */
  let upright: boolean;
  beforeEach(() => {
    upright = false;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element
    ) {
      const length = this.tagName === 'UL' ? room : 100;
      return (upright ? { width: 40, height: length } : { width: length, height: 40 }) as DOMRect;
    });
  });

  it('are under More, and nowhere else', async () => {
    room = 500;
    await openApp('/admin/theme', { navigation: 'docked-top' });
    await waitFor(() => expect(names(links())).toEqual(ADMIN.slice(0, 4)));
    // The page is one of the links in it.
    expect(button('More')).toHaveClass('panel-brand', 'border');

    button('More').focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(names(links())).toEqual(ADMIN));
    await userEvent.click(link('Theme'));
    await waitFor(() => expect(names(links())).toEqual(ADMIN.slice(0, 4)));
  });

  it.each([
    ['docked-top', false],
    ['floating-left', true],
  ] as const)('are counted again when the size of the bar changes (%s)', async (navigation, left) => {
    upright = left;
    room = 300;
    await openApp('/admin/users', { navigation });
    await waitFor(() => expect(names(links())).toEqual(ADMIN.slice(0, 2)));
    room = 500;
    act(resized);
    expect(names(links())).toEqual(ADMIN.slice(0, 4));
  });

  it('are counted again when a phone is turned: another bar is on the page then', async () => {
    room = 300;
    setPhone(true);
    await openApp('/admin/users', { navigation: 'floating-top' });
    await waitFor(() => expect(names(links())).toEqual(ADMIN.slice(0, 2)));

    room = 800;
    act(() => setPhone(false));
    await waitFor(() => expect(names(links())).toEqual(ADMIN.slice(0, 7)));

    room = 300;
    act(() => setPhone(true));
    await waitFor(() => expect(names(links())).toEqual(ADMIN.slice(0, 2)));
  });
});

describe.each(FLOATING)('an open menu of the bar on a phone (%s)', (navigation) => {
  it.each([
    ['/admin/users', 'More'],
    ['/admin/users', 'Account: Jane Doe'],
    ['/dashboard', 'Organization: Pantrykeep'],
  ])('%s, %s: a cross lies on the profile icon and closes it', async (path, name) => {
    setPhone(true);
    await openApp(path, { navigation });
    await screen.findByRole('button', { name });
    expect(buttons().at(-1)).toBe('Account: Jane Doe');

    await userEvent.click(button(name));
    const cross = await screen.findByRole('button', { name: 'Close menu' });
    expect(cross).not.toHaveAttribute('aria-expanded', 'false');
    // In the bar itself, after the links: where the profile icon was.
    const bar = cross.parentElement as HTMLElement;
    expect(within(bar).getByRole('navigation')).toBeInTheDocument();
    expect(within(bar).getAllByRole('button').at(-1)).toBe(cross);
    expect(screen.queryByRole('button', { name: /^Account/ })).toBeNull();

    await userEvent.click(cross);
    expect(await screen.findByRole('button', { name: 'Account: Jane Doe' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close menu' })).toBeNull();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('More keeps its place in the open bar, says so, and closes the list too', async () => {
    setPhone(true);
    await openApp('/admin/users', { navigation });
    await userEvent.click(await screen.findByRole('button', { name: 'More' }));
    await screen.findByRole('dialog');
    expect(buttons()).toEqual(['More', 'Close menu']);
    expect(button('More')).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(button('More'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(button('More')).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('where the bar is', () => {
  /** Moves the clock, and lets the requests and renders that follow finish. */
  const wait = (ms = 10) => act(() => vi.advanceTimersByTimeAsync(ms));

  it('is the saved position from the first moment on, and unknown until then', async () => {
    vi.useFakeTimers();
    let give = (_: Response) => {};
    answer.set('/api/v1/admin/theme', () => new Promise<Response>((resolve) => (give = resolve)));
    await openApp('/dashboard');
    await wait(2900);
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('main')).toBeNull();
    // The page has its own gray already.
    expect(document.querySelector('[data-app]')).not.toBeNull();

    give(Response.json({ theme: { navigation: 'floating-top' } }));
    await wait();
    expect(document.querySelector('header .panel-contrast')).not.toBeNull();
  });

  it('is docked left after 3 seconds without an answer, and a late answer does not move it', async () => {
    vi.useFakeTimers();
    let give = (_: Response) => {};
    answer.set('/api/v1/admin/theme', () => new Promise<Response>((resolve) => (give = resolve)));
    await openApp('/dashboard');
    await wait(3100);
    const sidebar = document.querySelector('[data-slot=sidebar-container]');
    expect(sidebar).toBeInTheDocument();

    give(Response.json({ theme: { navigation: 'floating-top', primary: '#f97316' } }));
    await wait(1000);
    // The colors arrive, the bar stays.
    expect(document.getElementById('app-theme-overrides')).toHaveTextContent('#f97316');
    expect(document.querySelector('[data-slot=sidebar-container]')).toBe(sidebar);
  });

  it.each([
    ['the theme cannot be read', () => Response.json({ error: 'Failed' }, { status: 500 })],
    [
      'a position is saved that no longer exists',
      () => Response.json({ theme: { navigation: 'top' } }),
    ],
  ])('is docked left when %s', async (_name, theme) => {
    answer.set('/api/v1/admin/theme', theme);
    await openApp('/dashboard');
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    expect(document.querySelector('[data-slot=sidebar-container]')).toBeInTheDocument();
  });

  it('is the one of a phone from the first render on, and follows the window', () => {
    setPhone(true);
    const seen: boolean[] = [];
    renderHook(() => seen.push(useIsMobile()));
    expect(new Set(seen)).toEqual(new Set([true]));
    act(() => setPhone(false));
    expect(seen.at(-1)).toBe(false);
  });
});

describe('who sees and asks for what', () => {
  it('shows someone who is not a super admin no admin link, and asks for no services', async () => {
    await openApp('/dashboard', { role: 'user' });
    await screen.findByRole('button', { name: 'Organization: Pantrykeep' });
    expect(names(links())).toEqual(['Dashboard', 'Forms', 'Charts']);
    await userEvent.click(button(/Jane Doe/));
    await item('Sign out');
    expect(screen.queryByRole('menuitem', { name: 'Super Admin' })).toBeNull();
    expect(requests).toContain('GET /api/v1/me');
    expect(requests).not.toContain('GET /api/_internal/services/status');
  });

  it('asks a super admin for them in the admin area only', async () => {
    server.addons = ['observability'];
    await openApp('/dashboard');
    await userEvent.click(await screen.findByRole('button', { name: /Jane Doe/ }));
    expect(requests).not.toContain('GET /api/_internal/services/status');

    await userEvent.click(await item('Super Admin'));
    await screen.findByRole('link', { name: 'Grafana' });
    expect(names(links())).toEqual(
      ADMIN.flatMap((name) => (name === 'Traefik' ? [name, 'Grafana'] : name))
    );
    expect(requests).toContain('GET /api/_internal/services/status');
  });

  it('shows no links to an organization that is not theirs, and still the way back', async () => {
    await openApp('/organizations/org-9/details', { role: 'user' });
    await waitFor(() => expect(requests).toContain('GET /api/v1/me'));
    await waitFor(() => expect(links()).toEqual([]));
    expect(screen.getByRole('link', { name: 'Back' })).toHaveAttribute('href', '/dashboard');
  });
});

describe('the keyboard', () => {
  it('reaches "Skip to content" first, before the bars at the top', async () => {
    server.notifications = [{ id: 'n1', type: 'info', title: 'Hello', dismissible: true }];
    await openApp('/dashboard', { impersonated: true });
    await screen.findByRole('button', { name: 'Dismiss: Hello' });
    await userEvent.tab();
    const skip = screen.getByRole('link', { name: 'Skip to content' });
    expect(skip).toHaveFocus();
    expect(document.querySelector(skip.getAttribute('href') as string)).toBe(
      screen.getByRole('main')
    );
    expect(screen.getByRole('main')).toHaveAttribute('tabindex', '-1');
  });

  it('collapses the sidebar with Ctrl+B: icons, still with their names', async () => {
    await openApp('/dashboard');
    await userEvent.click(await screen.findByRole('button', { name: 'Show icons only' }));
    const sidebar = document.querySelector('[data-slot=sidebar]');
    expect(sidebar).toHaveAttribute('data-state', 'collapsed');
    expect(names(links())).toEqual(['Dashboard', 'Forms', 'Charts']);
    act(() => screen.getByRole('link', { name: 'Forms' }).focus());
    expect(
      await screen.findByText('Forms', { selector: '[data-slot=tooltip-content]' })
    ).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(sidebar).toHaveAttribute('data-state', 'expanded');
    expect(button('Show icons only')).toBeInTheDocument();
  });
});

describe('Floating left', () => {
  afterEach(() => {
    // biome-ignore lint/suspicious/noDocumentCookie: jsdom has no Cookie Store API
    document.cookie = 'sidebar_state=; path=/; max-age=0';
  });
  /** Whether the names are on the page to read, and not only for a screen reader. */
  const named = () => links().every((each) => !each.querySelector('.sr-only'));

  it('has icons first, shows the names with its button or Ctrl+B, and remembers that', async () => {
    // biome-ignore lint/suspicious/noDocumentCookie: jsdom has no Cookie Store API
    document.cookie = 'sidebar_state=; path=/; max-age=0';
    const { unmount } = await openApp('/dashboard', { navigation: 'floating-left' });
    const show = await screen.findByRole('button', { name: 'Show names' });
    expect(named()).toBe(false);

    await userEvent.click(show);
    expect(named()).toBe(true);
    expect(names(links())).toEqual(['Dashboard', 'Forms', 'Charts']);
    expect(screen.getByText('Pantrykeep')).toBeInTheDocument();
    // The same button, so the keyboard stays on it.
    expect(button('Show icons only')).toHaveFocus();
    // The button itself stays an icon.
    expect(within(button('Show icons only')).getByText('Show icons only')).toHaveClass('sr-only');

    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(named()).toBe(false);
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    unmount();
    await openApp('/dashboard', { navigation: 'floating-left' });
    // The logo does the same, and does not leave the page.
    const wide = await screen.findByRole('button', { name: /: Show icons only$/ });
    const place = wide.className;
    await userEvent.click(wide);
    expect(named()).toBe(false);
    // Placed the same way in both, so it does not move while the bar changes its width.
    expect(button(/: Show names$/).className).toBe(place);
    await userEvent.click(button(/: Show names$/));
    expect(named()).toBe(true);
    expect(button(/: Show icons only$/)).toHaveFocus();
    expect(location()).toBe('at:/dashboard');
    expect(await screen.findByRole('button', { name: 'Show icons only' })).toBeInTheDocument();
  });

  it.each(['floating-top', 'floating-left'] as const)(
    'is the only one with that button (%s, phone)',
    async (navigation) => {
      setPhone(navigation === 'floating-left');
      await openApp('/dashboard', { navigation });
      await screen.findByRole('button', { name: 'Account: Jane Doe' });
      expect(screen.queryByRole('button', { name: /^Show (names|icons only)$/ })).toBeNull();
    }
  );
});

describe('the menus with names', () => {
  it('the organization that is selected has a check mark that is read out', async () => {
    await openApp('/dashboard');
    const switcher = await screen.findByRole('button', { name: 'Organization: Pantrykeep' });
    await userEvent.click(switcher);
    const checked = async () =>
      (await screen.findAllByRole('menuitemradio')).map((each) => [
        each.textContent,
        each.getAttribute('aria-checked'),
      ]);
    expect(await checked()).toEqual([
      ['Pantrykeep', 'true'],
      ['Night Owl Pizza', 'false'],
    ]);

    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Night Owl Pizza' }));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await userEvent.click(
      await screen.findByRole('button', { name: 'Organization: Night Owl Pizza' })
    );
    expect(await checked()).toEqual([
      ['Pantrykeep', 'false'],
      ['Night Owl Pizza', 'true'],
    ]);
  });

  it('each organization has a link to its settings', async () => {
    await openApp('/dashboard');
    await userEvent.click(await screen.findByRole('button', { name: 'Organization: Pantrykeep' }));
    await userEvent.click(await item('Settings of Night Owl Pizza'));
    expect(location()).toBe('at:/organizations/org-2/details');
    expect(names(links())).toEqual(['Org Details', 'Members']);
  });

  it('creates an organization, and says why when it cannot', async () => {
    await openApp('/dashboard');
    await userEvent.click(await screen.findByRole('button', { name: 'Organization: Pantrykeep' }));
    await userEvent.click(await item('Create Organization'));
    answer.set('/api/v1/organizations', () =>
      Response.json({ error: 'That name is taken' }, { status: 409 })
    );
    const name = await screen.findByRole('textbox', { name: 'Organization Name' });
    await userEvent.type(name, 'Pickle and Rye{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('That name is taken');

    const made = { id: 'org-3', name: 'Pickle and Rye' };
    answer.set('/api/v1/organizations', () => Response.json({ organization: made }));
    server.organizations.push(made);
    await userEvent.click(button('Create'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(
      await screen.findByRole('button', { name: 'Organization: Pickle and Rye' })
    ).toBeInTheDocument();
  });

  it('creates one organization for two presses of Enter, and the field stays in use', async () => {
    await openApp('/dashboard');
    await userEvent.click(await screen.findByRole('button', { name: 'Organization: Pantrykeep' }));
    await userEvent.click(await item('Create Organization'));
    answer.set('/api/v1/organizations', () => new Promise<Response>(() => {}));
    const name = await screen.findByRole('textbox', { name: 'Organization Name' });
    await userEvent.type(name, 'Pickle{Enter}{Enter}');
    expect(requests.filter((each) => each === 'POST /api/v1/organizations')).toHaveLength(1);
    // A field that is turned off loses the keyboard, and typing goes nowhere after a failure.
    expect(name).toBeEnabled();
    expect(name).toHaveAttribute('readonly');
  });

  it('changes the theme from the account menu, which stays open, and leads to the settings', async () => {
    await openApp('/dashboard');
    await userEvent.click(await screen.findByRole('button', { name: /Jane Doe/ }));
    await userEvent.click(await item('Toggle theme'));
    expect(setTheme).toHaveBeenCalledWith('light');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Settings' }));
    expect(location()).toBe('at:/settings/profile');
  });

  it('signs out from the account menu and leaves the app', async () => {
    await openApp('/dashboard');
    await userEvent.click(await screen.findByRole('button', { name: /Jane Doe/ }));
    await userEvent.click(await item('Sign out'));
    expect(authClient.signOut).toHaveBeenCalledOnce();
    await waitFor(() => expect(location()).toBe('at:/'));
  });
});
