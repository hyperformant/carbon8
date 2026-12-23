import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queryChain } from '../../_helpers/drizzle-mock';

const { selectMock, warnMock } = vi.hoisted(() => ({
  selectMock: vi.fn(),
  warnMock: vi.fn(),
}));

// adminDb.select().from(appSettings).where(key = 'api_docs_enabled').limit(1)
vi.mock('@server/db/client', () => ({
  adminDb: { select: () => queryChain(selectMock) },
}));

vi.mock('@server/lib/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: warnMock, debug: vi.fn() },
}));

const { isApiDocsEnabled, __resetDocsSettingsCache } = await import('@server/lib/docs-settings');

beforeEach(() => {
  __resetDocsSettingsCache();
  selectMock.mockReset();
  warnMock.mockReset();
});

describe('isApiDocsEnabled', () => {
  it('returns true when the setting is { enabled: true }', async () => {
    selectMock.mockResolvedValueOnce([{ value: { enabled: true } }]);
    expect(await isApiDocsEnabled()).toBe(true);
  });

  it('returns false when the setting is { enabled: false }', async () => {
    selectMock.mockResolvedValueOnce([{ value: { enabled: false } }]);
    expect(await isApiDocsEnabled()).toBe(false);
  });

  it('with no row (no admin has set it): on outside production', async () => {
    selectMock.mockResolvedValueOnce([]);
    expect(await isApiDocsEnabled()).toBe(true);
  });

  it('with no row in production: off', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      selectMock.mockResolvedValueOnce([]);
      expect(await isApiDocsEnabled()).toBe(false);
      __resetDocsSettingsCache();
      selectMock.mockResolvedValueOnce([{ value: {} }]);
      expect(await isApiDocsEnabled()).toBe(false);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('caches within the TTL — a second call issues no query', async () => {
    selectMock.mockResolvedValueOnce([{ value: { enabled: false } }]);
    expect(await isApiDocsEnabled()).toBe(false);
    expect(await isApiDocsEnabled()).toBe(false);
    expect(selectMock).toHaveBeenCalledTimes(1);
  });

  it('__resetDocsSettingsCache forces a re-query', async () => {
    selectMock.mockResolvedValueOnce([{ value: { enabled: true } }]);
    expect(await isApiDocsEnabled()).toBe(true);
    __resetDocsSettingsCache();
    selectMock.mockResolvedValueOnce([{ value: { enabled: false } }]);
    expect(await isApiDocsEnabled()).toBe(false);
    expect(selectMock).toHaveBeenCalledTimes(2);
  });

  it('fails closed and warns when the read throws, even after an enabled read', async () => {
    selectMock.mockResolvedValueOnce([{ value: { enabled: true } }]);
    expect(await isApiDocsEnabled()).toBe(true);
    selectMock.mockRejectedValueOnce(new Error('db down'));
    vi.useFakeTimers({ now: Date.now() + 31_000 });
    try {
      expect(await isApiDocsEnabled()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
    expect(warnMock).toHaveBeenCalledTimes(1);
  });
});
