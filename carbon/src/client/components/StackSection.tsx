import type { TablerIcon as IconComponent } from '@tabler/icons-react';
import {
  IconBucket,
  IconDatabase,
  IconDeviceSdCard,
  IconKey,
  IconMail,
  IconShieldLock,
} from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import cloudflareLogo from '../assets/logos/provider-cloudflare.svg';
import digitaloceanLogo from '../assets/logos/provider-digitalocean.svg';
import hetznerLogo from '../assets/logos/provider-hetzner.svg';
import linodeLogo from '../assets/logos/provider-linode.svg';
import scalewayLogo from '../assets/logos/provider-scaleway.svg';
import vultrLogo from '../assets/logos/provider-vultr.svg';
import dockerLogo from '../assets/logos/tech-docker.svg';
import fluxLogo from '../assets/logos/tech-flux.svg';
import framerLogo from '../assets/logos/tech-framer.svg';
import honoLogo from '../assets/logos/tech-hono.svg';
import i18nextLogo from '../assets/logos/tech-i18next.svg';
import kubernetesLogo from '../assets/logos/tech-kubernetes.svg';
import letsencryptLogo from '../assets/logos/tech-letsencrypt.svg';
import mdxLogo from '../assets/logos/tech-mdx.svg';
import postgresqlLogo from '../assets/logos/tech-postgresql.svg';
import pulumiLogo from '../assets/logos/tech-pulumi.svg';
import reactLogo from '../assets/logos/tech-react.svg';
import reactQueryLogo from '../assets/logos/tech-reactquery.svg';
import reactRouterLogo from '../assets/logos/tech-reactrouter.svg';
import redisLogo from '../assets/logos/tech-redis.svg';
import shadcnLogo from '../assets/logos/tech-shadcnui.svg';
import stripeLogo from '../assets/logos/tech-stripe.svg';
import swaggerLogo from '../assets/logos/tech-swagger.svg';
import tailwindLogo from '../assets/logos/tech-tailwindcss.svg';
import traefikLogo from '../assets/logos/tech-traefikproxy.svg';
import typescriptLogo from '../assets/logos/tech-typescript.svg';
import viteLogo from '../assets/logos/tech-vite.svg';
import wireguardLogo from '../assets/logos/tech-wireguard.svg';
import zodLogo from '../assets/logos/tech-zod.svg';
import { FadeIn } from './FadeIn';
import { SectionHeading } from './SectionHeading';
import { Section } from './ui/section';

/**
 * The stack as six outlined rows, from the app down to the servers, each with
 * its technologies as brand-mark chips.
 *
 * Tech names are product nouns and stay untranslated; layer labels come from
 * landing.stack in the locale file. Brand marks are vendored simple-icons
 * SVGs with the brand fill stamped in (see the provider-*.svg convention).
 * Features without a real brand mark keep Tabler icons.
 */

type LayerKey = 'app' | 'api' | 'integrations' | 'edge' | 'ops' | 'infra';

/** A chip is either an icon-fronted feature name or a brand-marked product;
 *  `badge` renders a muted mono affix (e.g. "add-on"). Brand marks keep their
 *  official colors. The `white` ones are drawn in white, which the light theme
 *  turns black. */
type Chip = (
  | { name: string; icon: IconComponent }
  | { name: string; img: string; white?: boolean }
) & {
  badge?: string;
};

const LAYERS: Array<{ key: LayerKey; tech: Chip[] }> = [
  {
    key: 'app',
    tech: [
      { name: 'React 19', img: reactLogo },
      { name: 'TypeScript', img: typescriptLogo },
      { name: 'React Router 8', img: reactRouterLogo },
      { name: 'Tailwind CSS', img: tailwindLogo },
      { name: 'Shadcn UI', img: shadcnLogo, white: true },
      { name: 'TanStack Query', img: reactQueryLogo },
      { name: 'Zod', img: zodLogo },
      { name: 'Framer Motion', img: framerLogo },
      { name: 'MDX', img: mdxLogo, white: true },
      { name: 'i18next', img: i18nextLogo },
      { name: 'Vite 8', img: viteLogo },
    ],
  },
  {
    key: 'api',
    tech: [
      { name: 'Hono', img: honoLogo },
      { name: 'Better Auth', icon: IconShieldLock },
      { name: 'PostgreSQL', img: postgresqlLogo },
      { name: 'Drizzle ORM', icon: IconDatabase },
      { name: 'Row-level security', icon: IconKey },
      { name: 'OpenAPI + Swagger docs', img: swaggerLogo },
      { name: 'Redis', img: redisLogo, badge: 'add-on' },
    ],
  },
  {
    key: 'integrations',
    tech: [
      { name: 'Stripe billing', img: stripeLogo },
      { name: 'OAuth sign-in', icon: IconKey },
      { name: 'SMTP email', icon: IconMail },
      { name: 'S3 object storage', icon: IconBucket },
    ],
  },
  {
    key: 'edge',
    tech: [
      { name: 'Traefik', img: traefikLogo },
      { name: "Let's Encrypt TLS", img: letsencryptLogo, white: true },
      { name: 'Cloudflare DNS', img: cloudflareLogo },
      { name: 'WireGuard', img: wireguardLogo, white: true },
    ],
  },
  {
    key: 'ops',
    tech: [
      { name: 'Docker', img: dockerLogo },
      { name: 'Kubernetes', img: kubernetesLogo },
      { name: 'Pulumi', img: pulumiLogo },
      { name: 'Flux GitOps', img: fluxLogo },
      { name: 'WAL-G backups', icon: IconDeviceSdCard },
    ],
  },
  {
    key: 'infra',
    tech: [
      { name: 'Hetzner', img: hetznerLogo },
      { name: 'DigitalOcean', img: digitaloceanLogo },
      { name: 'Linode', img: linodeLogo },
      { name: 'Vultr', img: vultrLogo },
      { name: 'Scaleway', img: scalewayLogo },
    ],
  },
];

export function StackSection() {
  const { t } = useTranslation();

  return (
    <Section id="stack" className="py-24 md:py-34.5">
      <FadeIn className="mb-12">
        <SectionHeading
          mark="teal"
          title={t('landing.stack.headline')}
          highlight={t('landing.stack.headlineHighlight')}
        >
          {t('landing.stack.subheading')}
        </SectionHeading>
      </FadeIn>

      <div className="mx-auto flex max-w-4xl flex-col gap-3">
        {LAYERS.map((layer) => (
          <FadeIn key={layer.key} className="rounded-xl border p-4">
            <h3 className="font-bold font-mono text-primary text-xs uppercase tracking-[0.15em]">
              {t(`landing.stack.layers.${layer.key}`)}
            </h3>
            <ul className="mt-3 flex flex-wrap gap-2">
              {layer.tech.map((item) => (
                <li
                  key={item.name}
                  className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium text-sm"
                >
                  {'img' in item ? (
                    <img
                      src={item.img}
                      alt=""
                      className={cn(
                        'size-4 shrink-0',
                        item.white && 'brightness-0 dark:brightness-100'
                      )}
                    />
                  ) : (
                    <item.icon className="size-4 shrink-0 text-primary" stroke={1.5} />
                  )}
                  {item.name}
                  {item.badge && (
                    <span className="font-mono font-normal text-[0.6rem] text-muted-foreground uppercase tracking-wider">
                      {item.badge}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </FadeIn>
        ))}
      </div>
    </Section>
  );
}
