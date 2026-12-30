import {
  IconActivity as Activity,
  IconCheck as Check,
  IconCloud as Cloud,
  IconCopy as Copy,
  IconDatabase as Database,
  IconFileCode as FileCode,
  IconFolder as Folder,
  IconFolderOpen as FolderOpen,
  IconWorld as Globe,
  type TablerIcon as IconComponent,
  IconStack2 as Layers,
  IconServer as Server,
  IconTerminal2 as Terminal,
  IconBolt as Zap,
} from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FadeIn } from './FadeIn';
import { SectionHeading } from './SectionHeading';
import { Section } from './ui/section';

/** A command in clear glass with a button that copies it. */
export function CommandBox({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="glass flex items-center rounded-lg text-left">
      <div className="flex min-w-0 flex-1 items-center gap-3 px-5 py-4 font-mono text-sm md:text-base">
        <span className="font-bold text-panel-mark">$</span>
        <span>{command}</span>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className="flex cursor-pointer items-center gap-2 self-stretch rounded-r-lg border-l px-5 font-medium text-muted-foreground text-xs transition-colors hover:bg-accent-strong hover:text-foreground active:border-current"
        aria-label={copied ? 'Copied!' : 'Copy command'}
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        <span className="hidden sm:inline">{copied ? 'Copied!' : 'Copy'}</span>
      </button>
    </div>
  );
}

/** The three dots of a window's title bar. */
export function WindowDots() {
  return (
    <div className="flex gap-2">
      {['close', 'minimize', 'maximize'].map((dot) => (
        <span key={dot} className="size-3 rounded-full bg-foreground/22" />
      ))}
    </div>
  );
}

/** A window in clear glass. A child with `mt-auto` stays at the bottom of the tallest one. */
function GlassWindow({ bar, children }: { bar: ReactNode; children: ReactNode }) {
  return (
    <div className="glass flex h-full flex-col rounded-[calc(var(--radius)*1.6)]">
      <div className="flex items-center gap-2.5 border-b px-4 py-3 text-muted-foreground text-xs [&_svg]:shrink-0">
        {bar}
      </div>
      <div className="flex flex-1 flex-col p-5">{children}</div>
    </div>
  );
}

/** A green dot. The word beside it says the same without the color. */
function Dot() {
  return <span className="size-2 shrink-0 rounded-full bg-success" />;
}

const PROJECT_FILES: { name: string; icon: IconComponent }[] = [
  { name: 'src/', icon: Folder },
  { name: 'db/', icon: Folder },
  { name: 'k8s/', icon: Folder },
  { name: 'docker-compose.yml', icon: Layers },
  { name: 'package.json', icon: FileCode },
];

function CreateVisual() {
  return (
    <GlassWindow
      bar={
        <>
          <WindowDots />
          <span className="ml-1 font-mono">Terminal</span>
        </>
      }
    >
      <p className="mb-4 font-mono text-sm">
        <span className="text-panel-mark">$</span> carbon8 create
      </p>
      <ul className="space-y-0.5 font-mono text-muted-foreground text-sm">
        <li className="flex items-center gap-2">
          <FolderOpen className="size-4 shrink-0 text-panel-mark" />
          my-app/
        </li>
        {PROJECT_FILES.map(({ name, icon: Icon }) => (
          <li key={name} className="flex items-center gap-2 pl-4.5">
            <Icon className="size-4 shrink-0 text-panel-mark" />
            {name}
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-4">
        <p className="flex items-center gap-2 border-t pt-4 font-medium text-sm text-success">
          <Dot />
          Project created successfully
        </p>
      </div>
    </GlassWindow>
  );
}

const DEV_SERVICES: { name: string; port: string; icon: IconComponent }[] = [
  { name: 'Vite', port: '5173', icon: Zap },
  { name: 'API', port: '3000', icon: Server },
  { name: 'Postgres', port: '5432', icon: Database },
  { name: 'Storage', port: '8333', icon: Globe },
];

function BuildVisual() {
  return (
    <GlassWindow
      bar={
        <>
          <Terminal className="size-4 text-panel-mark" />
          <span className="font-mono">Development Server</span>
          <span className="ml-auto flex items-center gap-2 text-success">
            <Activity className="size-3" />
            Running
          </span>
        </>
      }
    >
      <ul className="space-y-3">
        {DEV_SERVICES.map(({ name, port, icon: Icon }) => (
          <li
            key={name}
            className="flex min-h-12.5 items-center gap-3 rounded-lg bg-muted px-3.5 text-muted-foreground"
          >
            <Icon className="size-5 shrink-0 text-panel-mark" />
            <span className="font-medium text-foreground">{name}</span>
            <span className="ml-auto flex flex-wrap items-center justify-end gap-x-3">
              <span className="font-mono text-sm">:{port}</span>
              <span className="flex items-center gap-1.5 text-success text-xs">
                <Dot />
                ready
              </span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-6">
        <p className="flex items-center justify-center gap-2 border-t pt-3 text-muted-foreground text-sm">
          <Zap className="size-4 shrink-0 text-panel-mark" />
          <span>
            Hot reload active at <span className="font-mono text-panel-mark">localhost:5173</span>
          </span>
        </p>
      </div>
    </GlassWindow>
  );
}

function InfrastructureRow({
  icon: Icon,
  name,
  status,
}: {
  icon: IconComponent;
  name: string;
  status: string;
}) {
  return (
    <div className="flex w-full max-w-xs items-center gap-2 rounded-lg bg-muted px-3.5 py-3 text-sm">
      <Icon className="size-5 shrink-0 text-panel-mark" />
      <span className="font-medium">{name}</span>
      <span className="ml-auto flex items-center gap-1.5 text-muted-foreground text-xs">
        <Dot />
        {status}
      </span>
    </div>
  );
}

function DeployVisual() {
  const connection = <div className="h-4 w-px bg-panel-mark/50" />;
  return (
    <GlassWindow
      bar={
        <>
          <Cloud className="size-4 text-panel-mark" />
          <span className="font-mono">Production Infrastructure</span>
          <span className="ml-auto font-medium text-panel-mark">Kubernetes</span>
        </>
      }
    >
      <div className="flex flex-col items-center gap-3">
        <InfrastructureRow icon={Globe} name="Load Balancer" status="Healthy" />
        {connection}
        <div className="flex flex-wrap justify-center gap-2">
          {[1, 2, 3].map((pod) => (
            <div
              key={pod}
              className="flex items-center gap-2 rounded-lg bg-muted p-3 font-mono text-xs"
            >
              <Server className="size-4 text-panel-mark" />
              pod-{pod}
              <Dot />
            </div>
          ))}
        </div>
        {connection}
        <InfrastructureRow icon={Database} name="PostgreSQL HA" status="Primary" />
      </div>
      <div className="mt-auto pt-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-4 text-muted-foreground text-xs">
          <span>
            Autoscaling: <span className="text-panel-mark">Active</span>
          </span>
          <span>
            High availability: <span className="text-panel-mark">Ready</span>
          </span>
          <span className="flex items-center gap-1.5">
            <Dot />
            All systems operational
          </span>
        </div>
      </div>
    </GlassWindow>
  );
}

const STEPS = [
  { key: 'create', command: 'carbon8 create', Visual: CreateVisual },
  { key: 'develop', command: 'carbon8 up', Visual: BuildVisual },
  { key: 'deploy', command: 'carbon8 deploy', Visual: DeployVisual },
] as const;

export function WorkflowSection() {
  const { t } = useTranslation();
  return (
    <Section id="workflow" tone="deep" className="py-23 md:py-34.5">
      <div className="mx-auto max-w-7xl">
        <FadeIn className="mb-10">
          <SectionHeading mark="teal" title={t('landing.workflow.headline')}>
            {t('landing.workflow.subheading')}
          </SectionHeading>
        </FadeIn>

        {/* The four parts of a step are rows of the outer grid, so they line up across the
            three columns. */}
        <div className="mx-auto grid max-w-2xl grid-cols-1 gap-14 xl:max-w-none xl:grid-cols-3 xl:gap-x-8 xl:gap-y-6">
          {STEPS.map(({ key, command, Visual }, i) => (
            <FadeIn
              key={key}
              delay={i * 120}
              className="grid grid-cols-1 gap-6 xl:row-span-4 xl:grid-rows-subgrid"
            >
              <div className="flex items-center gap-4">
                <span className="flex size-10 items-center justify-center rounded-[calc(var(--radius)*1.2)] bg-button font-semibold text-button-foreground text-xl">
                  {i + 1}
                </span>
                <h3 className="text-3xl tracking-[-0.035em]">
                  {t(`landing.workflow.${key}.label`)}
                </h3>
              </div>
              <p className="text-muted-foreground">{t(`landing.workflow.${key}.description`)}</p>
              <CommandBox command={command} />
              <Visual />
            </FadeIn>
          ))}
        </div>
      </div>
    </Section>
  );
}
