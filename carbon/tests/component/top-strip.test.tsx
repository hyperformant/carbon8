/**
 * The bars at the top of every page: "You are viewing as ..." and the notifications.
 * They stand above each other, and `--top-strip-h` is the height of both, which is
 * where the navigation starts.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route } from 'react-router';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationBar } from '@/components/NotificationDrawer';
import {
  type Notification,
  NotificationProvider,
  type NotificationType,
} from '@/hooks/useNotifications';
import { renderApp, signedIn, signedOut } from './_auth-harness';
import { answer, openApp, requests, reset, resized, server } from './_navigation-harness';

vi.mock('@/lib/auth-client', async () => (await import('./_auth-harness')).authClientModule);
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const notification = (id: string, type: NotificationType = 'info', title = `Title ${id}`) => ({
  id,
  type,
  title,
  message: `Message ${id}`,
  dismissible: true,
});
const button = (name: string) => screen.getByRole('button', { name });
const top = () => {
  act(resized);
  return document.documentElement.style.getPropertyValue('--top-strip-h');
};

beforeEach(() => {
  reset();
  // Every bar is 40px high.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { width: 0, height: this.childElementCount * 40 } as DOMRect;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the bars at the top', () => {
  it('push the navigation down by the height of the ones that are there', async () => {
    server.notifications = [notification('1')];
    const { unmount } = await openApp('/dashboard', { impersonated: true, role: 'user' });
    const stop = await screen.findByRole('button', { name: 'Stop' });
    const dismiss = await screen.findByRole('button', { name: 'Dismiss: Title 1' });
    expect(stop.compareDocumentPosition(dismiss)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(top()).toBe('80px');

    await userEvent.click(dismiss);
    await waitFor(() => expect(screen.queryByText('Title 1')).toBeNull());
    expect(top()).toBe('40px');
    unmount();
    expect(document.documentElement.style.getPropertyValue('--top-strip-h')).toBe('');
  });

  it('do not make the page jump when the keyboard reaches a button in one', async () => {
    // The page keeps that much free at its top, which is where the bars are. A browser takes a
    // button there for hidden and scrolls up to it, unless the button counts as lower down.
    const css = readFileSync(join(__dirname, '../../src/client/index.css'), 'utf8');
    const kept = /\nhtml \{[^}]*scroll-padding-top: calc\(([^;]+)\);/.exec(css)?.[1];
    const margin = /\n\[data-top-strip\] :is\(a, button\) \{\s*scroll-margin-block: calc\(([^;]+)\) calc\(([^;]+)\);/;
    const [, above, below] = margin.exec(css) ?? [];
    expect(below).toBe(kept);
    expect(above).toBe(`-${kept?.replace('+', '-')}`);

    server.notifications = [notification('1')];
    await openApp('/dashboard');
    const dismiss = await screen.findByRole('button', { name: 'Dismiss: Title 1' });
    expect(dismiss.closest('[data-top-strip]')).not.toBeNull();
  });

  it('take no room when there is nothing to say', async () => {
    await openApp('/dashboard');
    await screen.findByRole('navigation');
    expect(top()).toBe('0px');
  });
});

describe('the notifications', () => {
  /** The bar on its own. */
  const bar = () =>
    renderApp('/dashboard', <Route path="*" element={<NotificationBar />} />, (app) => (
      <NotificationProvider>{app}</NotificationProvider>
    ));
  const openBar = (...notifications: Partial<Notification>[]) => {
    server.notifications = notifications;
    signedIn();
    return bar();
  };

  it.each<[NotificationType, string]>([
    ['error', 'text-destructive'],
    ['warning', 'text-warning'],
    ['success', 'text-success'],
    ['info', 'text-info'],
  ])('%s: the icon is %s, the bar has the color of a menu', async (type, color) => {
    await openBar(notification('1', type));
    const row = (await screen.findByText('Title 1')).closest('div');
    expect(row).toHaveClass('bg-popover', 'text-popover-foreground');
    expect(row?.querySelector('svg')).toHaveClass(color);
  });

  it('a visitor closes one too, and this browser remembers it', async () => {
    server.notifications = [notification('1'), notification('2')];
    signedOut();
    const { unmount } = await bar();
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss: Title 1' }));
    await waitFor(() => expect(screen.queryByText('Title 1')).toBeNull());
    // The server would refuse: it has no account to save this in.
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([]);

    unmount();
    await bar();
    expect(await screen.findByText('Title 2')).toBeInTheDocument();
    expect(screen.queryByText('Title 1')).toBeNull();
  });

  it('shows them to a visitor whose browser blocks storage', async () => {
    server.notifications = [notification('1')];
    signedOut();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    await bar();
    expect(await screen.findByText('Title 1')).toBeInTheDocument();
  });

  it('one that the server does not close stays, and a message says so', async () => {
    answer.set('/api/v1/notifications/1/dismiss', () => Response.json({}, { status: 500 }));
    await openBar(notification('1'));
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss: Title 1' }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'The notification could not be closed. Please try again.'
      )
    );
    expect(screen.getByText('Title 1')).toBeInTheDocument();
  });

  it('shows the latest one, and the others under "+2 more"', async () => {
    await openBar(notification('1'), notification('2'), notification('3'));
    const more = await screen.findByRole('button', { name: '+2 more' });
    const others = screen.getByText('Title 2').closest('[inert]') as HTMLElement;
    // Out of reach of the keyboard and of a screen reader while it is closed.
    expect(within(others).getAllByRole('button', { hidden: true })).toHaveLength(2);
    expect(more).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(more);
    expect(others).not.toHaveAttribute('inert');
    expect(button('Hide')).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(button('Dismiss: Title 3'));
    await waitFor(() => expect(screen.queryByText('Title 3')).toBeNull());
    await userEvent.click(button('Hide'));
    expect(others).toHaveAttribute('inert');
    expect(button('+1 more')).toBeInTheDocument();
  });

  it('shows the message of the latest one on a phone too while the list is open', async () => {
    await openBar({ ...notification('1'), message: 'From two to three' }, notification('2'));
    const message = await screen.findByText(/From two to three/);
    expect(message).toHaveClass('max-sm:sr-only');
    await userEvent.click(button('+1 more'));
    expect(message).not.toHaveClass('max-sm:sr-only');
  });

  it('opens the link of a notification in a new tab, without telling it where it came from', async () => {
    const open = vi.fn();
    vi.stubGlobal('open', open);
    await openBar({
      ...notification('1'),
      dismissible: false,
      action: { label: 'Read', url: 'https://example.com' },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Read' }));
    expect(open).toHaveBeenCalledWith('https://example.com', '_blank', 'noopener,noreferrer');
    expect(screen.queryByRole('button', { name: /^Dismiss/ })).toBeNull();
  });
});
