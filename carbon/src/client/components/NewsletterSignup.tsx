import { IconCircleCheck as CheckCircle, IconLoader2 as Loader2 } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FormError } from '@/components/auth/FormError';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiError, apiJson } from '@/lib/api';
import { cn } from '@/lib/utils';

/**
 * Newsletter signup form. Embeddable in landing pages, footers, or standalone.
 * Uses double opt-in (sends confirmation email).
 */
export function NewsletterSignup({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const subscribeMutation = useMutation({
    mutationFn: () => apiJson('/api/v1/newsletter/subscribe', { method: 'POST', body: { email } }),
    onSuccess: () => {
      setEmail('');
      setValidationError(null);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setValidationError(t('landing.newsletter.errorEmpty'));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setValidationError(t('landing.newsletter.errorInvalid'));
      return;
    }
    setValidationError(null);
    subscribeMutation.mutate();
  };

  const handleEmailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setEmail(e.target.value);
    if (validationError) setValidationError(null);
  };

  // The server answers in English, and a proxy or a lost connection with no sentence at all.
  const { error } = subscribeMutation;
  const refused = error instanceof ApiError && error.status === 400;
  const errorMessage =
    validationError ||
    (error && t(`landing.newsletter.${refused ? 'errorInvalid' : 'errorFailed'}`));

  if (subscribeMutation.isSuccess) {
    return (
      <p role="status" className={cn('w-fit text-pretty text-sm', className)}>
        <CheckCircle className="mr-2 inline size-4 align-text-bottom text-primary" />
        {t('landing.newsletter.success')}
      </p>
    );
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      className={cn('flex w-full flex-col gap-2 sm:w-fit', className)}
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          type="email"
          autoComplete="email"
          value={email}
          onChange={handleEmailChange}
          placeholder={t('landing.newsletter.placeholder')}
          aria-label={t('landing.newsletter.placeholder')}
          aria-invalid={!!validationError || refused}
          className="sm:w-[16.7rem]"
        />
        <Button
          type="submit"
          disabled={subscribeMutation.isPending}
          focusableWhenDisabled
          className="data-disabled:opacity-50 pointer-coarse:h-11"
        >
          {subscribeMutation.isPending && <Loader2 className="size-3 animate-spin" />}
          {t('landing.newsletter.button')}
        </Button>
      </div>
      {errorMessage && <FormError>{errorMessage}</FormError>}
    </form>
  );
}
