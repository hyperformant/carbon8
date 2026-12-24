import { IconFingerprint as Fingerprint } from '@tabler/icons-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormError } from '@/components/auth/FormError';
import { Button } from '@/components/ui/button';
import { authErrorKey } from '@/lib/auth-errors';
import { passkeysSupported } from '@/lib/passkeys';

/** Uses a passkey, or renders nothing in a browser without them. `onUse` throws on failure. */
export function PasskeyButton({
  onUse,
  label,
  disabled,
}: {
  onUse: () => Promise<void>;
  label: string;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!passkeysSupported()) return null;

  const use = async () => {
    setBusy(true);
    setError('');
    try {
      await onUse();
    } catch (err) {
      setError(t(authErrorKey(err, 'auth.errors.passkeyFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {error && <FormError>{error}</FormError>}
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={use}
        disabled={busy || disabled}
      >
        <Fingerprint className="size-4" aria-hidden="true" />
        {label}
      </Button>
    </div>
  );
}
