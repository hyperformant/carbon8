import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useInvitations } from '@/hooks/api';

/** The signed-in user's organization invitations, to accept or decline. Renders nothing when there are none. */
export function PendingInvitations() {
  const { t } = useTranslation();
  const { invitations, verifyEmail, respond } = useInvitations();

  if (invitations.length === 0 && !verifyEmail) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('invitations.title')}</CardTitle>
        <CardDescription>
          {verifyEmail ? t('invitations.verifyEmail') : t('invitations.description')}
        </CardDescription>
      </CardHeader>
      {invitations.length > 0 && (
        <CardContent className="space-y-3">
          {invitations.map((invitation) => (
            <div
              key={invitation.id}
              className="flex items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div className="flex items-center gap-2">
                <p className="font-medium">{invitation.organizationName}</p>
                <Badge variant="outline">{invitation.role}</Badge>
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
