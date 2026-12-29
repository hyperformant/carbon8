import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@server/auth';
import { type Theme, themeCss } from '@shared/theme';
import { appWithUser, jsonPost } from '../../../_helpers/app';
import { AAL2_SESSION, SUPER_ADMIN } from '../../../_helpers/factories';

/**
 * The database: what a read answers, and the theme it holds after a save. How
 * a save is merged into the stored theme is SQL: tests/db/settings-and-crawlers.
 */
const db = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn() }));

vi.mock('@server/db/client', async () => {
  const { queryChain } = await import('../../../_helpers/drizzle-mock');
  return {
    adminDb: { select: () => queryChain(db.read), insert: () => queryChain(db.save) },
  };
});
// These routes sit behind the aal2 gate; the MFA setting is not under test here.
vi.mock('@server/lib/mfa-settings', () => ({ isMfaGloballyEnabled: async () => false }));
vi.mock('@server/lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const PATH = '/api/v1/admin/theme';
const saved = (theme: unknown) => [{ value: theme }];
/** A database that took the query and never answers. */
const never = () => new Promise<never>(() => {});

/** The routes of a server that just started, so it remembers no theme. */
async function startServer(user: Partial<AuthUser> | null = SUPER_ADMIN, session = AAL2_SESSION) {
  vi.resetModules();
  const { themeRoutes, themeStylesheet } = await import('@server/routes/v1/theme');
  const app = appWithUser(user, PATH, themeRoutes, session);
  app.get('/api/theme', themeStylesheet);
  return {
    patch: (theme: unknown) => app.request(PATH, { ...jsonPost(theme), method: 'PATCH' }),
    send: (body: string) =>
      app.request(PATH, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body,
      }),
    json: () => app.request(PATH),
    css: (headers: Record<string, string> = {}) => app.request('/api/theme', { headers }),
  };
}

beforeEach(() => {
  db.read.mockReset().mockReturnValue([]);
  db.save.mockReset().mockReturnValue(saved({}));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('PATCH /admin/theme', () => {
  it.each<[string, Record<keyof Theme, unknown>]>([
    [
      'a value for every field',
      {
        primary: '#112233',
        accent: '#223344',
        destructive: '#334455',
        warning: '#445566',
        success: '#556677',
        radius: '16px',
        smoothScrollEnabled: false,
        smoothScrollIntensity: 35,
        navigation: 'floating-top',
      },
    ],
    [
      'null for every field',
      {
        primary: null,
        accent: null,
        destructive: null,
        warning: null,
        success: null,
        radius: null,
        smoothScrollEnabled: null,
        smoothScrollIntensity: null,
        navigation: null,
      },
    ],
  ])('takes %s and answers the theme that is saved now', async (_name, body) => {
    db.save.mockReturnValue(saved({ accent: '#abcdef' }));
    const res = await (await startServer()).patch(body);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, theme: { accent: '#abcdef' } });
    expect(db.save).toHaveBeenCalledOnce();
  });

  it.each<[string, unknown]>([
    ['SECURITY: a CSS breakout in a color', { primary: 'red; } body { background: url(//evil) } .x {' }],
    ['SECURITY: a breakout after a valid color', { primary: '#112233; } body { display: none } .x {' }],
    ['SECURITY: a line break after a valid color', { primary: '#112233\n' }],
    ['SECURITY: a string that is no color (url / expression)', { warning: 'url(javascript:alert(1))' }],
    ['SECURITY: a radius that smuggles declarations', { radius: '16px; } :root { --primary: red' }],
    ['a color function', { primary: 'rgb(12, 34, 56)' }],
    ['a color with three digits', { primary: '#123' }],
    ['a color with transparency', { primary: '#11223344' }],
    ['a color in upper case', { primary: '#AABBCC' }],
    ['a radius that is not a preset', { radius: '3px' }],
    ['a scroll intensity above 100', { smoothScrollIntensity: 101 }],
    ['a switch that is not true or false', { smoothScrollEnabled: 'yes' }],
    ['a navigation position that is not offered', { navigation: 'docked-right' }],
    ['an unknown field beside a good one', { primary: '#112233', background: '#000000' }],
    ['the theme inside a wrapper', { theme: { primary: '#112233' } }],
    ['one set of colors per mode', { light: { primary: '#112233' } }],
    ['a list', [{ primary: '#112233' }]],
    ['null', null],
  ])('refuses %s and stores nothing', async (_name, body) => {
    const res = await (await startServer()).patch(body);

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Invalid theme data');
    expect(db.save).not.toHaveBeenCalled();
  });

  it('answers malformed JSON with 400, like every other route, not 500', async () => {
    const res = await (await startServer()).send('{not valid');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Invalid JSON body' });
    expect(db.save).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<AuthUser> | null, typeof AAL2_SESSION, number]>([
    ['a visitor', null, null, 401],
    ['a signed-in user', { id: 'u1', role: 'user' }, AAL2_SESSION, 403],
    ['a super admin without a second factor', SUPER_ADMIN, null, 403],
  ])('SECURITY: refuses %s and stores nothing', async (_name, user, session, status) => {
    const res = await (await startServer(user, session)).patch({ primary: '#112233' });
    expect(res.status).toBe(status);
    expect(db.save).not.toHaveBeenCalled();
  });
});

describe('GET /admin/theme', () => {
  it('answers the saved theme, and {} when none is saved', async () => {
    const server = await startServer(null, null);
    expect(await (await server.json()).json()).toEqual({ theme: {} });
    db.read.mockReturnValue(saved({ primary: '#112233' }));
    expect(await (await server.json()).json()).toEqual({ theme: { primary: '#112233' } });
  });

  it('answers 500 when the read fails: an empty theme would look like the saved one', async () => {
    db.read.mockRejectedValue(new Error('password=hunter2'));
    const res = await (await startServer(null, null)).json();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Failed to load theme' });
  });
});

describe('GET /api/theme', () => {
  it('is an empty stylesheet when nothing is saved', async () => {
    const res = await (await startServer(null, null)).css();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/css; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('no-cache');
    expect(await res.text()).toBe('');
  });

  it('is the saved theme as CSS', async () => {
    const theme = { primary: '#f97316', radius: '16px' };
    db.read.mockReturnValue(saved(theme));
    const res = await (await startServer(null, null)).css();
    const text = await res.text();
    expect(text).toBe(themeCss(theme));
    expect(text).toContain('html.dark{--primary:#f97316;');
  });

  it('SECURITY: never prints a stored value that fails the check', async () => {
    db.read.mockReturnValue(
      saved({
        primary: '#112233;} body{background:url(//evil)} x{',
        accent: 'red',
        radius: '16px;} html{--primary:red',
        destructive: '#ef4444',
        'x{}body': '#112233',
      })
    );
    const res = await (await startServer(null, null)).css();
    expect(await res.text()).toBe(themeCss({ destructive: '#ef4444' }));
  });

  it('answers 304 to the ETag it gave, until the theme changes', async () => {
    const server = await startServer(null, null);
    db.read.mockReturnValue(saved({ primary: '#112233' }));
    const etag = (await server.css()).headers.get('etag') ?? '';
    expect(etag).toMatch(/^"[0-9a-f]{32}"$/);

    const same = await server.css({ 'If-None-Match': etag });
    expect(same.status).toBe(304);
    expect(same.headers.get('etag')).toBe(etag);
    expect(await same.text()).toBe('');

    db.read.mockReturnValue(saved({ primary: '#445566' }));
    expect((await server.css({ 'If-None-Match': etag })).status).toBe(200);
  });

  it('shares one read between requests that come while it runs, then reads again', async () => {
    const server = await startServer(null, null);
    let answer: (rows: unknown) => void = () => {};
    db.read.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    const requests = [server.css(), server.css(), server.json()];
    await vi.waitFor(() => expect(db.read).toHaveBeenCalled());
    answer(saved({ primary: '#112233' }));
    const [first, second, json] = await Promise.all(requests);
    expect(await first.text()).toBe(themeCss({ primary: '#112233' }));
    expect(await second.text()).toBe(themeCss({ primary: '#112233' }));
    expect(await json.json()).toEqual({ theme: { primary: '#112233' } });
    expect(db.read).toHaveBeenCalledTimes(1);

    await server.css();
    expect(db.read).toHaveBeenCalledTimes(2);
  });

  /** The stylesheet's text, if it came within 500 ms of a clock the test moves. */
  async function cssInTime(server: Awaited<ReturnType<typeof startServer>>) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let text = 'no answer in time';
    void (async () => {
      text = await (await server.css()).text();
    })();
    await vi.advanceTimersByTimeAsync(499);
    vi.useRealTimers();
    return text;
  }

  it('answers in time when the database hangs, with the last theme it read', async () => {
    const server = await startServer(null, null);
    db.read.mockReturnValue(saved({ primary: '#112233' }));
    await server.css();

    db.read.mockImplementation(never);
    expect(await cssInTime(server)).toBe(themeCss({ primary: '#112233' }));
  });

  it('answers in time, and empty, when the database hangs before any read', async () => {
    db.read.mockImplementation(never);
    expect(await cssInTime(await startServer(null, null))).toBe('');
  });

  it('answers with the last theme it read when a read fails', async () => {
    const server = await startServer(null, null);
    db.read.mockReturnValue(saved({ primary: '#112233' }));
    await server.css();

    db.read.mockRejectedValue(new Error('connection refused'));
    const res = await server.css();
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(themeCss({ primary: '#112233' }));
  });

  it('remembers the whole theme after a save, for a database that hangs right after it', async () => {
    const server = await startServer();
    const theme = { primary: '#445566', accent: '#112233' };
    db.save.mockReturnValue(saved(theme));
    expect((await server.patch({ primary: '#445566' })).status).toBe(200);
    db.read.mockImplementation(never);
    expect(await cssInTime(server)).toBe(themeCss(theme));
  });

  it('a read that began before a save is not shared after it, and does not undo it', async () => {
    const server = await startServer();
    let answerOld: (rows: unknown) => void = () => {};
    db.read.mockReturnValueOnce(
      new Promise((resolve) => {
        answerOld = resolve;
      })
    );
    const slow = server.json();
    await vi.waitFor(() => expect(db.read).toHaveBeenCalledTimes(1));

    db.save.mockReturnValue(saved({ primary: '#445566' }));
    expect((await server.patch({ primary: '#445566' })).status).toBe(200);

    // A request after the save reads for itself instead of sharing the old read.
    db.read.mockReturnValueOnce(saved({ primary: '#445566' }));
    expect(await (await server.json()).json()).toEqual({ theme: { primary: '#445566' } });

    answerOld(saved({ primary: '#112233' }));
    await slow;
    db.read.mockImplementation(never);
    expect(await cssInTime(server)).toBe(themeCss({ primary: '#445566' }));
  });
});
