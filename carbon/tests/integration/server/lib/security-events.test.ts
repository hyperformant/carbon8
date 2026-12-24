import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@server/lib/rate-limiter', () => ({ sharedRedis: () => null }));
vi.mock('@server/lib/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@server/lib/email', () => ({ isEmailConfigured: () => true, sendEmail: vi.fn() }));
vi.mock('@server/db/client', () => ({ adminDb: {}, pool: {} }));

const { __resetSecurityEvents, readSecurityEvents, recordSecurityEvent } = await import(
  '@server/lib/security-events'
);
const { runSecurityAlertCheck } = await import('@server/jobs/security-alert-email');

const NOW = Date.UTC(2026, 11, 22, 12, 30, 15);

beforeEach(() => __resetSecurityEvents());

describe('security events (in-process counts)', () => {
  it('counts per kind per minute; the last entry is the running minute', async () => {
    recordSecurityEvent('failed_login', NOW - 60_000);
    recordSecurityEvent('failed_login', NOW - 60_000);
    recordSecurityEvent('rate_limited', NOW);
    const series = await readSecurityEvents(2, NOW);
    expect(series.minutes).toHaveLength(3);
    expect(series.minutes[2]).toBe('2026-12-22T12:30:00.000Z');
    expect(series.counts.failed_login).toEqual([0, 2, 0]);
    expect(series.counts.rate_limited).toEqual([0, 0, 1]);
    expect(series.counts.forbidden).toEqual([0, 0, 0]);
  });
});

describe('runSecurityAlertCheck', () => {
  const deps = (over: Partial<Parameters<typeof runSecurityAlertCheck>[1]> = {}) => ({
    threshold: 10,
    emailConfigured: () => true,
    readEvents: () => readSecurityEvents(1, NOW),
    withTryLock: async <T>(fn: () => Promise<T>) => fn(),
    readLastEmailedAt: async () => null,
    writeLastEmailedAt: vi.fn(async () => {}),
    listRecipients: async () => ['admin@example.test'],
    send: vi.fn(async () => {}),
    ...over,
  });

  it('emails once the last whole minute reaches the threshold', async () => {
    for (let i = 0; i < 6; i++) recordSecurityEvent('failed_login', NOW - 60_000);
    for (let i = 0; i < 4; i++) recordSecurityEvent('rate_limited', NOW - 60_000);
    const d = deps();
    expect(await runSecurityAlertCheck(new Date(NOW), d)).toBe('sent');
    expect(d.send).toHaveBeenCalledWith(['admin@example.test'], expect.objectContaining({ subject: 'Unusual sign-in activity' }));
    expect(d.writeLastEmailedAt).toHaveBeenCalledWith(new Date(NOW).toISOString());
  });

  it('stays quiet under the threshold, within an hour of the last email, or when off', async () => {
    for (let i = 0; i < 9; i++) recordSecurityEvent('failed_login', NOW - 60_000);
    expect(await runSecurityAlertCheck(new Date(NOW), deps())).toBe('quiet');
    recordSecurityEvent('failed_login', NOW - 60_000);
    const recent = new Date(NOW - 30 * 60_000).toISOString();
    expect(
      await runSecurityAlertCheck(new Date(NOW), deps({ readLastEmailedAt: async () => recent }))
    ).toBe('recently-sent');
    expect(await runSecurityAlertCheck(new Date(NOW), deps({ threshold: 0 }))).toBe('off');
  });
});
