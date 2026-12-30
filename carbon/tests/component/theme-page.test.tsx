/**
 * The Theme page (/admin/theme) over a stubbed fetch, with <AppTheme /> beside
 * it as the rest of the open app. The page has no Save button, so this pins
 * when a save is sent and what is in it: only what changed, and nothing when
 * the page is just opened.
 */

import { THEME_DEFAULTS, type Theme, themeCss } from '@shared/theme';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import '@/lib/i18n';
import { AppTheme } from '@/components/AppTheme';
import { appThemeQueryKey } from '@/hooks/api';
import { TAILWIND_COLORS } from '@/lib/tailwind-colors';
import AdminTheme from '@/pages/admin/Theme';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

/** What the server has stored. */
let stored: Theme;
const read = vi.fn<() => Promise<Response>>();
/** Every save, as [theme, keepalive]. */
const save = vi.fn<(theme: Theme, keepalive?: boolean) => Promise<Response>>();

/** What a reset sends: every field back to its default. */
const ALL_DEFAULT = Object.fromEntries(Object.keys(THEME_DEFAULTS).map((key) => [key, null]));

const failure = async () => Response.json({ error: 'Failed' }, { status: 500 });
const noAnswer = () => new Promise<Response>(() => {});

/** Moves the clock, and lets the requests and renders that follow finish. */
const wait = (ms = 10) => act(() => vi.advanceTimersByTimeAsync(ms));

/** The colors the open app shows on top of index.css. */
const shown = () => document.getElementById('app-theme-overrides')?.textContent;
const row = (color: string) => screen.getByRole('button', { name: new RegExp(`^${color}`) });
/** Choose the family that has this shade, then the shade. */
const pick = (color: string, hex: string) => {
  fireEvent.click(row(color));
  const family = TAILWIND_COLORS.find(({ shades }) => shades.some((shade) => shade.hex === hex));
  fireEvent.click(screen.getByTitle(family?.name ?? hex));
  fireEvent.click(screen.getByTitle(new RegExp(hex)));
};

/** The app, with the Theme page open in it or not. */
async function openApp({ page }: { page: boolean }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const app = (pageOpen: boolean) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/theme']}>
        <AppTheme />
        {pageOpen && <AdminTheme />}
      </MemoryRouter>
    </QueryClientProvider>
  );
  const { rerender } = render(app(page));
  await wait();
  return {
    client,
    open: () => rerender(app(true)),
    leave: () => rerender(app(false)),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  document.head.innerHTML = '<link rel="stylesheet" href="/api/theme">';
  stored = {};
  read.mockReset().mockImplementation(async () => Response.json({ theme: stored }));
  save.mockReset().mockImplementation(async () => Response.json({ success: true }));
  vi.mocked(toast.error).mockReset();
  vi.stubGlobal('fetch', (path: string, init: RequestInit) => {
    expect(path).toBe('/api/v1/admin/theme');
    return init.method === 'PATCH'
      ? save(JSON.parse(String(init.body)), init.keepalive)
      : read();
  });
});

afterEach(async () => {
  cleanup();
  await vi.advanceTimersByTimeAsync(1000);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the open app', () => {
  it.each([
    ['is loading', noAnswer],
    ['cannot be read', failure],
  ])('keeps the stylesheet the page came with while the theme %s', async (_name, answer) => {
    read.mockImplementation(answer);
    await openApp({ page: false });
    expect(document.querySelector('link')).not.toBeNull();
    expect(shown()).toBeUndefined();
  });

  it('hears the scroll settings', async () => {
    const heard = vi.fn();
    const listen = (event: Event) => heard((event as CustomEvent).detail);
    document.addEventListener('theme:scroll-settings', listen);
    stored = { smoothScrollEnabled: false };
    await openApp({ page: false });
    document.removeEventListener('theme:scroll-settings', listen);
    expect(heard.mock.calls).toEqual([
      [{ enabled: false, intensity: THEME_DEFAULTS.smoothScrollIntensity }],
    ]);
  });
});

describe('opening the Theme page', () => {
  it.each<[string, Theme]>([
    ['nothing stored', {}],
    ['a stored theme', { primary: '#f97316', radius: '16px', smoothScrollEnabled: false }],
  ])('saves nothing and changes nothing, with %s', async (_name, theme) => {
    stored = theme;
    const app = await openApp({ page: true });
    expect(row('Primary')).toHaveTextContent(theme.primary ?? THEME_DEFAULTS.primary);
    // Choosing a color to look at is not a change.
    fireEvent.click(row('Accent'));
    await wait(5000);
    app.leave();
    await wait(5000);

    expect(save).not.toHaveBeenCalled();
    expect(shown()).toBe(themeCss(theme));
  });

  it('shows the controls only after it has read the theme again', async () => {
    stored = { primary: '#f97316' };
    const app = await openApp({ page: false });
    // Another admin saved since this app loaded.
    stored = { primary: '#3b82f6' };
    app.open();
    expect(screen.queryAllByRole('button')).toEqual([]);

    await wait();
    expect(row('Primary')).toHaveTextContent('#3b82f6');
    expect(shown()).toBe(themeCss({ primary: '#3b82f6' }));
  });

  it('shows an error and no controls when that read fails, until a retry works', async () => {
    stored = { primary: '#f97316' };
    const app = await openApp({ page: false });
    read.mockImplementationOnce(failure);
    app.open();
    await wait();

    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the theme.');
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Try again']);
    expect(shown()).toBe(themeCss({ primary: '#f97316' }));

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await wait();
    expect(row('Primary')).toHaveTextContent('#f97316');
    expect(save).not.toHaveBeenCalled();
  });

  it('gives each control a name and says which color is selected', async () => {
    await openApp({ page: true });
    expect(screen.getByRole('switch', { name: 'Enable smooth scrolling' })).toBeInTheDocument();
    // By label: jsdom has no layout, so the slider stays hidden and has no role name.
    expect(screen.getByLabelText('Intensity', { selector: 'input' })).toBe(
      screen.getByRole('slider', { hidden: true })
    );
    expect(screen.getByRole('combobox', { name: 'Border Radius' })).toBeInTheDocument();
    // Never empty: the page opens with the first color chosen.
    expect(row('Primary')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/^Buttons, links/)).toBeInTheDocument();

    fireEvent.click(row('Accent'));
    expect(row('Accent')).toHaveAttribute('aria-pressed', 'true');
    expect(row('Primary')).toHaveAttribute('aria-pressed', 'false');
    const accent = within(screen.getByRole('region', { name: 'Accent' }));
    expect(accent.getByLabelText('Color picker')).toHaveValue(THEME_DEFAULTS.accent);
    expect(accent.getByRole('textbox', { name: 'Hex value' })).toHaveValue(THEME_DEFAULTS.accent);
  });
});

describe('the palette', () => {
  const chosen = () =>
    within(screen.getByRole('group', { name: /^Shades of/ }))
      .queryAllByRole('button', { pressed: true })
      .map((shade) => shade.title);

  it.each<[string, string, string[]]>([
    ['its own family, with that shade marked', '#c2410c', ['orange-700 (#c2410c)']],
    ['the closest family, with none marked', '#c3420d', []],
  ])('opens for a color on %s', async (_name, primary, marked) => {
    stored = { primary };
    await openApp({ page: true });
    expect(screen.getByTitle('orange')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('group', { name: 'Shades of orange' })).toBeInTheDocument();
    expect(chosen()).toEqual(marked);
  });

  it('a family sets its middle shade, and then one of its shades refines it', async () => {
    await openApp({ page: true });
    fireEvent.click(screen.getByTitle('orange'));
    expect(chosen()).toEqual(['orange-500 (#f97316)']);
    fireEvent.click(screen.getByTitle(/^orange-700/));
    expect(chosen()).toEqual(['orange-700 (#c2410c)']);
    await wait(500);
    expect(save.mock.calls).toEqual([[{ primary: '#c2410c' }, true]]);
  });
});

describe('changing the theme', () => {
  it('shows a change in the open app at once and sends it once, 500 ms later', async () => {
    await openApp({ page: true });
    pick('Primary', '#f97316');
    await wait(1);
    expect(shown()).toBe(themeCss({ primary: '#f97316' }));
    expect(row('Primary')).toHaveTextContent('#f97316');

    await wait(498);
    expect(save).not.toHaveBeenCalled();
    await wait(1);
    expect(save.mock.calls).toEqual([[{ primary: '#f97316' }, true]]);
    await wait(5000);
    expect(save).toHaveBeenCalledOnce();
  });

  it('sends quick changes as one save, and none of them is lost', async () => {
    await openApp({ page: true });
    pick('Primary', '#ef4444');
    await wait(400);
    pick('Accent', '#3b82f6');
    await wait(400);
    fireEvent.change(screen.getByLabelText('Color picker'), { target: { value: '#123456' } });
    await wait(400);
    // Back to back, as a held key sends them: each step starts from the one before.
    const slider = screen.getByRole('slider', { hidden: true });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    fireEvent.click(screen.getByRole('switch'));
    await wait(400);
    fireEvent.click(screen.getByRole('combobox', { name: 'Border Radius' }));
    await wait();
    // As a mouse does it: the list ignores a click that did not start on it.
    fireEvent.pointerDown(screen.getByRole('option', { name: 'Sharp' }));
    fireEvent.click(screen.getByRole('option', { name: 'Sharp' }));
    await wait(499);
    expect(save).not.toHaveBeenCalled();

    await wait(1);
    expect(save.mock.calls).toEqual([
      [
        {
          primary: '#ef4444',
          accent: '#123456',
          smoothScrollIntensity: THEME_DEFAULTS.smoothScrollIntensity + 10,
          smoothScrollEnabled: false,
          radius: '0px',
        },
        true,
      ],
    ]);
  });

  it('sends only what changed, so it undoes nothing another tab saved since', async () => {
    stored = { primary: '#f97316' };
    await openApp({ page: true });
    pick('Accent', '#3b82f6');
    await wait(500);
    pick('Success', '#ef4444');
    await wait(500);
    expect(save.mock.calls).toEqual([
      [{ accent: '#3b82f6' }, true],
      [{ success: '#ef4444' }, true],
    ]);
  });

  it('sends null for a value that is the default again, and waits for a whole hex value', async () => {
    stored = { primary: '#f97316', radius: '16px' };
    await openApp({ page: true });
    fireEvent.click(row('Primary'));
    const hex = screen.getByRole('textbox', { name: 'Hex value' });
    fireEvent.change(hex, { target: { value: '#09E0D' } });
    await wait(5000);
    expect(hex).toHaveValue('#09E0D');
    expect(save).not.toHaveBeenCalled();
    fireEvent.blur(hex);
    expect(hex).toHaveValue('#f97316');

    fireEvent.change(hex, { target: { value: THEME_DEFAULTS.primary.toUpperCase() } });
    await wait(500);
    expect(save.mock.calls).toEqual([[{ primary: null }, true]]);
  });

  it('takes a hex value without its #, as design tools copy it', async () => {
    await openApp({ page: true });
    const hex = screen.getByRole('textbox', { name: 'Hex value' });
    fireEvent.change(hex, { target: { value: 'F97316' } });
    await wait(500);
    expect(save.mock.calls).toEqual([[{ primary: '#f97316' }, true]]);
  });

  it('Reset takes every value back and shows the default colors at once', async () => {
    stored = { primary: '#f97316', radius: '16px' };
    await openApp({ page: true });
    fireEvent.click(screen.getByRole('button', { name: 'Reset to Defaults' }));
    await wait(1);
    expect(row('Primary')).toHaveTextContent(THEME_DEFAULTS.primary);
    expect(shown()).toBe('');
    // The stylesheet this page loaded with still has the old colors in it.
    expect(document.querySelector('link')).toBeNull();

    await wait(500);
    expect(save.mock.calls).toEqual([[ALL_DEFAULT, true]]);
  });

  it('tells when a save fails, keeps the change on screen and sends it with the next one', async () => {
    const app = await openApp({ page: true });
    save.mockImplementationOnce(failure);
    pick('Primary', '#f97316');
    await wait(510);
    expect(vi.mocked(toast.error).mock.calls).toEqual([['Failed to save theme']]);

    // Also after coming back to the page, which reads the theme again.
    save.mockImplementationOnce(failure);
    app.leave();
    await wait();
    app.open();
    await wait();
    expect(row('Primary')).toHaveTextContent('#f97316');
    expect(shown()).toBe(themeCss({ primary: '#f97316' }));

    pick('Accent', '#3b82f6');
    await wait(510);
    expect(save.mock.calls.at(-1)).toEqual([{ primary: '#f97316', accent: '#3b82f6' }, true]);
  });

  it.each([
    ['is saved', async () => Response.json({ success: true })],
    ['fails', failure],
  ])('runs one save at a time: the newer change wins when the older one %s', async (_name, answer) => {
    let answerFirst = (_response: Response) => {};
    save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answerFirst = resolve;
        })
    );
    await openApp({ page: true });
    pick('Primary', '#ef4444');
    await wait(500);
    pick('Primary', '#f97316');
    await wait(5000);
    expect(save.mock.calls).toEqual([[{ primary: '#ef4444' }, true]]);

    answerFirst(await answer());
    await wait();
    expect(save.mock.calls.slice(1)).toEqual([[{ primary: '#f97316' }, true]]);
  });
});

describe('leaving before a change is saved', () => {
  it('going to another page sends it right away, and only once', async () => {
    const app = await openApp({ page: true });
    pick('Primary', '#f97316');
    app.leave();
    await wait();
    expect(save.mock.calls).toEqual([[{ primary: '#f97316' }, true]]);
    await wait(5000);
    expect(save).toHaveBeenCalledOnce();
    expect(shown()).toBe(themeCss({ primary: '#f97316' }));
  });

  it('closing the tab sends it before the page is gone, without waiting for the save before it', async () => {
    save.mockImplementationOnce(noAnswer);
    await openApp({ page: true });
    pick('Primary', '#ef4444');
    await wait(500);
    pick('Primary', '#f97316');
    window.dispatchEvent(new Event('pagehide'));
    // No wait here: nothing runs any more after this event.
    expect(save.mock.calls).toEqual([
      [{ primary: '#ef4444' }, true],
      [{ primary: '#f97316' }, true],
    ]);
    await wait(5000);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('closing the tab after leaving still sends a change that waits for the save before it', async () => {
    save.mockImplementationOnce(noAnswer);
    const app = await openApp({ page: true });
    pick('Primary', '#ef4444');
    await wait(500);
    pick('Primary', '#f97316');
    app.leave();
    await wait();
    window.dispatchEvent(new Event('pagehide'));
    expect(save.mock.calls).toEqual([
      [{ primary: '#ef4444' }, true],
      [{ primary: '#f97316' }, true],
    ]);
  });

  it('sends a saved change only once, whatever follows', async () => {
    const app = await openApp({ page: true });
    pick('Primary', '#f97316');
    await wait(500);
    app.leave();
    await wait();
    window.dispatchEvent(new Event('pagehide'));
    await wait(5000);
    expect(save).toHaveBeenCalledOnce();
  });

  it('coming back while that save runs shows the change, not what the server still has', async () => {
    save.mockImplementationOnce(noAnswer);
    const app = await openApp({ page: true });
    pick('Primary', '#f97316');
    app.leave();
    await wait();
    app.open();
    await wait();
    expect(row('Primary')).toHaveTextContent('#f97316');
    expect(app.client.getQueryData(appThemeQueryKey)).toEqual({ primary: '#f97316' });
  });
});
