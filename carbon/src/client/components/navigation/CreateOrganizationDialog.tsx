import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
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

interface CreateOrganizationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Rejects with the reason to show when it fails. */
  onCreate: (name: string) => Promise<unknown>;
}

export function CreateOrganizationDialog({
  open,
  onOpenChange,
  onCreate,
}: CreateOrganizationDialogProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!name.trim()) return;

    setIsCreating(true);
    setError(null);

    try {
      await onCreate(name.trim());
      setName('');
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('createOrg.failed'));
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('createOrg.title')}</DialogTitle>
          <DialogDescription>{t('createOrg.description')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-2 py-2">
          <Label htmlFor="org-name">{t('createOrg.nameLabel')}</Label>
          <Input
            id="org-name"
            placeholder={t('createOrg.namePlaceholder')}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !isCreating) create();
            }}
            readOnly={isCreating}
          />
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
              setError(null);
              setName('');
            }}
            disabled={isCreating}
          >
            {t('common.cancel')}
          </Button>
          <Button onClick={create} disabled={!name.trim() || isCreating}>
            {isCreating ? t('common.creating') : t('common.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
