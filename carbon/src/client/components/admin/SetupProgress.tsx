import {
  IconArrowRight as ArrowRight,
  IconCheck as Check,
  IconChartBar,
  IconCopy,
  IconCreditCard,
  IconKey,
  IconMail,
  IconPalette,
  IconRocket,
  IconSparkles,
  IconMinus as Minus,
} from '@tabler/icons-react';
import { type ComponentType, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { useDocsVisibility } from '@/hooks/api';
import { useSetupStatus } from '@/hooks/api/useSetupStatus';
import { isDocsHrefVisible } from '@/lib/docs-links';
import { commandForStep, type SetupStep, type SetupStepId } from '@/lib/setup-progress';
import { cn } from '@/lib/utils';

const STEP_ICON: Record<SetupStepId, ComponentType<{ className?: string }>> = {
  create: IconSparkles,
  customize: IconPalette,
  email: IconMail,
  oauth: IconKey,
  analytics: IconChartBar,
  payments: IconCreditCard,
  deploy: IconRocket,
};

/** The glass is an element of its own: both it and the button's `tap-area` draw with ::after. */
function CopyCommand({ command }: { command: string }) {
  const { t } = useTranslation();
  const [last, setLast] = useState<{ command: string } | null>(null);
  // The box can show another command by now.
  const copied = last?.command === command;

  // Every copy is a new object, so it starts the time again.
  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => setLast(null), 1300);
    return () => clearTimeout(timer);
  }, [last]);

  const copy = async () => {
    try {
      // A page without HTTPS has no clipboard, and a browser can refuse.
      await navigator.clipboard.writeText(command);
    } catch {
      toast.error(t('common.copyFailed'));
      return;
    }
    setLast({ command });
  };

  return (
    <div className="glass w-full rounded-md hover:ring-1 hover:ring-foreground @5xl:w-80 @5xl:shrink-0">
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? t('common.copied') : t('common.copyName', { name: command })}
        className="relative tap-area flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-3 py-1 text-left font-mono text-xs"
      >
        {/* The command stays, unseen: if the box changed its size, the card would move under a
            second click, which then lands on another button. */}
        <span className="relative min-w-0 flex-1 wrap-break-word">
          <span className={cn(copied && 'invisible')}>{command}</span>
          {copied && (
            <span className="absolute inset-0 flex items-center">{t('common.copied')}</span>
          )}
        </span>
        {copied ? <Check className="size-4 shrink-0" /> : <IconCopy className="size-4 shrink-0" />}
      </button>
    </div>
  );
}

/** For a button whose text, in some language, is wider than a phone. */
const LONG_TEXT = 'h-auto min-h-9 max-w-full grow py-2 whitespace-normal';

interface StepProps {
  step: SetupStep;
  doneCount: number;
  total: number;
  skipping: boolean;
  onSkipPayments: () => void;
}

/**
 * One step with what it takes. In a wide card the command is always at the right edge, as wide as
 * the longest one, so it stays in its place from step to step.
 */
function Step({ step, doneCount, total, skipping, onSkipPayments }: StepProps) {
  const { t } = useTranslation();
  const docsVisibility = useDocsVisibility();
  const { integrations = [] } = step;
  const [picked, setPicked] = useState<string | null>(null);
  const provider = integrations.find((option) => option.id === picked) ?? integrations[0];
  const Icon = STEP_ICON[step.id];

  const place = { number: step.index, total };
  let eyebrow = t('admin.setup.step', place);
  if (step.current) eyebrow = t('admin.setup.next', { done: doneCount, total });
  else if (step.optedOut) eyebrow = t('admin.setup.stepSkipped', place);
  else if (step.done) eyebrow = t('admin.setup.stepDone', place);

  return (
    <div className="flex flex-col gap-x-6 gap-y-4 @5xl:flex-row">
      <div className="flex min-w-0 flex-1 gap-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-[calc(var(--radius)*1.1)] bg-foreground text-background">
          <Icon className="size-5" />
        </span>
        <div className="min-w-0" aria-live="polite">
          <p className="text-xs text-muted-foreground">{eyebrow}</p>
          <div className="flex flex-wrap items-center gap-x-2.5">
            <h2 className="text-lg/tight font-semibold tracking-tight">
              {t(`admin.setup.steps.${step.id}.name`)}
            </h2>
            {provider?.isPartner && (
              <Badge variant="outline">{t('admin.setup.partner', { name: provider.name })}</Badge>
            )}
          </div>
          <p className="mt-0.5 text-muted-foreground">{t(`admin.setup.steps.${step.id}.text`)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-3 @5xl:mt-1 @5xl:flex-nowrap">
        {integrations.length > 1 && (
          <Select value={provider.id} onValueChange={setPicked}>
            <SelectTrigger
              aria-label={t('admin.setup.provider')}
              className="grow pointer-coarse:data-[size=default]:h-9 pointer-coarse:text-sm"
            >
              {provider.name}
            </SelectTrigger>
            <SelectContent align="start" className="w-72 max-w-(--available-width)">
              {integrations.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  <span className="flex flex-col whitespace-normal">
                    {option.name}
                    <span className="text-xs text-muted-foreground">
                      {t(`admin.setup.providers.${option.id}`)}
                    </span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {/* Our own guide is gone when the operator turns the docs off. The command still works. */}
        {provider && isDocsHrefVisible(provider.url, docsVisibility) && (
          <Button asChild className={LONG_TEXT}>
            {provider.url.startsWith('/') ? (
              <Link to={provider.url}>
                {t('admin.setup.readGuide', { name: provider.name })} <ArrowRight />
              </Link>
            ) : (
              <a href={provider.url} target="_blank" rel="noopener noreferrer">
                {t('admin.setup.createAccount', { name: provider.name })} <ArrowRight />
              </a>
            )}
          </Button>
        )}
        {step.id === 'payments' && !step.done && (
          <Button
            variant="outline"
            className={LONG_TEXT}
            disabled={skipping}
            onClick={onSkipPayments}
          >
            {t('admin.setup.skipPayments')}
          </Button>
        )}
        <CopyCommand command={commandForStep(step, provider?.id)} />
      </div>
    </div>
  );
}

/** One part of the bar with its name below it. It shows its step in the card. */
function StepButton({
  step,
  shown,
  onShow,
}: {
  step: SetupStep;
  shown: boolean;
  onShow: () => void;
}) {
  const { t } = useTranslation();
  const Mark = step.optedOut ? Minus : Check;
  return (
    <button
      type="button"
      aria-pressed={shown}
      aria-current={step.current ? 'step' : undefined}
      onClick={onShow}
      className="group flex h-full w-full cursor-pointer flex-col items-start rounded-sm text-left pointer-coarse:min-h-11"
    >
      <span
        data-slot={step.done ? 'progress-indicator' : undefined}
        className={cn(
          'h-1.5 w-full rounded-full',
          step.done && 'bg-foreground',
          step.current && 'ring-2 ring-inset ring-foreground',
          !step.done && !step.current && 'ring-1 ring-inset ring-border-strong'
        )}
      />
      {/* A narrow card has room for the name only: there the filled bar says that a step is done. */}
      <span
        data-slot="step-name"
        data-active={shown || undefined}
        className={cn(
          'mt-2 flex max-w-full items-center gap-1.5 text-xs underline-offset-4 @4xl:text-sm',
          shown
            ? 'font-semibold'
            : 'text-muted-foreground group-hover:text-foreground group-hover:underline'
        )}
      >
        {step.done && (
          <Mark aria-hidden="true" className="hidden size-3.5 shrink-0 @4xl:block" stroke={2.5} />
        )}
        <span className="min-w-0 wrap-break-word">
          {t(`admin.setup.steps.${step.id}.name`)}
          {step.done && (
            <span className="sr-only">
              , {t(step.optedOut ? 'admin.setup.isSkipped' : 'admin.setup.isDone')}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

/** All setup steps, and below them the next one. With all of them done the card is gone. */
export function SetupProgress() {
  const { t } = useTranslation();
  const { progress, isError, setBillingOptOut } = useSetupStatus();
  const list = useRef<HTMLOListElement>(null);
  const [picked, setPicked] = useState<SetupStepId | null>(null);

  if (!progress) {
    // Nothing while it loads: a finished setup has no card, so none may flash.
    if (!isError) return null;
    return (
      <Card>
        <CardHeader>
          <CardDescription className="text-xs font-medium tracking-wide uppercase">
            {t('admin.setupProgress')}
          </CardDescription>
          <p className="mt-2 text-sm text-destructive">{t('common.notLoaded')}</p>
        </CardHeader>
      </Card>
    );
  }

  const { steps, current, doneCount, total } = progress;
  if (!current) return null;
  const shown = steps.find((step) => step.id === picked) ?? current;

  return (
    <Card role="region" aria-label={t('admin.setupProgress')} className="panel-brand rounded-2xl">
      <CardContent>
        <ol
          ref={list}
          className="mb-5 grid grid-cols-3 gap-x-1.5 gap-y-2 @min-[18.5rem]:grid-cols-4 @2xl:grid-cols-7"
        >
          {steps.map((step) => (
            <li key={step.id}>
              <StepButton
                step={step}
                shown={step.id === shown.id}
                onShow={() => setPicked(step.id)}
              />
            </li>
          ))}
        </ol>
        <Step
          step={shown}
          doneCount={doneCount}
          total={total}
          skipping={setBillingOptOut.isPending}
          // The button that was pressed is gone or was disabled, and the focus with it. After
          // the last step the whole card is gone.
          onSkipPayments={() =>
            setBillingOptOut.mutate(true, {
              onSettled: (_answer, error) => {
                if (!error) setPicked(null);
                (error || doneCount < total - 1
                  ? list.current?.querySelector<HTMLElement>('[aria-current="step"]')
                  : document.getElementById('content')
                )?.focus();
              },
            })
          }
        />
      </CardContent>
    </Card>
  );
}
