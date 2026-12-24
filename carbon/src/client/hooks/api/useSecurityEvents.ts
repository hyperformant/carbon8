import type { SecurityEventSeries } from '@shared/security-events';
import { useQuery } from '@tanstack/react-query';
import { apiJson } from '@/lib/api';

export const securityEventsQueryKey = ['admin', 'security-events'] as const;

/** Per-minute wrong passwords, 429s, 401s and 403s, last hour (super admins only). */
export function useSecurityEvents() {
  return useQuery({
    queryKey: securityEventsQueryKey,
    queryFn: () => apiJson<SecurityEventSeries>('/api/v1/admin/security-events'),
    refetchInterval: 60_000,
    retry: false,
  });
}
