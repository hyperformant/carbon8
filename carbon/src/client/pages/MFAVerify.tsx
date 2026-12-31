import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { AuthCardLayout, AuthLinkButton } from '../components/auth/AuthCardLayout';
import { syncAdminCookie, useAuth } from '../components/auth/AuthProvider';
import { TwoFactorCodeForm } from '../components/auth/TwoFactorCodeForm';
import { Button } from '../components/ui/button';
import { getSafeRedirect, leavesTheApp, performRedirect } from '../lib/safe-redirect';

/**
 * Second step of a password sign-in for an account with two-factor on: the
 * password was right, and the server holds a short-lived challenge until a
 * code from the authenticator (or a backup code) arrives.
 */
export default function MFAVerify() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { pendingMfaChallenge, mfa, clearMfaChallenge, signOut } = useAuth();

  const handleVerify = async (code: string, kind: 'totp' | 'backup') => {
    const user = await mfa.verify(code, kind);
    // A fresh super-admin session needs its ForwardAuth cookie before any
    // admin panel (the ForwardAuth bounce reaches here through /login).
    const minted = await syncAdminCookie(user?.role === 'super_admin');
    const target = getSafeRedirect(searchParams.get('redirect'));
    performRedirect(leavesTheApp(target) && !minted ? '/dashboard' : target, navigate);
  };

  const handleCancel = async () => {
    clearMfaChallenge();
    await signOut().catch(() => undefined);
    navigate('/login');
  };

  if (!pendingMfaChallenge) {
    return (
      <AuthCardLayout
        title={t('auth.mfa.expiredTitle')}
        description={t('auth.mfa.expiredDescription')}
      >
        <AuthLinkButton to="/login">{t('auth.signIn')}</AuthLinkButton>
      </AuthCardLayout>
    );
  }

  return (
    <AuthCardLayout title={t('auth.mfa.title')} description={t('auth.mfa.description')}>
      <TwoFactorCodeForm onSubmit={handleVerify} autoFocus>
        <Button type="button" variant="ghost" onClick={handleCancel} className="w-full">
          {t('auth.mfa.cancel')}
        </Button>
      </TwoFactorCodeForm>
    </AuthCardLayout>
  );
}
