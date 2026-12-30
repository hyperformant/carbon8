import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { AuthCardLayout, AuthLinkButton } from '@/components/auth/AuthCardLayout';
import { useAuth } from '@/components/auth/AuthProvider';
import { PageSpinner } from '@/components/PageSpinner';
import { passkeysSupported } from '@/lib/passkeys';

/**
 * The admin pages, or for a super admin with no second factor yet a page that says why they
 * are closed and links to the setup. Display only: the server refuses every admin request of
 * such a session. An account that has a factor passes, and is asked for it by `stepUp`.
 */
export function TwoFactorGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  const { hasMfaEnabled, isAal2, passkeys } = useAuth();
  const [hasPasskey, setHasPasskey] = useState<boolean | null>(null);
  const known = hasMfaEnabled || isAal2;

  // biome-ignore lint/correctness/useExhaustiveDependencies: passkeys is rebuilt each render
  useEffect(() => {
    if (known) return;
    passkeys.list().then(
      (keys) => setHasPasskey(passkeysSupported() && keys.length > 0),
      () => setHasPasskey(false)
    );
  }, [known]);

  if (known || hasPasskey) return <>{children}</>;
  if (hasPasskey === null) return <PageSpinner />;

  return (
    <AuthCardLayout
      title={t('admin.twoFactorGate.title')}
      description={t('admin.twoFactorGate.description')}
    >
      <AuthLinkButton
        to={`/settings/security?redirect=${encodeURIComponent(`${pathname}${search}`)}`}
      >
        {t('admin.twoFactorGate.setUp')}
      </AuthLinkButton>
      <p className="text-center text-sm">
        <Link to="/dashboard" className="relative tap-area">
          {t('admin.twoFactorGate.back')}
        </Link>
      </p>
    </AuthCardLayout>
  );
}
