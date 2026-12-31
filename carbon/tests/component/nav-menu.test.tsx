/**
 * The phone menu of the public header works without a pointer: its button says whether the
 * menu is open, Escape closes it and gives the focus back, and a link in it closes it too,
 * because the page behind it can be the one that is already open.
 */

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('@/components/auth/AuthProvider', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/hooks/api', () => ({
  useDocsVisibility: () => ({ userDocsEnabled: true, apiDocsEnabled: true, isLoading: false }),
  getGitHubRepoUrl: () => '',
  useGitHubStars: () => ({ data: undefined }),
}));

import { Nav } from '@/components/Nav';

const menu = () => document.getElementById('nav-menu');

async function openWithKeyboard() {
  render(
    <MemoryRouter>
      <Nav />
    </MemoryRouter>
  );
  const button = screen.getByRole('button', { name: 'nav.openMenu' });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  expect(menu()).toBeNull();

  button.focus();
  await userEvent.keyboard('{Enter}');
  return button;
}

describe('Nav: the phone menu', () => {
  it('opens from the keyboard, and its button says so', async () => {
    const button = await openWithKeyboard();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAccessibleName('nav.closeMenu');
    expect(menu()).toBeVisible();
    expect(button).toHaveAttribute('aria-controls', menu()?.id);
  });

  it('is there at exactly the widths where the header has no room for its links', async () => {
    const button = await openWithKeyboard();
    const from = /(\w+):hidden/.exec(button.className)?.[1];
    expect(from).toBeDefined();
    expect(menu()).toHaveClass(`${from}:hidden`);
    const [inHeader] = screen.getAllByRole('link', { name: 'nav.docs' });
    expect(inHeader.parentElement).toHaveClass('hidden', `${from}:flex`);
  });

  it('closes on Escape and gives the focus back to its button', async () => {
    const button = await openWithKeyboard();
    menu()?.querySelector('a')?.focus();
    expect(button).not.toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(menu()).toBeNull();
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it.each(['/docs', '/api/docs', '/login', '/signup'])('closes on a tap on %s', async (href) => {
    await openWithKeyboard();
    const link = menu()?.querySelector(`a[href="${href}"]`);
    await userEvent.click(link as Element);
    expect(menu()).toBeNull();
  });
});

describe('Nav: its background', () => {
  afterEach(() => vi.unstubAllGlobals());

  // A background that comes with the scrolling comes too late: the page shows through first.
  it('is there before the page scrolls, and scrolling only adds the line', () => {
    render(
      <MemoryRouter>
        <Nav />
      </MemoryRouter>
    );
    const layer = screen.getByRole('navigation').firstElementChild;
    expect(layer).toHaveClass('bg-background', 'border-transparent');
    expect(layer?.className).not.toContain('opacity');

    vi.stubGlobal('scrollY', 1);
    fireEvent.scroll(window);
    expect(layer).toHaveClass('bg-background', 'border-border');
    expect(layer).not.toHaveClass('border-transparent');
  });
});
