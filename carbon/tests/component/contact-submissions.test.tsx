import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { toast } from 'sonner';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import '@/lib/i18n';
import AdminContactSubmissions from '@/pages/admin/ContactSubmissions';

// The contact messages of the admin area. A message opens the same way with the mouse and
// from the keyboard, and opening it is what marks it read. What the server refuses says so
// and shows nowhere as done, and the reply link carries only what the visitor may set.
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const SUBMISSION = {
  id: 's1',
  name: 'Jane',
  email: 'jane@example.com',
  subject: 'A question',
  message: 'Do you ship to Norway?',
  status: 'unread',
  created_at: '2026-12-20T10:00:00Z',
};

let submission: typeof SUBMISSION;
let refused: boolean;
/** What was sent to change a message. */
let changes: [method: string, path: string, status?: string][];

beforeEach(() => {
  submission = { ...SUBMISSION };
  refused = false;
  changes = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const { method = 'GET', body } = init;
    if (method === 'GET') return Response.json({ submissions: [submission], total: 1 });
    const { status } = body ? JSON.parse(String(body)) : {};
    changes.push([method, path, status]);
    if (refused) return Response.json({ error: 'Database is down' }, { status: 500 });
    submission = { ...submission, status };
    return Response.json({});
  });
});

afterEach(() => vi.unstubAllGlobals());

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AdminContactSubmissions />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

it.each(['click', 'Enter', ' '])('opens a message with %j and marks it read', async (how) => {
  renderPage();
  const user = userEvent.setup();
  const subject = await screen.findByRole('button', { name: 'A question' });
  if (how === 'click') {
    await user.click(subject);
  } else {
    subject.focus();
    await user.keyboard(how === 'Enter' ? '{Enter}' : how);
  }

  expect(await screen.findByText('Do you ship to Norway?')).toBeInTheDocument();
  expect(changes).toEqual([['PATCH', '/api/v1/admin/contact/s1', 'read']]);
});

it('archives a message without deleting it', async () => {
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: 'Archive A question' }));
  expect(changes).toEqual([['PATCH', '/api/v1/admin/contact/s1', 'archived']]);
});

it('shows a message as replied once the server has it, and not when it refused', async () => {
  submission.status = 'read';
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: 'A question' }));

  refused = true;
  await userEvent.click(screen.getByRole('button', { name: 'Mark as Replied' }));
  await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('Database is down'));
  expect(screen.getByRole('button', { name: 'Mark as Replied' })).toBeInTheDocument();

  refused = false;
  await userEvent.click(screen.getByRole('button', { name: 'Mark as Replied' }));
  await vi.waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Mark as Replied' })).toBeNull()
  );
});

it('lets a visitor add no recipient, text or header to the reply', async () => {
  submission.email = 'jane?cc=eve@example.com';
  submission.subject = 'Hi&bcc=eve@example.com&body=Pay here\r\nBcc: eve@example.com';
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: /^Hi/ }));

  const reply = await screen.findByText('Reply via Email');
  const link = new URL(reply.closest('a')?.getAttribute('href') ?? '');
  expect(decodeURIComponent(link.pathname)).toBe(submission.email);
  expect([...link.searchParams]).toEqual([
    ['subject', 'Re: Hi&bcc=eve@example.com&body=Pay here Bcc: eve@example.com'],
  ]);
});
