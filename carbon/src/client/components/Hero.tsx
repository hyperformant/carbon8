import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DashboardPreview } from './DashboardPreview';
import { Section } from './ui/section';
import { CommandBox, WindowDots } from './WorkflowSection';

const PHASES = [
  'typing',
  'intro',
  'projectName',
  'packageManager',
  'git',
  'config',
  'spinner',
  'success',
  'nextSteps',
  'outro',
] as const;
type Phase = (typeof PHASES)[number];

const COMMAND = 'carbon8 create';
const SPINNER_CHARS = ['◒', '◐', '◓', '◑'];
const SPINNER_STEPS = [
  'Creating project structure',
  'Generating configuration files',
  'Generating Docker configuration',
  'Generating backend files',
  'Installing dependencies with npm',
  'Initializing git repository',
];
const PM_OPTIONS = ['npm', 'pnpm', 'bun'];

/** A line that appears once it is printed. */
const LINE = 'animate-in fade-in duration-300';

/**
 * `carbon8 create` as it runs, in the style of Clack. `finished` shows it at its end, for
 * a visitor who asked for less motion.
 */
export function TerminalWindow({
  finished,
  onComplete,
}: {
  finished: boolean;
  onComplete: () => void;
}) {
  const [typed, setTyped] = useState(finished ? COMMAND : '');
  const [phase, setPhase] = useState<Phase>(finished ? 'outro' : 'typing');
  const [spinnerStep, setSpinnerStep] = useState(finished ? SPINNER_STEPS.length : 0);
  const [spinnerChar, setSpinnerChar] = useState(0);
  const [selectedPm, setSelectedPm] = useState(0);

  // Typing animation
  useEffect(() => {
    if (phase !== 'typing') return;
    if (typed.length < COMMAND.length) {
      const timeout = setTimeout(
        () => {
          setTyped(COMMAND.slice(0, typed.length + 1));
        },
        30 + Math.random() * 20
      );
      return () => clearTimeout(timeout);
    }
    const timeout = setTimeout(() => setPhase('intro'), 400);
    return () => clearTimeout(timeout);
  }, [typed, phase]);

  // Phase progression
  useEffect(() => {
    if (phase === 'intro') {
      const timeout = setTimeout(() => setPhase('projectName'), 600);
      return () => clearTimeout(timeout);
    }
    if (phase === 'projectName') {
      const timeout = setTimeout(() => setPhase('packageManager'), 800);
      return () => clearTimeout(timeout);
    }
    if (phase === 'packageManager') {
      // Animate through package manager selection
      const selectTimeout = setTimeout(() => {
        setSelectedPm(0);
        setTimeout(() => setPhase('git'), 400);
      }, 600);
      return () => clearTimeout(selectTimeout);
    }
    if (phase === 'git') {
      const timeout = setTimeout(() => setPhase('config'), 600);
      return () => clearTimeout(timeout);
    }
    if (phase === 'config') {
      const timeout = setTimeout(() => setPhase('spinner'), 800);
      return () => clearTimeout(timeout);
    }
    if (phase === 'spinner') {
      if (spinnerStep < SPINNER_STEPS.length) {
        const timeout = setTimeout(() => {
          setSpinnerStep((s) => s + 1);
        }, 350);
        return () => clearTimeout(timeout);
      }
      const timeout = setTimeout(() => setPhase('success'), 300);
      return () => clearTimeout(timeout);
    }
    if (phase === 'success') {
      const timeout = setTimeout(() => setPhase('nextSteps'), 400);
      return () => clearTimeout(timeout);
    }
    if (phase === 'nextSteps') {
      const timeout = setTimeout(() => setPhase('outro'), 600);
      return () => clearTimeout(timeout);
    }
    if (phase === 'outro' && !finished) {
      const timeout = setTimeout(onComplete, 1200);
      return () => clearTimeout(timeout);
    }
  }, [phase, spinnerStep, finished, onComplete]);

  // Spinner character animation
  useEffect(() => {
    if (phase !== 'spinner' || spinnerStep >= SPINNER_STEPS.length) return;
    const interval = setInterval(() => {
      setSpinnerChar((c) => (c + 1) % 4);
    }, 80);
    return () => clearInterval(interval);
  }, [phase, spinnerStep]);

  const isPastPhase = (p: Phase) => PHASES.indexOf(phase) > PHASES.indexOf(p);
  const isAtOrPastPhase = (p: Phase) => PHASES.indexOf(phase) >= PHASES.indexOf(p);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden p-4 text-left font-mono text-[0.72rem] leading-relaxed sm:text-xs">
      <div className="flex items-center justify-between text-muted-foreground leading-none">
        <WindowDots />
        Terminal
      </div>

      {/* It has more lines than room. Laid out from its end, as a real one is, it always shows the
          last line, and the first ones fade out at the top. */}
      <div className="flex flex-1 flex-col-reverse overflow-hidden mask-[linear-gradient(transparent_0.25rem,black_1rem)] pt-3">
        <div className="mb-auto">
          <div className="flex items-center">
            <span className="mr-2 text-panel-mark">$</span>
            <span>{typed}</span>
            {phase === 'typing' && typed.length < COMMAND.length && (
              <span className="ml-0.5 h-4 w-2 animate-pulse bg-panel-mark" />
            )}
          </div>

          {isAtOrPastPhase('intro') && (
            <div className={`mt-2 text-muted-foreground ${LINE}`}>
              <span className="text-panel-mark">◆</span> carbon8 create
            </div>
          )}

          {isAtOrPastPhase('projectName') && (
            <div className={`mt-1 ${LINE}`}>
              <span className="text-panel-mark/60">│</span>
              <div className="ml-2 inline">
                {isPastPhase('projectName') ? (
                  <>
                    <span className="text-panel-mark">◇</span>{' '}
                    <span className="text-muted-foreground">What is your project name?</span> my-app
                  </>
                ) : (
                  <>
                    <span className="text-panel-mark">◆</span> What is your project name?
                    <span className="ml-2 text-muted-foreground">my-app</span>
                    <span className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-panel-mark align-middle" />
                  </>
                )}
              </div>
            </div>
          )}

          {isAtOrPastPhase('packageManager') && (
            <div className={`mt-1 ${LINE}`}>
              <span className="text-panel-mark/60">│</span>
              <div className="ml-2 inline">
                {isPastPhase('packageManager') ? (
                  <>
                    <span className="text-panel-mark">◇</span>{' '}
                    <span className="text-muted-foreground">Which package manager?</span> npm
                  </>
                ) : (
                  <>
                    <span className="text-panel-mark">◆</span> Which package manager?
                    <div className="mt-1 ml-4 space-y-0.5">
                      {PM_OPTIONS.map((pm, i) => (
                        <div
                          key={pm}
                          className={`flex items-center gap-2 ${i === selectedPm ? '' : 'text-muted-foreground'}`}
                        >
                          <span>{i === selectedPm ? '●' : '○'}</span>
                          <span>{pm}</span>
                          {i === 0 && <span className="text-muted-foreground">(recommended)</span>}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {isAtOrPastPhase('git') && (
            <div className={`mt-1 ${LINE}`}>
              <span className="text-panel-mark/60">│</span>
              <div className="ml-2 inline">
                <span className="text-panel-mark">◇</span>{' '}
                <span className="text-muted-foreground">Initialize a git repository?</span> Yes
              </div>
            </div>
          )}

          {isAtOrPastPhase('config') && (
            <div className={`mt-2 rounded-sm bg-muted px-3 py-2 ${LINE}`}>
              <div className="mb-1 text-muted-foreground">Configuration</div>
              <div>
                Project: <span className="text-muted-foreground">my-app</span>
              </div>
              <div>
                Package manager: <span className="text-muted-foreground">npm</span>
              </div>
              <div>
                Git: <span className="text-muted-foreground">yes</span>
              </div>
            </div>
          )}

          {isAtOrPastPhase('spinner') && (
            <div className="mt-2 space-y-0.5">
              {SPINNER_STEPS.slice(0, spinnerStep + 1).map((step, i) => {
                const isCurrent = i === spinnerStep && phase === 'spinner';
                return (
                  <div key={step} className={`flex items-center gap-2 ${LINE}`}>
                    <span className="text-panel-mark">
                      {isCurrent ? SPINNER_CHARS[spinnerChar] : '✓'}
                    </span>
                    <span className={isCurrent ? '' : 'text-muted-foreground'}>{step}</span>
                  </div>
                );
              })}
            </div>
          )}

          {isAtOrPastPhase('success') && (
            <div className={`mt-2 ${LINE}`}>
              <span className="text-panel-mark">◇</span> Project created successfully
            </div>
          )}

          {isAtOrPastPhase('nextSteps') && (
            <div className={`mt-2 rounded-sm bg-muted px-3 py-2 ${LINE}`}>
              <div className="mb-1 text-muted-foreground">Next steps</div>
              <div>cd my-app</div>
              <div>npm run dev:start</div>
            </div>
          )}

          {isAtOrPastPhase('outro') && (
            <div className={`mt-2 text-muted-foreground ${LINE}`}>
              <span className="text-panel-mark">◇</span> Happy building!
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Hero() {
  const { t } = useTranslation();
  const still = useReducedMotion() ?? false;
  const [terminalComplete, setTerminalComplete] = useState(false);
  const handleTerminalComplete = useCallback(() => setTerminalComplete(true), []);

  useEffect(() => {
    if (!terminalComplete) return;
    const timeout = setTimeout(() => setTerminalComplete(false), 6000);
    return () => clearTimeout(timeout);
  }, [terminalComplete]);

  return (
    <Section
      id="hero"
      tone="brand"
      className="mt-[4.33rem] px-3.25 pt-14.5 pb-28.5 text-center lg:mt-20 lg:pt-12 lg:pb-19.5"
    >
      <h1 className="text-[2.45rem] leading-[1.02] tracking-[-0.042em] md:text-[4.22rem]">
        {t('landing.hero.headline1')}{' '}
        <span className="block text-panel-mark">{t('landing.hero.headline2')}</span>
      </h1>
      <p className="mx-auto mt-8 mb-12 max-w-2xl text-balance px-2.5 text-[0.95rem] leading-[1.55] lg:text-pretty lg:px-0 lg:text-xl lg:leading-[1.4]">
        {/* Each sentence starts on its own line, and no word breaks after its hyphen. */}
        {t('landing.hero.subheading')
          .split(/(?<=\.)\s+/)
          .map((sentence) => (
            <span key={sentence} className="block">
              {sentence.replaceAll('-', '-\u2060')}
            </span>
          ))}
      </p>
      <div className="mx-auto mb-10 max-w-md">
        <CommandBox command="npm install -g carbon8" />
      </div>
      <div className="glass mx-auto h-[21.4rem] max-w-3xl overflow-hidden rounded-[calc(var(--radius)*1.6)]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={terminalComplete ? 'dashboard' : 'terminal'}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
            className="h-full"
          >
            {terminalComplete ? (
              <div className="h-full p-1.5">
                <DashboardPreview className="rounded-lg" />
              </div>
            ) : (
              <TerminalWindow finished={still} onComplete={handleTerminalComplete} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </Section>
  );
}
