/**
 * The newsletter form on /carbon8. Enter sends the address. When that fails the visitor reads
 * a sentence of ours: the server answers in English only, a proxy with an HTML page, and a
 * lost connection with the browser's own words.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@/lib/i18n';
import { NewsletterSignup } from '@/components/NewsletterSignup';
import en from '@/locales/en.json';

const text = en.landing.newsletter;

/** Types an address, presses Enter, and answers the request with this. */
async function subscribe(address: string, answer: () => Response | Promise<Response>) {
  const fetch = vi.fn(async (_path: string, _init: RequestInit) => answer());
  vi.stubGlobal('fetch', fetch);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NewsletterSignup />
    </QueryClientProvider>
  );
  await userEvent.type(screen.getByRole('textbox', { name: text.placeholder }), `${address}{Enter}`);
  return fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('<NewsletterSignup />', () => {
  it('sends the address on Enter and says to check the email', async () => {
    const fetch = await subscribe('jane@example.com', () => Response.json({ success: true }));
    expect(await screen.findByRole('status')).toHaveTextContent(text.success);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [path, init] = fetch.mock.calls[0];
    expect([path, init.method, JSON.parse(init.body as string)]).toEqual([
      '/api/v1/newsletter/subscribe',
      'POST',
      { email: 'jane@example.com' },
    ]);
  });

  it.each([
    ['', text.errorEmpty],
    ['jane', text.errorInvalid],
  ])('asks for an address before it sends "%s"', async (address, sentence) => {
    const fetch = await subscribe(address, () => Response.json({}));
    expect(screen.getByRole('alert')).toHaveTextContent(sentence);
    expect(screen.getByRole('textbox')).toBeInvalid();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a page of a proxy',
      () => new Response('<!DOCTYPE html><h1>Bad gateway</h1>', { status: 502 }),
      text.errorFailed,
    ],
    ['no connection', () => Promise.reject(new TypeError('Failed to fetch')), text.errorFailed],
    [
      'too many requests',
      () => Response.json({ error: 'Too many requests' }, { status: 429 }),
      text.errorFailed,
    ],
    [
      'an address that the server refuses',
      () => Response.json({ error: 'Validation error' }, { status: 400 }),
      text.errorInvalid,
    ],
  ])('says what went wrong in its own words: %s', async (_case, answer, sentence) => {
    await subscribe('jane@example.c', answer);
    expect((await screen.findByRole('alert')).textContent).toBe(sentence);
    // The address is still there for another try, and marked only when it is the cause.
    const field = screen.getByRole('textbox');
    expect(field).toHaveValue('jane@example.c');
    if (sentence === text.errorInvalid) expect(field).toBeInvalid();
    else expect(field).toBeValid();
  });

  it('sends once and keeps the focus on the button until the answer is there', async () => {
    let answer = (_response: Response) => {};
    const fetch = await subscribe('jane@example.c', () => new Promise((resolve) => { answer = resolve; }));
    const button = screen.getByRole('button', { name: text.button });
    await userEvent.click(button);
    await userEvent.type(screen.getByRole('textbox'), '{Enter}');
    button.focus();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    answer(new Response(null, { status: 502 }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text.errorFailed);
    expect(button).toHaveFocus();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
