/**
 * The setup card on the Overview: the next step with what it takes, and the other
 * steps one click away. Closed, it always shows the next step.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { toast } from 'sonner';
import { beforeEach, expect, it, vi } from 'vitest';

import '@/lib/i18n';
import { buildSetupProgress, type SetupFlags } from '@/lib/setup-progress';

const NOTHING_DONE: SetupFlags = {
  email: false,
  oauth: false,
  analytics: false,
  payments: false,
  deployed: false,
  billingOptOut: false,
};

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const mutate = vi.fn();
let flags: SetupFlags | null;
let userDocsEnabled: boolean;

vi.mock('@/hooks/api/useSetupStatus', () => ({
  useSetupStatus: () => ({
    progress: flags && buildSetupProgress(flags),
    isError: false,
    setBillingOptOut: { mutate, isPending: false },
  }),
}));

vi.mock('@/hooks/api', () => ({
  useDocsVisibility: () => ({ userDocsEnabled, apiDocsEnabled: true, isLoading: false }),
}));

const { SetupProgress } = await import('@/components/admin/SetupProgress');

function renderCard(next: SetupFlags | null = NOTHING_DONE) {
  flags = next;
  return render(<SetupProgress />, { wrapper: MemoryRouter });
}

const card = () => screen.getByRole('region', { name: 'Setup progress' });
const toggle = () => screen.getByRole('button', { name: /of 7 done/ });
const steps = () => within(screen.getByRole('list')).getAllByRole('button');

beforeEach(() => {
  mutate.mockReset();
  userDocsEnabled = true;
});

it('shows only the next step, and how far the setup is', () => {
  renderCard({ ...NOTHING_DONE, email: true });
  expect(card()).toHaveTextContent(/^Next setup stepSocial loginsLet users sign in/);
  expect(screen.getByText('carbon8 configure oauth')).toBeInTheDocument();
  expect(toggle()).toHaveTextContent('3 of 7 done');
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
});

it('opens the other steps, and goes back to the next one when it closes', async () => {
  const user = userEvent.setup();
  renderCard({ ...NOTHING_DONE, billingOptOut: true });
  await user.click(toggle());
  expect(steps().map((step) => step.textContent)).toEqual([
    'Create, done',
    'Customize, done',
    'Email',
    'Social logins',
    'Analytics',
    'Payments, skipped',
    'Deploy',
  ]);
  const [create, , email, , analytics, payments] = steps();
  expect(email).toHaveAttribute('aria-current', 'step');
  expect(email).toHaveAttribute('aria-pressed', 'true');

  await user.click(create);
  expect(create).toHaveAttribute('aria-pressed', 'true');
  expect(email).toHaveAttribute('aria-pressed', 'false');
  expect(card()).toHaveTextContent(/^Step 1 of 7, doneCreate/);
  await user.click(payments);
  expect(card()).toHaveTextContent(/^Step 6 of 7, skippedPayments/);
  analytics.focus();
  await user.keyboard('{Enter}');
  expect(card()).toHaveTextContent(/^Step 5 of 7Analytics/);

  await user.click(toggle());
  expect(card()).toHaveTextContent(/^Next setup stepEmail/);
});

it('has a text for every step and every provider', async () => {
  const user = userEvent.setup();
  renderCard();
  await user.click(toggle());
  for (const step of steps()) {
    await user.click(step);
    expect(card()).not.toHaveTextContent('admin.setup');
  }
  await user.click(steps()[2]);
  await user.click(screen.getByRole('combobox', { name: 'Provider' }));
  const options = await screen.findAllByRole('option');
  expect(options).toHaveLength(4);
  for (const option of options) expect(option).not.toHaveTextContent('admin.setup');
});

it('gives the command and the link of the chosen provider, and names a partner', async () => {
  const user = userEvent.setup();
  renderCard();
  const choose = async (name: RegExp) => {
    await user.click(screen.getByRole('combobox', { name: 'Provider' }));
    await user.click(await screen.findByRole('option', { name }));
  };
  expect(screen.getByText('carbon8 configure email resend')).toBeInTheDocument();
  expect(screen.getByText('Partner: Resend')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create your Resend account' })).toHaveAttribute(
    'href',
    'https://resend.com/signup'
  );

  await choose(/Postmark/);
  expect(screen.getByText('carbon8 configure email postmark')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create your Postmark account' })).toBeInTheDocument();
  expect(screen.queryByText(/Partner/)).not.toBeInTheDocument();

  await choose(/SMTP/);
  const guide = screen.getByRole('button', { name: 'Read the SMTP guide' }).getAttribute('href');
  const [, file, heading] = guide?.match(/^\/docs\/([a-z-]+)#([a-z-]+)$/) ?? [];
  const page = readFileSync(join(import.meta.dirname, `../../content/docs/${file}.mdx`), 'utf8');
  const headings = [...page.matchAll(/^#+ (.+)$/gm)].map(([, text]) => text.toLowerCase().replace(/ /g, '-'));
  expect(headings).toContain(heading);
});

it('does not link to a guide that is turned off', async () => {
  const user = userEvent.setup();
  userDocsEnabled = false;
  renderCard();
  await user.click(screen.getByRole('combobox', { name: 'Provider' }));
  await user.click(await screen.findByRole('option', { name: /SMTP/ }));
  expect(screen.getByText('carbon8 configure email smtp')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /guide/ })).not.toBeInTheDocument();
});

it('offers to skip payments while they are open, and keeps the focus in the card', async () => {
  const user = userEvent.setup();
  renderCard({ ...NOTHING_DONE, email: true, oauth: true, analytics: true });
  await user.click(screen.getByRole('button', { name: /Skip payments/ }));
  expect(mutate).toHaveBeenCalledWith(true, expect.anything());
  mutate.mock.calls[0][1].onSettled(undefined, null);
  expect(toggle()).toHaveFocus();
});

it('moves the focus to the page when payments was the last step, unless it could not be skipped', async () => {
  const user = userEvent.setup();
  const page = document.body.appendChild(document.createElement('main'));
  page.id = 'content';
  page.tabIndex = -1;
  try {
    renderCard({ ...NOTHING_DONE, email: true, oauth: true, analytics: true, deployed: true });
    await user.click(screen.getByRole('button', { name: /Skip payments/ }));
    const { onSettled } = mutate.mock.calls[0][1];
    onSettled(undefined, new Error('Database is down'));
    expect(toggle()).toHaveFocus();
    onSettled(undefined, null);
    expect(page).toHaveFocus();
  } finally {
    page.remove();
  }
});

it('says that a command was copied only when it was', async () => {
  const user = userEvent.setup();
  renderCard();
  const copy = () => screen.getByRole('button', { name: /^Copy carbon8|^Copied$/ });

  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('Not allowed'));
  await user.click(copy());
  expect(toast.error).toHaveBeenCalledWith('Could not be copied');
  expect(copy()).not.toHaveTextContent('Copied');

  await user.click(copy());
  expect(await navigator.clipboard.readText()).toBe('carbon8 configure email resend');
  // The command keeps its room, and "Copied" takes none: the next buttons stay where they are.
  expect(screen.getByText('carbon8 configure email resend')).toHaveClass('invisible');
  expect(screen.getByText('Copied')).toHaveClass('absolute');

  // Another command is not in the clipboard.
  await user.click(screen.getByRole('combobox', { name: 'Provider' }));
  await user.click(await screen.findByRole('option', { name: /SendGrid/ }));
  expect(screen.queryByText('Copied')).not.toBeInTheDocument();
  expect(screen.getByText('carbon8 configure email sendgrid')).not.toHaveClass('invisible');
});

it('shows what is done and what is picked without colors, for high contrast', async () => {
  // index.css gives these two a system color.
  renderCard({ ...NOTHING_DONE, email: true });
  expect(card().querySelectorAll('[data-slot="progress-indicator"]')).toHaveLength(3);
  await userEvent.click(toggle());
  expect(card().querySelector('[data-slot="toggle"][aria-pressed="true"]')).toHaveTextContent('Social logins');
});

it.each([
  ['while it loads', null],
  ['when every step is done', { ...NOTHING_DONE, email: true, oauth: true, analytics: true, deployed: true, billingOptOut: true }],
])('shows nothing %s', (_when, next) => {
  const { container } = renderCard(next);
  expect(container).toBeEmptyDOMElement();
});
