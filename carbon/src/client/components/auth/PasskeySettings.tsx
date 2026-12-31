import { IconFingerprint as Fingerprint } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type PasskeyInfo, useAuth } from '@/components/auth/AuthProvider';
import { FormError } from '@/components/auth/FormError';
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
import { authErrorKey } from '@/lib/auth-errors';
import { passkeysSupported } from '@/lib/passkeys';

/** Settings, Security: list the account's passkeys, add a named one, remove one. */
export function PasskeySettings({ onAdded }: { onAdded?: () => void }) {
  const { t } = useTranslation();
  const { passkeys } = useAuth();
  const [keys, setKeys] = useState<PasskeyInfo[] | null>(null);
  const [name, setName] = useState('');
  const [removing, setRemoving] = useState<PasskeyInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const label = (key: PasskeyInfo) => key.name || t('security.passkeys.unnamed');

  /** Run a change (if any), then show the list the server has now. */
  const run = async (failed: string, change?: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await change?.();
      setKeys(await passkeys.list());
    } catch (err) {
      setError(t(authErrorKey(err, failed)));
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once; passkeys is rebuilt each render
  useEffect(() => {
    run('security.passkeys.loadFailed');
  }, []);

  const add = () =>
    run('security.passkeys.addFailed', async () => {
      await passkeys.add(name.trim());
      setName('');
      onAdded?.();
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Fingerprint className="size-5" aria-hidden="true" />
          {t('security.passkeys.title')}
        </CardTitle>
        <CardDescription>{t('security.passkeys.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <FormError>{error}</FormError>}

        {keys?.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('security.passkeys.empty')}</p>
        )}
        {keys && keys.length > 0 && (
          <ul aria-label={t('security.passkeys.title')} className="divide-y rounded-lg border">
            {keys.map((key) => (
              <li
                key={key.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-3"
              >
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-sm font-medium">{label(key)}</p>
                  {key.createdAt && (
                    <p className="text-sm text-muted-foreground">
                      {t('security.passkeys.added', {
                        date: new Date(key.createdAt).toLocaleDateString(),
                      })}
                    </p>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  aria-label={t('security.passkeys.removeNamed', { name: label(key) })}
                  onClick={() => setRemoving(key)}
                >
                  {t('common.remove')}
                </Button>
              </li>
            ))}
          </ul>
        )}

        {passkeysSupported() ? (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <Label htmlFor="passkey-name">{t('security.passkeys.nameLabel')}</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                id="passkey-name"
                className="flex-1 basis-32"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('security.passkeys.namePlaceholder')}
                maxLength={100}
                required
              />
              <Button type="submit" className="h-auto min-h-9" disabled={busy || !name.trim()}>
                {t('security.passkeys.add')}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">{t('security.passkeys.unsupported')}</p>
        )}
      </CardContent>

      <Dialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('security.passkeys.removeTitle')}</DialogTitle>
            <DialogDescription>
              {t('security.passkeys.removeDescription', { name: removing ? label(removing) : '' })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const id = removing?.id;
                // Closed first: the server may ask for a second factor in a dialog of its own.
                setRemoving(null);
                if (id) run('security.passkeys.removeFailed', () => passkeys.remove(id));
              }}
            >
              {t('common.remove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
