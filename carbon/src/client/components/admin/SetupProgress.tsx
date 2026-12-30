import {
  IconArrowRight as ArrowRight,
  IconCheck as Check,
  IconChevronDown as ChevronDown,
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
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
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
    <div className="glass min-w-0 grow-999 rounded-md hover:ring-1 hover:ring-foreground">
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
  total: number;
  skipping: boolean;
  onSkipPayments: () => void;
}

/** One step with what it takes. Text and controls share a row where both fit, at any width. */
function Step({ step, total, skipping, onSkipPayments }: StepProps) {
  const { t } = useTranslation();
  const docsVisibility = useDocsVisibility();
  const { integrations = [] } = step;
  const [picked, setPicked] = useState<string | null>(null);
  const provider = integrations.find((option) => option.id === picked) ?? integrations[0];
  const Icon = STEP_ICON[step.id];

  const place = { number: step.index, total };
  let eyebrow = t('admin.setup.step', place);
  if (step.current) eyebrow = t('admin.setup.next');
  else if (step.optedOut) eyebrow = t('admin.setup.stepSkipped', place);
  else if (step.done) eyebrow = t('admin.setup.stepDone', place);

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="flex min-w-0 grow-999 basis-80 items-center gap-4">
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

      <div className="flex min-w-0 grow flex-wrap items-center gap-3">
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
        <CopyCommand command={commandForStep(step, provider?.id)} />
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
      </div>
    </div>
  );
}

function StepMark({ step }: { step: SetupStep }) {
  const Icon = step.optedOut ? Minus : Check;
  return (
    <span
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-full border border-input',
        step.done && 'border-transparent bg-foreground text-background',
        step.current && 'border-2 border-foreground'
      )}
    >
      {step.done && <Icon className="size-3" stroke={3} />}
      {step.current && <span className="size-1.5 rounded-full bg-foreground" />}
    </span>
  );
}

/** The next setup step. The others are one click away, and with all of them done the card is gone. */
export function SetupProgress() {
  const { t } = useTranslation();
  const { progress, isError, setBillingOptOut } = useSetupStatus();
  const toggle = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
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
        <Collapsible
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            // Closed, the card always shows the next step.
            if (!next) setPicked(null);
          }}
        >
          <Step
            step={shown}
            total={total}
            skipping={setBillingOptOut.isPending}
            // The button that was pressed is gone or was disabled, and the focus with it. After
            // the last step the whole card is gone.
            onSkipPayments={() =>
              setBillingOptOut.mutate(true, {
                onSettled: (_answer, error) =>
                  (error || doneCount < total - 1
                    ? toggle.current
                    : document.getElementById('content')
                  )?.focus(),
              })
            }
          />
          <div className="mt-3 flex items-center gap-4 pointer-coarse:mt-5">
            <span aria-hidden="true" className="flex flex-1 gap-1">
              {steps.map((step) => (
                <span
                  key={step.id}
                  data-slot={step.done ? 'progress-indicator' : undefined}
                  className={cn(
                    'h-1.5 flex-1 rounded-full',
                    step.done ? 'bg-foreground' : 'ring-1 ring-inset ring-border-strong'
                  )}
                />
              ))}
            </span>
            <CollapsibleTrigger
              ref={toggle}
              className="group/toggle relative tap-area -my-1 flex cursor-pointer items-center gap-1 rounded-sm py-1 text-xs font-medium tabular-nums underline-offset-4 hover:underline"
            >
              {t('admin.setup.count', { done: doneCount, total })}
              <ChevronDown className="size-4 transition-transform group-data-panel-open/toggle:rotate-180" />
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent>
            <ol className="-mx-2 mt-3 grid grid-cols-2 gap-1 pointer-coarse:mt-4 @xl:grid-cols-4 @5xl:grid-cols-7">
              {steps.map((step) => (
                <li key={step.id}>
                  <button
                    type="button"
                    data-slot="toggle"
                    aria-pressed={step.id === shown.id}
                    aria-current={step.current ? 'step' : undefined}
                    onClick={() => setPicked(step.id)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2 rounded-lg p-2 text-left hover:bg-accent pointer-coarse:min-h-11',
                      step.id === shown.id && 'glass font-semibold'
                    )}
                  >
                    <StepMark step={step} />
                    <span className="min-w-0 wrap-break-word">
                      {t(`admin.setup.steps.${step.id}.name`)}
                      {step.done && (
                        <span className="sr-only">
                          , {t(step.optedOut ? 'admin.setup.isSkipped' : 'admin.setup.isDone')}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}
