import {
  IconShieldCheck as ShieldCheck,
  IconShieldOff as ShieldOff,
  IconDeviceMobile as Smartphone,
} from '@tabler/icons-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { useAuth } from '@/components/auth/AuthProvider';
import { FormError } from '@/components/auth/FormError';
import { PasskeySettings } from '@/components/auth/PasskeySettings';
import { TwoFactorCodeForm } from '@/components/auth/TwoFactorCodeForm';
import { PageHeader } from '@/components/PageHeader';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { authErrorKey } from '@/lib/auth-errors';
import { getSafeRedirect, performRedirect } from '@/lib/safe-redirect';
import { ContentPanel } from '../../components/ContentPanel';

/** The base32 secret inside an otpauth:// URI, for typing in by hand. */
function totpSecret(totpURI: string): string {
  try {
    return new URL(totpURI).searchParams.get('secret') ?? '';
  } catch {
    return '';
  }
}

type Setup = { totpURI: string; backupCodes: string[] };

/**
 * Two-factor settings. Enrolling: (password, if the account has one) →
 * scan the QR code and keep the backup codes → confirm with a code from the
 * app. Turning it off needs a session that passed a code (the provider asks
 * for one when the server says so) and, for a password account, the password.
 * `?redirect=` is the page that needed a second factor: it opens once there is one.
 */
export default function Security() {
  const { t } = useTranslation();
  const { mfa, hasMfaEnabled, mfaRequired, isSuperAdmin } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // 'enable' | 'disable' while the confirm dialog (password and/or warning) is open
  const [confirming, setConfirming] = useState<'enable' | 'disable' | null>(null);
  const [password, setPassword] = useState('');
  const [setup, setSetup] = useState<Setup | null>(null);

  const setupRequired = searchParams.get('setup') === 'required';
  const returnTo = searchParams.get('redirect');
  const goBack = () => {
    if (returnTo) performRedirect(getSafeRedirect(returnTo), navigate);
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once; mfa is rebuilt each render
  useEffect(() => {
    mfa
      .hasPassword()
      .then(setHasPassword)
      .catch(() => setHasPassword(true));
  }, []);

  const closeConfirm = () => {
    setConfirming(null);
    setPassword('');
  };

  const startEnrollment = async (pw?: string) => {
    setBusy(true);
    setError('');
    try {
      setSetup(await mfa.enroll(pw));
      closeConfirm();
    } catch (err) {
      setError(t(authErrorKey(err, 'security.enrollFailed')));
    } finally {
      setBusy(false);
    }
  };

  const disable = async (pw?: string) => {
    setBusy(true);
    setError('');
    try {
      await mfa.disable(pw);
      closeConfirm();
    } catch (err) {
      setError(t(authErrorKey(err, 'security.disableFailed')));
    } finally {
      setBusy(false);
    }
  };

  const onToggle = (checked: boolean) => {
    setError('');
    if (checked) {
      if (hasPassword) setConfirming('enable');
      else startEnrollment();
    } else {
      setConfirming('disable');
    }
  };

  const onConfirm = () => {
    const pw = hasPassword ? password : undefined;
    if (confirming === 'enable') startEnrollment(pw);
    else disable(pw);
  };

  const confirmEnrollment = async (code: string) => {
    await mfa.confirmEnrollment(code);
    setSetup(null);
    goBack();
  };

  return (
    <>
      <PageHeader title={t('security.title')} description={t('security.description')} />

      <ContentPanel variant="narrow">
        {setupRequired && !hasMfaEnabled && (
          <Alert variant="warning" role="status">
            <ShieldOff />
            <AlertTitle>{t('security.mfaRequired')}</AlertTitle>
            <AlertDescription>
              {t(
                isSuperAdmin
                  ? 'security.mfaRequiredAdminDescription'
                  : 'security.mfaRequiredDescription'
              )}
            </AlertDescription>
          </Alert>
        )}

        {error && !confirming && !setup && <FormError>{error}</FormError>}

        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 flex-1 basis-48 space-y-1">
                <CardTitle className="flex items-center gap-2">
                  <Smartphone className="size-5" />
                  {t('security.twoFactor')}
                </CardTitle>
                <CardDescription>{t('security.twoFactorDescription')}</CardDescription>
              </div>
              {hasPassword !== null && (
                <Switch
                  aria-label={t('security.twoFactor')}
                  checked={hasMfaEnabled}
                  disabled={busy}
                  onCheckedChange={onToggle}
                />
              )}
            </div>
          </CardHeader>
          {(hasMfaEnabled || mfaRequired) && (
            <CardContent className="space-y-4">
              {hasMfaEnabled && (
                <Alert variant="success" role="status">
                  <ShieldCheck />
                  <AlertTitle>{t('security.mfaEnabledDescription')}</AlertTitle>
                </Alert>
              )}
              {mfaRequired && (
                <p className="text-sm text-muted-foreground">{t('security.mfaRequiredByOrg')}</p>
              )}
            </CardContent>
          )}
        </Card>

        <PasskeySettings onAdded={goBack} />
      </ContentPanel>

      {/* Password (and, for turning it off, the warning) before enable/disable */}
      <Dialog open={confirming !== null} onOpenChange={(open) => !open && closeConfirm()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {confirming === 'disable' ? t('security.disableMfa') : t('security.setupMfa')}
            </DialogTitle>
            <DialogDescription>
              {confirming === 'disable'
                ? t('security.disableMfaDescription')
                : t('security.passwordPrompt')}
            </DialogDescription>
          </DialogHeader>

          {confirming === 'disable' && mfaRequired && (
            <Alert variant="warning">{t('security.disableMfaWarning')}</Alert>
          )}

          <form
            id="security-confirm"
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              onConfirm();
            }}
          >
            {hasPassword && (
              <>
                <Label htmlFor="security-password">{t('security.passwordLabel')}</Label>
                <Input
                  id="security-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoFocus
                />
              </>
            )}
            {error && <FormError>{error}</FormError>}
          </form>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" onClick={closeConfirm} disabled={busy}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              form="security-confirm"
              variant={confirming === 'disable' ? 'destructive' : 'default'}
              disabled={busy || (hasPassword === true && !password)}
            >
              {confirming === 'disable'
                ? busy
                  ? t('security.disabling')
                  : t('security.disable2fa')
                : busy
                  ? t('security.settingUp')
                  : t('common.continue')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Setup: QR code, manual secret, backup codes, then the first code */}
      <Dialog open={setup !== null} onOpenChange={(open) => !open && setSetup(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('security.setupMfa')}</DialogTitle>
            <DialogDescription>{t('security.setupMfaDescription')}</DialogDescription>
          </DialogHeader>

          {setup && (
            <div className="space-y-6">
              <div className="flex justify-center">
                <div className="p-4 bg-white rounded-lg">
                  <QRCodeSVG value={setup.totpURI} size={176} title={t('security.qrTitle')} />
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-sm text-muted-foreground text-center">
                  {t('security.cantScan')}
                </p>
                <code className="block rounded-md border p-2 text-center font-mono text-sm break-all">
                  {totpSecret(setup.totpURI)}
                </code>
              </div>

              {setup.backupCodes.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">{t('security.backupCodes')}</p>
                  <p className="text-sm text-muted-foreground">
                    {t('security.backupCodesDescription')}
                  </p>
                  <ul
                    aria-label={t('security.backupCodes')}
                    className="grid grid-cols-2 gap-1 rounded-md border p-3 font-mono text-sm"
                  >
                    {setup.backupCodes.map((code) => (
                      <li key={code}>{code}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-sm font-medium text-center">{t('security.enterCode')}</p>
                <TwoFactorCodeForm
                  onSubmit={(code) => confirmEnrollment(code)}
                  submitLabel={t('security.verifyAndEnable')}
                  allowBackupCode={false}
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
