import { IconEye as Eye } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from './auth/AuthProvider';
import { StripRow } from './StripRow';
import { Button } from './ui/button';

/** Whose account this is. Black or white, not a status color like the notifications below it. */
export function ImpersonationBanner() {
  const { t } = useTranslation();
  const { isImpersonating, impersonationTarget, stopImpersonating } = useAuth();

  if (!isImpersonating || !impersonationTarget) return null;

  return (
    <StripRow
      icon={Eye}
      className="panel-contrast"
      buttons={
        <Button variant="ghost" size="sm" className="h-7" onClick={stopImpersonating}>
          {t('admin.stopImpersonating')}
        </Button>
      }
    >
      {/* The whole address, however long: it says whose account this is. */}
      <p className="min-w-0 flex-1 font-medium wrap-anywhere">
        {t('admin.impersonating', { email: impersonationTarget.email })}
      </p>
    </StripRow>
  );
}
