import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/components/auth/AuthProvider';
import { apiJson } from '@/lib/api';

/** An invitation to the signed-in user's email (GET /api/v1/invitations). */
export interface Invitation {
  id: string;
  role: 'ADMIN' | 'MEMBER';
  expiresAt: string;
  organizationName: string;
}

export interface InvitationsResponse {
  invitations: Invitation[];
  /** True when the user must verify their email before claiming invitations. */
  verifyEmail: boolean;
}

export const invitationsQueryKey = ['invitations'] as const;

/** The signed-in user's pending invitations, with accept and decline. */
export function useInvitations() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: [...invitationsQueryKey, user?.id],
    queryFn: () =>
      apiJson<InvitationsResponse>('/api/v1/invitations', {}, 'Failed to fetch invitations'),
    enabled: !!user,
  });

  const respond = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'accept' | 'decline' }) =>
      apiJson<unknown>(
        `/api/v1/invitations/${id}/${action}`,
        { method: 'POST' },
        `Failed to ${action} invitation`
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: invitationsQueryKey });
      queryClient.invalidateQueries({ queryKey: ['organizations'] });
    },
  });

  return {
    invitations: query.data?.invitations ?? [],
    verifyEmail: query.data?.verifyEmail ?? false,
    isLoadingError: query.isLoadingError,
    respond,
  };
}
