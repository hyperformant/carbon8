import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiJson } from '@/lib/api';

export type MemberRole = 'OWNER' | 'ADMIN' | 'MEMBER';

export type Member = {
  id: string;
  role: MemberRole;
  createdAt: string;
  user: {
    id: string;
    email: string;
    name?: string;
    avatar?: string;
  } | null;
};

/** A pending invitation, listed only to the organization's owners and admins. */
export type PendingInvitation = {
  id: string;
  email: string;
  role: 'ADMIN' | 'MEMBER';
  expiresAt: string;
};

async function fetchMembers(
  orgId: string
): Promise<{ members: Member[]; invitations: PendingInvitation[] }> {
  return apiJson<{ members: Member[]; invitations: PendingInvitation[] }>(
    `/api/v1/organizations/${orgId}/members`,
    {},
    'Failed to fetch members'
  );
}

// The server answers the same whether or not the email has an account.
async function addMember(orgId: string, email: string, role: 'ADMIN' | 'MEMBER'): Promise<void> {
  await apiJson<{ invited: true }>(
    `/api/v1/organizations/${orgId}/members`,
    { method: 'POST', body: { email, role } },
    'Failed to send the invitation'
  );
}

async function updateMemberRole(orgId: string, userId: string, role: MemberRole): Promise<void> {
  await apiJson<void>(
    `/api/v1/organizations/${orgId}/members/${userId}`,
    { method: 'PATCH', body: { role } },
    'Failed to update role'
  );
}

async function removeMember(orgId: string, userId: string): Promise<void> {
  await apiJson<void>(
    `/api/v1/organizations/${orgId}/members/${userId}`,
    { method: 'DELETE' },
    'Failed to remove member'
  );
}

async function cancelInvitation(orgId: string, invitationId: string): Promise<void> {
  await apiJson<void>(
    `/api/v1/organizations/${orgId}/invitations/${invitationId}`,
    { method: 'DELETE' },
    'Failed to cancel the invitation'
  );
}

export function useOrganizationMembers(orgId: string | undefined) {
  const queryClient = useQueryClient();
  const queryKey = ['organization-members', orgId];

  const membersQuery = useQuery({
    queryKey,
    queryFn: () => {
      if (!orgId) throw new Error('Organization ID is required');
      return fetchMembers(orgId);
    },
    enabled: !!orgId,
  });

  const addMemberMutation = useMutation({
    mutationFn: ({ email, role }: { email: string; role: 'ADMIN' | 'MEMBER' }) => {
      if (!orgId) throw new Error('Organization ID is required');
      return addMember(orgId, email, role);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const updateRoleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: MemberRole }) => {
      if (!orgId) throw new Error('Organization ID is required');
      return updateMemberRole(orgId, userId, role);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) => {
      if (!orgId) throw new Error('Organization ID is required');
      return removeMember(orgId, userId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  const cancelInvitationMutation = useMutation({
    mutationFn: (invitationId: string) => {
      if (!orgId) throw new Error('Organization ID is required');
      return cancelInvitation(orgId, invitationId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });

  return {
    members: membersQuery.data?.members ?? [],
    invitations: membersQuery.data?.invitations ?? [],
    isLoading: membersQuery.isLoading,
    // Only without a list: a failed refresh keeps the loaded one.
    error: membersQuery.isLoadingError ? membersQuery.error : null,
    refetch: membersQuery.refetch,
    addMember: addMemberMutation,
    updateRole: updateRoleMutation,
    removeMember: removeMemberMutation,
    cancelInvitation: cancelInvitationMutation,
  };
}
