import { IconLoader2 as Loader2 } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { ContentPanel } from '@/components/ContentPanel';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { useOrganizations } from '@/hooks/useOrganizations';

/**
 * The whole page for an organization route without its organization: loading, failed, or not
 * one of the user's. `title` is the page's own, for while the organization loads.
 */
export function OrganizationNotFound({ title }: { title?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { isLoading, error } = useOrganizations();

  if (isLoading) {
    return (
      <>
        <PageHeader title={title ?? t('common.loading')} />
        <ContentPanel variant="default" className="flex items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </ContentPanel>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t(error ? 'common.notLoaded' : 'orgSettings.notFoundTitle')} />
      <ContentPanel variant="default">
        <p className="text-muted-foreground">{error ?? t('orgSettings.notFound')}</p>
        <Button onClick={() => navigate('/dashboard')}>{t('orgSettings.toDashboard')}</Button>
      </ContentPanel>
    </>
  );
}
