import {
  IconChartBar,
  IconCheck,
  IconCopy,
  IconCreditCard,
  IconKey,
  IconMail,
  IconPalette,
  IconRocket,
  IconSparkles,
} from '@tabler/icons-react';
import { type ComponentType, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocsVisibility } from '@/hooks/api';
import { useSetupStatus } from '@/hooks/api/useSetupStatus';
import { isDocsHrefVisible } from '@/lib/docs-links';
import {
  commandForStep,
  type SetupIcon,
  type SetupIntegration,
  type SetupStep,
  type SetupStepId,
} from '@/lib/setup-progress';
import { cn } from '@/lib/utils';

const STEP_ICON: Record<SetupIcon, ComponentType<{ className?: string }>> = {
  sparkles: IconSparkles,
  paint: IconPalette,
  mail: IconMail,
  key: IconKey,
  chart: IconChartBar,
  card: IconCreditCard,
  rocket: IconRocket,
};

const isExternal = (url: string) => /^https?:\/\//.test(url);

function CopyCommand({ command, className }: { command: string; className?: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      // A page without HTTPS has no clipboard, and a browser can refuse.
      await navigator.clipboard.writeText(command);
    } catch {
      toast.error(t('common.copyFailed'));
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1300);
  };

  return (
    <button
      type="button"
      onClick={copy}
      className={cn(
        'relative tap-area hover:border-primary flex min-h-7 items-center gap-1 rounded-lg border border-border px-1.5 font-mono text-[0.6875rem] transition-colors @xs:gap-2 @xs:px-2.5',
        className
      )}
    >
      {copied ? (
        <span className="text-success flex-1 text-left">Copied to clipboard ✓</span>
      ) : (
        <>
          <span className="text-primary hidden @xs:inline">$</span>
          <span className="text-foreground min-w-0 flex-1 text-left wrap-anywhere @xs:truncate">
            {command}
          </span>
        </>
      )}
      <IconCopy
        className={cn('size-3.5 shrink-0', copied ? 'text-success' : 'text-muted-foreground')}
      />
    </button>
  );
}

/**
 * The command on the Spotlight. The glass is an element of its own, because both it
 * and the button's `tap-area` draw with ::after.
 */
function GlassCommand({ command }: { command: string }) {
  return (
    <div className="glass relative mt-4 rounded-lg hover:ring-1 hover:ring-foreground">
      <CopyCommand command={command} className="w-full border-0" />
    </div>
  );
}

/**
 * Geometry of one timeline row, all in spacing units so node, column and
 * connector stay aligned at any root font size:
 * - the node is `size-9` in a `--spacing(9)` column, so its centre sits at
 *   `4.5`; the connector is centred there with `-translate-x-1/2`;
 * - the title line is `5` tall (`text-sm`), so the node is pulled up by half the
 *   difference (`-mt-2`) to put its centre on the title's centre;
 * - the connector runs from this node's bottom edge (`py-2.5 - 2 + 9 = 9.5`) to
 *   the next node's top edge (`-bottom-0.5`), never behind a node: only a done
 *   one has a fill.
 * Rows carry `px-2` of padding, hence `left-6.5`.
 */
const CONNECTOR = 'top-9.5 -bottom-0.5 left-6.5 w-0.5 -translate-x-1/2';

interface StepNodeProps {
  step: SetupStep;
  selected: boolean;
}

/**
 * The step's circle carries every state, so the row itself stays unhighlighted:
 * - done: filled in the button color, with a check;
 * - current: a 2px primary outline, the others a thin one;
 * - selected: a primary ring around it, set off by a 2px gap. On the current step
 *   its own outline is that ring;
 * - hovered: the same ring, faint, a cue that the step is clickable (pure CSS:
 *   hovering anywhere on the row hovers the step button's overlay, and the button
 *   is the `group/step`);
 * - keyboard focus: an outline outside the ring.
 */
function StepNode({ step, selected }: StepNodeProps) {
  return (
    <span
      data-selected={selected || undefined}
      className={cn(
        'relative z-10 -mt-2 flex size-9 shrink-0 items-center justify-center rounded-full border transition-shadow',
        'ring-offset-background outline-ring group-focus-visible/step:outline-2 group-focus-visible/step:outline-offset-[6px]',
        step.done && 'border-button-line bg-button text-button-foreground',
        step.current && 'border-2 border-primary text-primary',
        !step.done && !step.current && 'border-border-strong text-muted-foreground',
        !selected &&
          'group-hover/step:ring-primary/45 group-hover/step:ring-2 group-hover/step:ring-offset-2',
        selected && !step.current && 'ring-primary ring-2 ring-offset-2'
      )}
    >
      {step.done ? (
        <IconCheck className="size-4" stroke={3} />
      ) : step.launch ? (
        <IconRocket className="size-4" />
      ) : step.current ? (
        <span className="bg-primary size-3 rounded-full" />
      ) : (
        <span className="size-2 rounded-full bg-current opacity-45" />
      )}
    </span>
  );
}

interface TimelineStepProps {
  step: SetupStep;
  isLast: boolean;
  selected: boolean;
  onSelect: (id: SetupStepId) => void;
}

function TimelineStep({ step, isLast, selected, onSelect }: TimelineStepProps) {
  const partner = step.integrations?.find((i) => i.isPartner);
  return (
    // The step button is the row's only control. Its ::after overlay is
    // stretched over the whole row (`relative` here, `after:inset-0` there),
    // so the click area covers the title, description, command area and
    // circle, padding included. Only the copy button is lifted above the
    // overlay. The row has no background or pointer cursor of its own (the
    // normal arrow throughout); hover, selection and focus show on the circle.
    // Hover never changes the Spotlight panel; only a click or Enter/Space does.
    <div className="relative px-2 py-2.5">
      {!isLast && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute z-0 rounded-full',
            CONNECTOR,
            step.done ? 'bg-button/55' : 'bg-foreground/14'
          )}
        />
      )}
      <button
        type="button"
        aria-pressed={selected}
        aria-current={step.current ? 'step' : undefined}
        aria-controls="setup-spotlight"
        onClick={() => onSelect(step.id)}
        className="group/step grid w-full cursor-default grid-cols-[--spacing(9)_1fr] gap-3.5 text-left outline-none after:absolute after:inset-0 after:z-20 after:content-['']"
      >
        <StepNode step={step} selected={selected} />
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-xs tabular-nums">
              {String(step.index).padStart(2, '0')}
            </span>
            <span className={cn('text-sm font-semibold', step.done && 'text-muted-foreground')}>
              {step.label}
            </span>
            {step.current && (
              <Badge className="h-4 px-1.5 text-[0.59375rem] tracking-wide uppercase">
                Next up
              </Badge>
            )}
            {step.launch && (
              <Badge className="h-4 px-1.5 text-[0.59375rem] tracking-wide uppercase">Launch</Badge>
            )}
          </span>
          <span className="text-muted-foreground mt-0.5 block text-xs">{step.description}</span>
        </span>
      </button>
      <div className="mt-2 flex flex-wrap items-center gap-2.5 pl-12.5">
        {/* Above the overlay: copying does not select the step. */}
        <CopyCommand command={step.command} className="relative z-30 w-[320px] max-w-full" />
        {step.done ? (
          step.optedOut ? (
            <Badge variant="secondary" className="h-5 px-2 text-[0.625rem]">
              Skipped
            </Badge>
          ) : (
            <span className="text-muted-foreground text-xs">✓ Done</span>
          )
        ) : partner ? (
          <span className="flex flex-wrap items-center gap-x-1.5 rounded-4xl border border-border-strong px-2.5 py-1 text-xs">
            <span className="text-muted-foreground text-[0.625rem] tracking-wide uppercase">
              Rec
            </span>
            {partner.name}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** Spotlight eyebrow: what this step is relative to the journey. */
function spotlightEyebrow(step: SetupStep, total: number): string {
  const position = `Step ${step.index} of ${total}`;
  if (step.current) return `◆ Next up · ${position}`;
  if (step.optedOut) return `Skipped · ${position}`;
  if (step.done) return `✓ Done · ${position}`;
  return position;
}

// Rendered with `key={step.id}`, so the provider choice starts fresh for every
// step the operator selects.
function Spotlight({
  step,
  total,
  onSkipBilling,
  busy,
}: {
  step: SetupStep;
  total: number;
  onSkipBilling: () => void;
  busy: boolean;
}) {
  const Icon = STEP_ICON[step.icon];
  const integrations = step.integrations;
  const [provider, setProvider] = useState<string>(integrations?.[0]?.id ?? '');

  const selected: SetupIntegration | undefined = integrations?.find((i) => i.id === provider);
  const command = commandForStep(step, integrations ? provider : undefined);
  const docsVisibility = useDocsVisibility();

  // Integrations without a hosted signup page (e.g. "Any SMTP") point their CTA
  // at an internal guide instead. With that documentation turned off the button
  // would lead nowhere, so it is dropped. The option itself stays, because the
  // configure command above is what actually does the work.
  const showCta = selected ? isDocsHrefVisible(selected.url, docsVisibility) : false;

  return (
    <aside
      id="setup-spotlight"
      aria-live="polite"
      aria-label={`${step.label} setup`}
      className="panel-brand self-start rounded-[calc(var(--radius)*1.6)] border p-4 @xs:p-6"
    >
      <div
        data-testid="spotlight-eyebrow"
        className="text-muted-foreground text-[0.625rem] font-semibold tracking-[0.1em] uppercase"
      >
        {spotlightEyebrow(step, total)}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <div className="bg-foreground text-background flex size-11 shrink-0 items-center justify-center rounded-[calc(var(--radius)*1.1)]">
          <Icon className="size-5" />
        </div>
        <h3 className="text-lg font-semibold tracking-tight">{step.label}</h3>
      </div>
      <p className="text-muted-foreground mt-3 text-sm">{step.spotlightDescription}</p>

      {integrations ? (
        <>
          <div className="text-muted-foreground mt-4 mb-2 text-[0.625rem] font-semibold tracking-wide uppercase">
            Integrations
          </div>
          <RadioGroup
            value={provider}
            onValueChange={(v) => setProvider(String(v))}
            className="gap-2 pointer-coarse:gap-2"
          >
            {integrations.map((int) => (
              <label
                key={int.id}
                htmlFor={`int-${int.id}`}
                className={cn(
                  'glass relative flex cursor-pointer flex-wrap items-center gap-3 rounded-[calc(var(--radius)*1.1)] p-3',
                  integrations.length > 1 &&
                    'has-[[data-checked]]:ring-2 has-[[data-checked]]:ring-foreground'
                )}
              >
                <span
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg text-sm font-extrabold"
                  style={{ background: int.logo.bg, color: int.logo.fg }}
                >
                  {int.logo.text}
                </span>
                <span className="order-last min-w-0 basis-full @xs:order-none @xs:flex-1">
                  <span className="flex flex-wrap items-center gap-x-2">
                    <span className="text-sm font-semibold">{int.name}</span>
                    {int.isPartner && (
                      <Badge
                        variant="outline"
                        className="h-4 px-1.5 text-[0.59375rem] tracking-wide uppercase"
                      >
                        Partner
                      </Badge>
                    )}
                  </span>
                  <span className="text-muted-foreground block text-xs">{int.pitch}</span>
                </span>
                <RadioGroupItem value={int.id} id={`int-${int.id}`} className="ml-auto" />
              </label>
            ))}
          </RadioGroup>

          <GlassCommand command={command} />

          {selected &&
            showCta &&
            (isExternal(selected.url) ? (
              <Button asChild className="mt-3 h-auto min-h-9 w-full py-2 whitespace-normal">
                <a href={selected.url} target="_blank" rel="noopener noreferrer">
                  {selected.ctaLabel} →
                </a>
              </Button>
            ) : (
              <Button asChild className="mt-3 h-auto min-h-9 w-full py-2 whitespace-normal">
                <Link to={selected.url}>{selected.ctaLabel} →</Link>
              </Button>
            ))}
        </>
      ) : (
        <>
          <GlassCommand command={step.command} />
          {step.id === 'payments' && !step.done && (
            <button
              type="button"
              onClick={onSkipBilling}
              disabled={busy}
              className="relative tap-area text-muted-foreground hover:text-foreground mt-3 pointer-coarse:mt-6 block w-full text-center text-xs underline-offset-2 hover:underline disabled:opacity-50"
            >
              Not charging? Skip payments
            </button>
          )}
        </>
      )}
    </aside>
  );
}

export function SetupProgress() {
  const { t } = useTranslation();
  const { progress, isLoading, setBillingOptOut } = useSetupStatus();
  // `null` follows the current step, so the panel advances as steps complete
  // until the operator picks one explicitly.
  const [selectedId, setSelectedId] = useState<SetupStepId | null>(null);

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-40 rounded-md" />
          <Skeleton className="mt-3 h-2 w-full rounded-full" />
        </CardHeader>
      </Card>
    );
  }

  if (!progress) {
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

  // With every step complete there is no current step: default to the deploy
  // finale so the panel, and step browsing, stay available.
  const defaultId = progress.current?.id ?? 'deploy';
  const activeId = selectedId ?? defaultId;
  const spotlightStep = progress.steps.find((s) => s.id === activeId) ?? progress.steps[0];

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0 flex-1 basis-36">
            <CardDescription
              id="setup-progress-label"
              className="text-xs font-medium tracking-wide uppercase"
            >
              {t('admin.setupProgress')}
            </CardDescription>
            <CardTitle className="mt-2 text-[0.9375rem] font-medium">
              {progress.complete ? (
                <>You&rsquo;re all set. Ready for production 🚀</>
              ) : (
                <>
                  You&rsquo;re{' '}
                  <span className="text-primary font-bold">{progress.doneCount} steps</span> in,{' '}
                  <span className="text-primary font-bold">{progress.remaining} to launch</span> 🚀
                </>
              )}
            </CardTitle>
          </div>
          <div className="leading-none @2xs:text-right">
            <div className="text-foreground text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
              {progress.percent}%
            </div>
            <div className="text-muted-foreground mt-1.5 text-xs tabular-nums">
              {progress.doneCount} / {progress.total} complete
            </div>
          </div>
        </div>
        <Progress
          value={progress.percent}
          aria-labelledby="setup-progress-label"
          className="mt-3"
        />
      </CardHeader>

      <CardContent>
        <div className="grid grid-cols-1 gap-6 @4xl:grid-cols-[minmax(0,1fr)_366px] @4xl:gap-8">
          <div className="-mx-2">
            {progress.steps.map((step, i) => (
              <TimelineStep
                key={step.id}
                step={step}
                isLast={i === progress.steps.length - 1}
                selected={step.id === activeId}
                onSelect={setSelectedId}
              />
            ))}
          </div>
          {spotlightStep && (
            <Spotlight
              key={spotlightStep.id}
              step={spotlightStep}
              total={progress.total}
              busy={setBillingOptOut.isPending}
              onSkipBilling={() => setBillingOptOut.mutate(true)}
            />
          )}
        </div>
      </CardContent>
    </Card>
  );
}
