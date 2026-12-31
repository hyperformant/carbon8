/**
 * The strip of logos on /carbon8 shows its links twice so that it can run in a loop. The keyboard
 * meets each link once, with the logo in the middle of the strip. A mouse press leaves the strip
 * alone, because a logo that moves away under the pointer never gets its click.
 */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { LogoStrip } from '@/components/LogoStrip';

// jsdom has no layout and no `scrollIntoView`.
const scrollIntoView = vi.fn();
beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
});
afterEach(() => {
  scrollIntoView.mockReset();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

describe('<LogoStrip />', () => {
  it('has every link once for the keyboard and a screen reader', async () => {
    const user = userEvent.setup();
    const { container } = render(<LogoStrip />);
    const links = screen.getAllByRole('link');
    expect(screen.getByRole('region', { name: 'landing.logos.label' })).toBeInTheDocument();
    expect(container.querySelectorAll('a')).toHaveLength(links.length * 2);

    for (const link of links) {
      await user.tab();
      expect(link).toHaveFocus();
    }
    await user.tab();
    expect(document.body).toHaveFocus();
  });

  it('brings the logo with the focus to the middle, and is whole again afterwards', async () => {
    const user = userEvent.setup();
    render(<LogoStrip />);
    const strip = screen.getByRole('region');

    await user.tab();
    expect(scrollIntoView.mock.contexts).toEqual([screen.getAllByRole('link')[0]]);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', inline: 'center' });

    strip.scrollLeft = 300;
    await user.tab({ shift: true });
    expect(strip.scrollLeft).toBe(0);
  });

  it('does not move under a mouse press', async () => {
    const user = userEvent.setup();
    render(<LogoStrip />);
    const link = screen.getAllByRole('link')[0];
    // jsdom takes every focus for one from the keyboard.
    const matches = link.matches.bind(link);
    vi.spyOn(link, 'matches').mockImplementation(
      (selector: string) => selector !== ':focus-visible' && matches(selector)
    );

    await user.pointer({ keys: '[MouseLeft>]', target: link });
    expect(link).toHaveFocus();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
