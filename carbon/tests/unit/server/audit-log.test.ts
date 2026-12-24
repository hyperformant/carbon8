import { describe, expect, it, vi } from 'vitest';

/**
 * The audit log's pure parts: the new-device rule behind the sign-in alert,
 * the metadata scrub, the request IP and agent, and the alert email copy.
 */

vi.mock('@server/db/client', () => ({ adminDb: {} }));
vi.mock('@server/lib/env', () => ({ env: { TRUSTED_PROXY_HOPS: 1, NODE_ENV: 'test' } }));

const {
  isNewDevice,
  recordAuditEvent,
  recordPasswordAccepted,
  recordSignInEvent,
  requestInfo,
  scrubMetadata,
} = await import('@server/lib/audit-log');
const { accountAlertEmail } = await import('@server/emails/templates');

const phone = { ip: '203.0.113.1', userAgent: 'Phone' };
const laptop = { ip: '198.51.100.2', userAgent: 'Laptop' };

// adminDb is an empty object here, so every database call throws.
describe('a failed event write', () => {
  it('never reaches the request', async () => {
    await expect(recordAuditEvent({ type: 'sign_in' })).resolves.toBeUndefined();
    await expect(recordSignInEvent('u1', phone, '/sign-in/email')).resolves.toBeUndefined();
    await expect(recordPasswordAccepted('a@example.test', phone)).resolves.toBeUndefined();
  });
});

describe('isNewDevice', () => {
  it('is false for the first sign-in ever: nothing to compare with', () => {
    expect(isNewDevice(phone, [])).toBe(false);
  });

  it('is false when a recent sign-in had the same IP and user agent', () => {
    expect(isNewDevice(phone, [laptop, phone])).toBe(false);
  });

  it('is true for a new IP with a known agent, or a known IP with a new agent', () => {
    expect(isNewDevice({ ip: '192.0.2.9', userAgent: 'Phone' }, [phone])).toBe(true);
    expect(isNewDevice({ ip: phone.ip, userAgent: 'Other' }, [phone])).toBe(true);
  });
});

describe('scrubMetadata', () => {
  it('drops credential-like keys and non-primitive values, and caps strings', () => {
    expect(
      scrubMetadata({
        password: 'x',
        currentPassword: 'x',
        token: 'x',
        totpSecret: 'x',
        otp: 'x',
        code: 'x',
        backupCodes: 'x',
        apiKey: 'x',
        cookie: 'x',
        nested: { a: 1 },
        list: [1],
        email: 'a@example.test',
        count: 3,
        ok: true,
        none: null,
        long: 'y'.repeat(600),
      })
    ).toEqual({ email: 'a@example.test', count: 3, ok: true, none: null, long: 'y'.repeat(500) });
  });
});

describe('requestInfo', () => {
  it('reads the trusted-proxy client IP and the user agent', () => {
    const headers = new Headers({ 'x-forwarded-for': '203.0.113.5', 'user-agent': 'UA' });
    expect(requestInfo(headers)).toEqual({ ip: '203.0.113.5', userAgent: 'UA' });
  });

  it('gives null for what a request does not carry', () => {
    expect(requestInfo(new Headers())).toEqual({ ip: null, userAgent: null });
    expect(requestInfo(undefined)).toEqual({ ip: null, userAgent: null });
  });
});

describe('accountAlertEmail', () => {
  it('says what happened, when, from where, and what to do, escaped and without em dashes', () => {
    for (const kind of [
      'password changed',
      'two-factor disabled',
      'passkey added',
      'passkey removed',
      'new sign-in',
      'password used',
    ] as const) {
      const { subject, html } = accountAlertEmail(kind, {
        when: new Date('2026-12-23T10:00:00Z'),
        ip: '203.0.113.5',
        userAgent: '<script>x</script>',
      });
      expect(subject.length).toBeGreaterThan(0);
      expect(html).toContain('Wed, 23 Dec 2026 10:00:00 GMT');
      expect(html).toContain('203.0.113.5');
      expect(html).toMatch(/If this wasn(&#39;|&#x27;|')t you/);
      expect(html).not.toContain('<script>');
      expect(`${subject}${html}`).not.toContain('\u2014');
    }
  });
});
