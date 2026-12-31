import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { queryChain } from '../../../_helpers/drizzle-mock';
import type { HonoVariables } from '@server/types';

// Deleting an account or an organization cancels its subscriptions through
// whichever billing provider is active, so nobody is billed for something that
// is gone, on Stripe, Paddle and Polar alike.

const { selectResults, deleteMock, provider, getBillingProviderMock } = vi.hoisted(() => {
  const provider = {
    type: 'paddle' as string,
    isConfigured: vi.fn(() => true),
    cancelActiveSubscriptions: vi.fn(async (_customerId: string) => undefined),
  };
  return {
    // adminDb.select() results, in the order the handler reads them.
    selectResults: [] as unknown[][],
    deleteMock: vi.fn(async () => undefined),
    provider,
    getBillingProviderMock: vi.fn(() => provider),
  };
});

vi.mock('@server/db/client', () => {
  const adminDb = {
    select: () => queryChain(() => selectResults.shift() ?? []),
    delete: () => queryChain(deleteMock),
    transaction: (run: (tx: unknown) => unknown) => run(adminDb),
  };
  return { adminDb, withUserDb: (_id: string, run: (tx: unknown) => unknown) => run(adminDb) };
});
vi.mock('@server/billing', () => ({ getBillingProvider: getBillingProviderMock }));
// The route sits behind the aal2 gate; the MFA setting is not under test here.
vi.mock('@server/lib/mfa-settings', () => ({ isMfaGloballyEnabled: async () => false }));
vi.mock('@server/lib/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@server/lib/email', () => ({ sendEmail: vi.fn() }));

const { createNotificationSchema, updateNotificationSchema, v1Routes } = await import(
  '@server/routes/v1/index'
);

const USER_ID = '00000000-0000-4000-8000-000000000001';
const ORG_ID = '00000000-0000-4000-8000-000000000002';

function app(sessionCreatedAt = new Date()) {
  const hono = new Hono<{ Variables: HonoVariables }>();
  hono.use('*', async (c, next) => {
    // biome-ignore lint/suspicious/noExplicitAny: minimal injected user
    c.set('user', { id: USER_ID, email: 'u@example.test', role: null } as any);
    // A session signed in just now: deleting needs a fresh one.
    // biome-ignore lint/suspicious/noExplicitAny: minimal injected session
    c.set('session', { createdAt: sessionCreatedAt } as any);
    await next();
  });
  hono.route('/api/v1', v1Routes);
  return hono;
}

/** The user belongs to no organization and has a personal customer `ctm_1`. */
function seedCustomer(providerCustomerId: string | null) {
  selectResults.length = 0;
  selectResults.push([], providerCustomerId ? [{ stripeCustomerId: providerCustomerId }] : []);
}

beforeEach(() => {
  provider.isConfigured.mockReset().mockReturnValue(true);
  provider.cancelActiveSubscriptions.mockReset().mockResolvedValue(undefined);
  getBillingProviderMock.mockClear();
  deleteMock.mockClear();
});

describe('DELETE /api/v1/me cancels billing through the active provider', () => {
  for (const type of ['stripe', 'paddle', 'polar']) {
    it(`cancels the personal customer's subscriptions with ${type}, then deletes the user`, async () => {
      provider.type = type;
      seedCustomer('ctm_1');

      const res = await app().request('/api/v1/me', { method: 'DELETE' });

      expect(res.status).toBe(200);
      expect(provider.cancelActiveSubscriptions).toHaveBeenCalledExactlyOnceWith('ctm_1');
      expect(deleteMock).toHaveBeenCalledTimes(1);
    });
  }

  it('cancels nothing when the provider is not configured, and still deletes', async () => {
    provider.isConfigured.mockReturnValue(false);
    seedCustomer('ctm_1');

    const res = await app().request('/api/v1/me', { method: 'DELETE' });

    expect(res.status).toBe(200);
    expect(provider.cancelActiveSubscriptions).not.toHaveBeenCalled();
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });

  it('asks no provider when the user has no customer record', async () => {
    seedCustomer(null);

    const res = await app().request('/api/v1/me', { method: 'DELETE' });

    expect(res.status).toBe(200);
    expect(getBillingProviderMock).not.toHaveBeenCalled();
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });

  it('still deletes the account when the provider refuses the cancel', async () => {
    provider.cancelActiveSubscriptions.mockRejectedValue(new Error('provider down'));
    seedCustomer('ctm_1');

    const res = await app().request('/api/v1/me', { method: 'DELETE' });

    expect(res.status).toBe(200);
    expect(deleteMock).toHaveBeenCalledTimes(1);
  });
});

describe('DELETE /api/v1/me and the organizations of the user', () => {
  const remove = () => app().request('/api/v1/me', { method: 'DELETE' });
  const membership = { organizationId: ORG_ID, role: 'OWNER', name: 'Acme' };

  it('refuses the only owner of a shared organization, and touches nothing', async () => {
    selectResults.length = 0;
    selectResults.push([membership], [{ role: 'OWNER' }, { role: 'ADMIN' }]);
    const res = await remove();
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('the only owner of "Acme"');
    expect(provider.cancelActiveSubscriptions).not.toHaveBeenCalled();
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it('cancels the subscription of an organization that goes with the account', async () => {
    selectResults.length = 0;
    selectResults.push([membership], [{ role: 'OWNER' }], [{ stripeCustomerId: 'cus_org' }]);
    expect((await remove()).status).toBe(200);
    expect(provider.cancelActiveSubscriptions).toHaveBeenCalledExactlyOnceWith('cus_org');
  });
});

describe('DELETE /api/v1/organizations/:orgId cancels its subscription first', () => {
  const remove = () => app().request(`/api/v1/organizations/${ORG_ID}`, { method: 'DELETE' });
  /** The caller owns ORG_ID and one more organization. */
  function seedOrganization(customers: unknown[]) {
    selectResults.length = 0;
    selectResults.push([{ role: 'OWNER' }], [{ value: 2 }], customers);
  }

  it('cancels at the provider, then deletes', async () => {
    seedOrganization([{ stripeCustomerId: 'cus_org' }]);
    expect((await remove()).status).toBe(200);
    expect(provider.cancelActiveSubscriptions).toHaveBeenCalledExactlyOnceWith('cus_org');
    expect(deleteMock).toHaveBeenCalled();
  });

  it('deletes nothing when the provider refuses: the customer record is the only trace', async () => {
    provider.cancelActiveSubscriptions.mockRejectedValue(new Error('provider down'));
    seedOrganization([{ stripeCustomerId: 'cus_org' }]);
    const res = await remove();
    expect(res.status).toBe(502);
    expect((await res.json()).error).toContain('was not deleted');
    expect(deleteMock).not.toHaveBeenCalled();
  });

  it('asks no provider for an organization that never paid', async () => {
    seedOrganization([]);
    expect((await remove()).status).toBe(200);
    expect(getBillingProviderMock).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/v1/admin/notifications/:id', () => {
  it('reads only the fields the request carries: a switch does not reset the rest', () => {
    expect(updateNotificationSchema.parse({ isActive: false })).toEqual({ isActive: false });
    expect(createNotificationSchema.parse({ title: 'Hi' })).toEqual({
      title: 'Hi',
      type: 'info',
      visibility: 'all',
      dismissible: true,
      isActive: true,
    });
  });
});

describe('DELETE /api/v1/me needs a fresh session', () => {
  it('answers 403 reauth_required to a session older than 10 minutes, and deletes nothing', async () => {
    seedCustomer(null);
    deleteMock.mockClear();
    const res = await app(new Date(Date.now() - 11 * 60_000)).request('/api/v1/me', {
      method: 'DELETE',
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'reauth_required' });
    expect(deleteMock).not.toHaveBeenCalled();
  });
});
