import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@server/lib/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const { isBreachedPassword } = await import('@server/auth/password-policy');

const PASSWORD = 'a perfectly ordinary passphrase';
const HASH = createHash('sha1').update(PASSWORD).digest('hex').toUpperCase();

/** A range answer with padding lines, as Have I Been Pwned sends it. */
const range = (lines: string[]) =>
  vi.fn(async (_url: string, _init: RequestInit) => new Response(lines.join('\r\n')));

describe('isBreachedPassword (Have I Been Pwned range API)', () => {
  it('sends only the 5-character prefix, with padding asked for', async () => {
    const fetchImpl = range([]);
    await isBreachedPassword(PASSWORD, fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${HASH.slice(0, 5)}`);
    expect(url).not.toContain(HASH.slice(5));
    expect(new Headers(init.headers).get('Add-Padding')).toBe('true');
  });

  it('true when the suffix is listed with a count, false for a padding line (count 0)', async () => {
    expect(await isBreachedPassword(PASSWORD, range(['0000:3', `${HASH.slice(5)}:12`]))).toBe(true);
    expect(await isBreachedPassword(PASSWORD, range([`${HASH.slice(5)}:0`]))).toBe(false);
    expect(await isBreachedPassword(PASSWORD, range(['ABCDEF:4']))).toBe(false);
  });

  it('null (fail open) when the service errors or cannot be reached', async () => {
    expect(await isBreachedPassword(PASSWORD, async () => new Response('', { status: 503 }))).toBeNull();
    expect(
      await isBreachedPassword(PASSWORD, async () => {
        throw new TypeError('fetch failed');
      })
    ).toBeNull();
  });
});
