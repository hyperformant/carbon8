import type { SecurityEventSeries } from '@shared/security-events';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSecurityEvents } from '@/hooks/api/useSecurityEvents';

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useSecurityEvents', () => {
  it('reads the last hour of security signals from the admin endpoint', async () => {
    const series = { minutes: ['2026-12-23T10:00:00.000Z'], counts: {} } as SecurityEventSeries;
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(series), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useSecurityEvents(), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(series));
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain('/api/v1/admin/security-events');
  });

  it('a non-admin 403 surfaces as an error after one request, no retries', async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useSecurityEvents(), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
