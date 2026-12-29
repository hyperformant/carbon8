import { describe, expect, it } from 'vitest';
import { fitLinks } from '@/lib/fit-links';

/** The 13 links of the admin area in the bar at the top, in px, and what is around them there. */
const NAMES = [89, 121, 65, 129, 112, 59, 71, 63, 104, 78, 98, 80, 69];
const GAP = 2;
const MORE = 84;
/** The logo, Back, the profile icon and the padding. */
const REST = 306;

/** The width that the first `count` links take, with More after them or without it. */
const width = (count: number, more: boolean) =>
  NAMES.slice(0, count).reduce((sum, size) => sum + size + GAP, 0) + (more ? MORE : -GAP);

describe('fitLinks', () => {
  it.each([
    [768, 3],
    [900, 4],
    [1024, 6],
    [1280, 9],
    [1440, 11],
    [1600, 13],
  ])('in a window of %i px: %i of the 13 admin links', (window, count) => {
    expect(fitLinks(window - REST, NAMES, GAP, MORE)).toBe(count);
  });

  it('shows as many as there is room for, at every width', () => {
    for (let space = 0; space <= 1200; space++) {
      const count = fitLinks(space, NAMES, GAP, MORE);
      if (count === NAMES.length) {
        expect(width(count, false), `${space} px`).toBeLessThanOrEqual(space);
        continue;
      }
      // Not all of them fit, even without More.
      expect(width(NAMES.length, false), `${space} px`).toBeGreaterThan(space);
      if (count > 0) expect(width(count, true), `${space} px`).toBeLessThanOrEqual(space);
      expect(width(count + 1, true), `${space} px`).toBeGreaterThan(space);
    }
  });

  it('needs no room for More when all of them fit', () => {
    expect(fitLinks(3 * 48 + 2 * 8, [48, 48, 48], 8, 48)).toBe(3);
    expect(fitLinks(3 * 48 + 2 * 8 - 1, [48, 48, 48], 8, 48)).toBe(1);
  });

  it('is 0 without links or without room', () => {
    expect(fitLinks(500, [], 2, 84)).toBe(0);
    expect(fitLinks(0, NAMES, GAP, MORE)).toBe(0);
  });
});
