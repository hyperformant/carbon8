import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useInvitations } from '@/hooks/api';

/**
 * The signed-in user's organization invitations, to accept or decline. Renders nothing when
 * there are none, and says so when they could not be loaded.
 */
export function PendingInvitations() {
  const { t } = useTranslation();
  const { invitations, verifyEmail, isLoadingError, respond } = useInvitations();

  if (invitations.length === 0 && !verifyEmail && !isLoadingError) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('invitations.title')}</CardTitle>
        <CardDescription className={isLoadingError ? 'text-destructive' : undefined}>
          {t(
            isLoadingError
              ? 'invitations.loadFailed'
              : verifyEmail
                ? 'invitations.verifyEmail'
                : 'invitations.description'
          )}
        </CardDescription>
      </CardHeader>
      {invitations.length > 0 && (
        <CardContent className="space-y-3">
          {invitations.map((invitation) => (
            <div
              key={invitation.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-x-2 gap-y-1">
                <p className="min-w-0 font-medium">{invitation.organizationName}</p>
                <Badge variant="outline">{t(`dashboard.roles.${invitation.role}`)}</Badge>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={respond.isPending}
                  onClick={() => respond.mutate({ id: invitation.id, action: 'accept' })}
                >
                  {t('invitations.accept')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={respond.isPending}
                  onClick={() => respond.mutate({ id: invitation.id, action: 'decline' })}
                >
                  {t('invitations.decline')}
                </Button>
              </div>
            </div>
          ))}
          {respond.error && (
            <p className="text-sm text-destructive">
              {respond.error instanceof Error ? respond.error.message : t('invitations.failed')}
            </p>
          )}
        </CardContent>
      )}
    </Card>
  );
}
