/**
 * The setup steps on the super-admin Overview, in their order. Create and Customize are always
 * done: whoever sees this has the app running. The server finds out about the others
 * (server/routes/v1/setup.ts). Names and texts are `admin.setup` in the locale files.
 */

export interface SetupFlags {
  /** SMTP configured. */
  email: boolean;
  /** At least one OAuth provider enabled. */
  oauth: boolean;
  /** Web analytics (Plausible) configured. */
  analytics: boolean;
  /** A billing provider is configured. */
  payments: boolean;
  /** Running in a deployed production environment. */
  deployed: boolean;
  /** Operator opted out of charging. Completes the payments step. */
  billingOptOut: boolean;
}

export type SetupStepId =
  'create' | 'customize' | 'email' | 'oauth' | 'analytics' | 'payments' | 'deploy';

export interface SetupIntegration {
  /** As the CLI names it: `carbon8 configure email resend`. */
  id: string;
  name: string;
  isPartner?: boolean;
  /** Where an account is made, or our guide for a provider without one. */
  url: string;
}

export interface SetupStep {
  id: SetupStepId;
  index: number;
  /** Without a provider, see `commandForStep`. */
  command: string;
  done: boolean;
  /** The first step that is not done. */
  current: boolean;
  /** True only for the payments step, when the operator opted out and set none up since. */
  optedOut?: boolean;
  /** The first one is recommended. */
  integrations?: SetupIntegration[];
}

export interface SetupProgress {
  steps: SetupStep[];
  doneCount: number;
  total: number;
  /** First incomplete step, or null when everything is done. */
  current: SetupStep | null;
}

interface StepDef {
  id: SetupStepId;
  command: string;
  integrations?: SetupIntegration[];
  done: (f: SetupFlags) => boolean;
  optedOut?: (f: SetupFlags) => boolean;
}

const STEP_DEFS: StepDef[] = [
  { id: 'create', command: 'carbon8 create my-app', done: () => true },
  { id: 'customize', command: 'carbon8 up', done: () => true },
  {
    id: 'email',
    command: 'carbon8 configure email',
    integrations: [
      { id: 'resend', name: 'Resend', isPartner: true, url: 'https://resend.com/signup' },
      { id: 'postmark', name: 'Postmark', url: 'https://account.postmarkapp.com/sign_up' },
      { id: 'sendgrid', name: 'SendGrid', url: 'https://signup.sendgrid.com/' },
      { id: 'smtp', name: 'SMTP', url: '/docs/deployment#smtp-configuration' },
    ],
    done: (f) => f.email,
  },
  { id: 'oauth', command: 'carbon8 configure oauth', done: (f) => f.oauth },
  {
    id: 'analytics',
    command: 'carbon8 configure analytics',
    integrations: [
      { id: 'plausible', name: 'Plausible', isPartner: true, url: 'https://plausible.io/register' },
    ],
    done: (f) => f.analytics,
  },
  {
    id: 'payments',
    command: 'carbon8 configure payments',
    done: (f) => f.payments || f.billingOptOut,
    optedOut: (f) => f.billingOptOut && !f.payments,
  },
  { id: 'deploy', command: 'carbon8 deploy', done: (f) => f.deployed },
];

export function buildSetupProgress(flags: SetupFlags): SetupProgress {
  const next = STEP_DEFS.find((def) => !def.done(flags));
  const steps = STEP_DEFS.map(
    ({ id, command, integrations, done, optedOut }, i): SetupStep => ({
      id,
      index: i + 1,
      command,
      done: done(flags),
      current: id === next?.id,
      optedOut: optedOut?.(flags),
      integrations,
    })
  );
  return {
    steps,
    doneCount: steps.filter((s) => s.done).length,
    total: steps.length,
    current: steps.find((s) => s.current) ?? null,
  };
}

/**
 * The copy-command for a step, with an optional provider appended to a
 * `carbon8 configure <feature>` command (non-configure commands are
 * returned unchanged).
 */
export function commandForStep(step: SetupStep, provider?: string): string {
  if (provider && step.command.startsWith('carbon8 configure ')) {
    return `${step.command} ${provider}`;
  }
  return step.command;
}
