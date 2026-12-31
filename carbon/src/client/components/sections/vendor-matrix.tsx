import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import digitaloceanLogo from '../../assets/logos/provider-digitalocean.svg';
import hetznerLogo from '../../assets/logos/provider-hetzner.svg';
import linodeLogo from '../../assets/logos/provider-linode.svg';
import scalewayLogo from '../../assets/logos/provider-scaleway.svg';
import vultrLogo from '../../assets/logos/provider-vultr.svg';
import { FadeIn } from '../FadeIn';
import { SectionHeading } from '../SectionHeading';
import { Badge } from '../ui/badge';
import { Section } from '../ui/section';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import perfData from './vendor-matrix-data.json';

/*
 * carbon8.dev-specific section of the Carbon8 page (pages/Carbon8Home.tsx);
 * shipped on purpose, crib freely.
 *
 * Vendor x deploy-scenario matrix with measured deploy times from
 * `vendor-matrix-data.json`, a generated copy of the root `docs/perf-data.json`
 * (never hand-edit). `tiers` mirrors each provider's `SUPPORTED_TIERS`
 * (src/lib/providers/*.js). tests/unit/metrics/readme-provider-coverage.test.ts
 * enforces both syncs. Cells: a timing if measured; "Coming soon" if
 * applicable but unmeasured or unbuilt; a dash if it never applies.
 */

type Support = 'yes' | 'beta' | 'soon' | 'no';

const TIERS = [
  { key: 'compose', label: 'Compose', note: 'single server' },
  { key: 'compose-ha', label: 'Compose HA', note: '2 region replication' },
  { key: 'k8s', label: 'Kubernetes', note: 'autoscaling' },
  { key: 'k8s-ha', label: 'Kubernetes HA', note: 'autoscaling / multi-region' },
] as const;

type TierKey = (typeof TIERS)[number]['key'];

// Compose HA is measured and supported on every provider, but the grid shows
// the three modes the homepage presents. Its values stay in each provider's
// `tiers` (the census mirrors SUPPORTED_TIERS) and in HA_TIERS below.
const DISPLAYED_TIERS = TIERS.filter((t) => t.key !== 'compose-ha');

interface ProviderRow {
  /** Provider registry key: must match src/lib/providers/*.js and perf-data. */
  id: string;
  name: string;
  /** Official mark (Simple Icons, CC0), brand fill baked into the SVG. */
  logo: string;
  badge?: string;
  tiers: Record<TierKey, Support>;
}

const PROVIDERS: ProviderRow[] = [
  {
    id: 'hetzner',
    name: 'Hetzner Cloud',
    logo: hetznerLogo,
    tiers: { compose: 'yes', 'compose-ha': 'yes', k8s: 'yes', 'k8s-ha': 'yes' },
  },
  {
    id: 'digitalocean',
    name: 'DigitalOcean',
    logo: digitaloceanLogo,
    tiers: { compose: 'yes', 'compose-ha': 'yes', k8s: 'yes', 'k8s-ha': 'yes' },
  },
  {
    id: 'linode',
    name: 'Linode',
    logo: linodeLogo,
    badge: 'New',
    tiers: { compose: 'yes', 'compose-ha': 'yes', k8s: 'yes', 'k8s-ha': 'yes' },
  },
  {
    id: 'vultr',
    name: 'Vultr',
    logo: vultrLogo,
    badge: 'New',
    tiers: { compose: 'yes', 'compose-ha': 'yes', k8s: 'yes', 'k8s-ha': 'yes' },
  },
  {
    id: 'scaleway',
    name: 'Scaleway',
    logo: scalewayLogo,
    badge: 'New',
    tiers: { compose: 'yes', 'compose-ha': 'yes', k8s: 'yes', 'k8s-ha': 'yes' },
  },
];

// ---------------------------------------------------------------------------
// Measured timings, read from the generated data copy
// ---------------------------------------------------------------------------

interface PerfScenario {
  deploy?: number;
  'warm-deploy'?: number;
  backup?: number;
  restore?: number;
  scale?: number;
  /** Not emitted by CI yet; the failover tab reads it the day it appears. */
  failover?: number;
  destroy?: number;
}

const SCENARIOS: Record<string, Record<string, PerfScenario> | undefined> = Object.fromEntries(
  Object.entries(
    perfData.providers as Record<string, { scenarios: Record<string, PerfScenario> }>
  ).map(([id, entry]) => [id, entry.scenarios])
);

function formatDuration(ms: number): string {
  if (ms < 1_000) return `${Math.round(ms)}ms`;
  const totalSeconds = ms / 1_000;
  if (totalSeconds < 60) return `${totalSeconds.toFixed(1)}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  const carry = Math.floor(seconds / 60);
  return `${minutes + carry}m ${seconds % 60}s`;
}

// ---------------------------------------------------------------------------
// Cells
// ---------------------------------------------------------------------------

/** The perf-tracked CLI commands; two tabs show timing pairs. */
type StepKey = 'deploy' | 'backup-restore' | 'scale' | 'failover' | 'destroy';
const STEP_TABS: Array<{ key: StepKey; label: string }> = [
  { key: 'deploy', label: 'deploy' },
  { key: 'backup-restore', label: 'backup / restore' },
  { key: 'scale', label: 'scale' },
  { key: 'failover', label: 'failover' },
  { key: 'destroy', label: 'destroy' },
];

/** Pair tabs: [top, bottom] timing keys, plus the row-key labels for each. */
const PAIRS: Partial<Record<StepKey, [keyof PerfScenario, keyof PerfScenario]>> = {
  deploy: ['deploy', 'warm-deploy'],
  'backup-restore': ['backup', 'restore'],
};
const PAIR_LABELS: Partial<Record<StepKey, [string, string]>> = {
  deploy: ['New Deploy', 'Redeploy'],
  'backup-restore': ['Backup', 'Restore'],
};

/** Failover is an HA capability; it never applies to the single-* tiers. */
const HA_TIERS: ReadonlySet<TierKey> = new Set(['compose-ha', 'k8s-ha']);

/** Every cell is this high, so the table keeps its height whichever command is selected. */
const CELL = 'flex h-[2.45rem] flex-col items-center justify-center';

function Pill({ children }: { children: ReactNode }) {
  return (
    <Badge variant="filled" className="h-5 px-2.5 text-[0.6rem] uppercase tracking-wide">
      {children}
    </Badge>
  );
}

function Cell({
  support,
  timings,
  step,
  tier,
}: {
  support: Support;
  timings?: PerfScenario;
  step: StepKey;
  tier: TierKey;
}) {
  // A command that can never apply to this tier is a dash whatever the
  // support state: "coming soon" is reserved for cells that will one day
  // hold a number.
  if (support === 'no' || (step === 'failover' && !HA_TIERS.has(tier)))
    return <span className={CELL}>–</span>;
  if (support === 'beta') {
    return (
      <span className={CELL}>
        <Pill>Beta</Pill>
      </span>
    );
  }

  // Supported: lead with the measured timing(s) when this scenario has a
  // green CI baseline; "coming soon" otherwise. The applicable-but-unmeasured
  // cell (e.g. failover, which CI does not emit timings for yet) makes the
  // same promise as an unbuilt scenario: a number is on its way. Pair tabs
  // (deploy, backup/restore) stack two times, labeled once per table by the
  // row key; the rest are a single time.
  const keys = PAIRS[step] ?? [step as keyof PerfScenario];
  if (support === 'soon' || keys.every((key) => timings?.[key] == null)) {
    return (
      <span className={CELL}>
        <Pill>Coming soon</Pill>
      </span>
    );
  }
  return (
    <span className={`${CELL} gap-2.5`}>
      {keys.map((key) => {
        const time = timings?.[key];
        return (
          <span key={key} className="font-semibold text-[0.95rem] tabular-nums leading-[1.05]">
            {time == null ? '–' : formatDuration(time)}
          </span>
        );
      })}
    </span>
  );
}

/** Once-per-table timing-pair key, aligned to the stacked pair in every cell. */
function RowKey({ labels }: { labels: [string, string] }) {
  return (
    <span className={`${CELL} items-end gap-2.5 text-muted-foreground`}>
      {labels.map((label) => (
        <span
          key={label}
          className="flex h-[1rem] items-center whitespace-nowrap font-semibold text-[0.65rem] uppercase tracking-wider"
        >
          {label}
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Section
// ---------------------------------------------------------------------------

export default function VendorMatrix() {
  const { t } = useTranslation();
  const [step, setStep] = useState<StepKey>('deploy');
  const pair = PAIR_LABELS[step];
  return (
    <Section id="performance" tone="accent" className="py-12 md:py-30 lg:px-6">
      {/* Leads with the measurement, not the ideology. The Sovereign and Agnostic argument
          lives in the pillars section above, and making it twice would weaken both. */}
      <FadeIn>
        <SectionHeading eyebrow="Performance" title="Fast Automated DevOps.">
          <span className="block text-balance max-md:text-base">
            Carbon8 CLI commands are constantly tested and optimized for speed and reliability on
            real infrastructure.
          </span>
        </SectionHeading>
      </FadeIn>

      {/* One tab per perf-tracked CLI command; the table below re-reads the same generated
          data for whichever command is selected. */}
      <Tabs
        value={step}
        onValueChange={(value: StepKey) => setStep(value)}
        className="mx-auto mt-10 max-w-5xl gap-6 sm:mt-12 sm:gap-8"
      >
        <TabsList
          aria-label="CLI command"
          className="mx-auto flex-wrap gap-2 border-0 p-0 group-data-horizontal/tabs:h-auto"
        >
          {STEP_TABS.map((tab) => (
            <TabsTrigger
              key={tab.key}
              value={tab.key}
              className="h-auto flex-none rounded-md border border-border-strong px-4 py-1.5 font-mono font-normal text-foreground hover:bg-accent-strong active:border-current pointer-coarse:before:-inset-y-1"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* The panel scrolls sideways, not the page. It takes the focus itself, so the arrow
            keys scroll it too. */}
        <div className="glass rounded-[calc(var(--radius)*1.6)]">
          <TabsContent value={step} className="overflow-x-auto rounded-[inherit] text-base">
            {/* On a phone it leaves out what is not a name or a time, so that the first times show
                without scrolling, and the next column looks in from the side. */}
            <table className="w-full sm:min-w-[39rem]">
              <thead>
                <tr className="text-muted-foreground text-xs uppercase tracking-wide">
                  <th className="py-5 pr-0 pl-3 text-left font-semibold sm:px-6">Provider</th>
                  {/* Row-key column. Fixed width so the timing columns sit in
                      the same place whether or not a tab renders the key. */}
                  <th className="w-[5.8rem] min-w-[5.8rem] max-sm:hidden" />
                  {DISPLAYED_TIERS.map(({ key, label, note }) => (
                    <th key={key} className="whitespace-nowrap px-1.5 py-5 font-semibold sm:px-4">
                      {label}
                      <Badge
                        variant="filled"
                        className="mx-auto mt-1.5 flex h-5.5 px-2 normal-case tracking-normal sm:px-3"
                      >
                        {note}
                      </Badge>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PROVIDERS.map((p, i) => (
                  <tr key={p.id} className="border-t">
                    <td className="py-4 pr-0 pl-3 sm:px-6">
                      <div className="flex items-center gap-2 font-semibold text-sm sm:gap-3">
                        {/* White, so a logo keeps its own colors on the panel. */}
                        <img
                          src={p.logo}
                          alt=""
                          className="size-8 shrink-0 rounded-md bg-white p-1.5"
                        />
                        {/* min-width spans the longest name so every row's
                            badge starts at the same x. */}
                        <span className="sm:min-w-28">{p.name}</span>
                        {p.badge && (
                          <Badge
                            variant="filled"
                            className="h-4 px-1.5 font-bold text-[0.6rem] uppercase tracking-wide max-sm:hidden"
                          >
                            {p.badge}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-4 pr-1 pl-2 max-sm:hidden">
                      {/* The key reads once, on the top row; the alignment
                          carries it for the rows below. Only the pair tabs
                          need it. */}
                      {i === 0 && pair && <RowKey labels={pair} />}
                    </td>
                    {DISPLAYED_TIERS.map(({ key }) => (
                      <td key={key} className="px-1.5 py-4 sm:px-4">
                        <Cell
                          support={p.tiers[key]}
                          timings={SCENARIOS[p.id]?.[key]}
                          step={step}
                          tier={key}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabsContent>
        </div>
      </Tabs>

      <p className="mt-5 text-balance text-center text-muted-foreground text-sm">
        {pair && (
          <span className="block sm:hidden">
            {t('landing.performance.pair', { first: pair[0], second: pair[1] })}
          </span>
        )}
        – Not applicable
      </p>
    </Section>
  );
}
