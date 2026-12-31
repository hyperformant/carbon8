import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import aiderLogo from '../assets/logos/aider.svg';
import antigravityLogo from '../assets/logos/antigravity.svg';
import boltLogo from '../assets/logos/bolt.svg';
import claudeLogo from '../assets/logos/claude-code.svg';
import copilotLogo from '../assets/logos/copilot.svg';
import cursorLogo from '../assets/logos/cursor.svg';
import geminiLogo from '../assets/logos/gemini-cli.svg';
import lovableLogo from '../assets/logos/lovable.svg';
import openaiLogo from '../assets/logos/openai-codex.svg';
import v0Logo from '../assets/logos/v0.svg';
import windsurfLogo from '../assets/logos/windsurf.svg';

const LOGO_ITEMS = [
  { src: claudeLogo, name: 'Claude Code', href: 'https://docs.anthropic.com/en/docs/claude-code' },
  { src: geminiLogo, name: 'Gemini CLI', href: 'https://github.com/google-gemini/gemini-cli' },
  { src: openaiLogo, name: 'OpenAI Codex', href: 'https://openai.com/codex/' },
  { src: antigravityLogo, name: 'Antigravity', href: 'https://antigravityai.org/' },
  { src: cursorLogo, name: 'Cursor', href: 'https://cursor.com' },
  { src: windsurfLogo, name: 'Windsurf', href: 'https://windsurf.com' },
  { src: boltLogo, name: 'Bolt', href: 'https://bolt.new' },
  { src: v0Logo, name: 'v0', href: 'https://v0.dev' },
  { src: lovableLogo, name: 'Lovable', href: 'https://lovable.dev' },
  { src: aiderLogo, name: 'Aider', href: 'https://aider.chat' },
  { src: copilotLogo, name: 'Copilot', href: 'https://github.com/features/copilot' },
];

/** The logos once. The strip shows them twice, so that it can run in a loop. */
function Logos({ copy = false }: { copy?: boolean }) {
  return (
    <ul
      aria-hidden={copy}
      className={cn(
        'flex shrink-0 motion-reduce:shrink motion-reduce:flex-wrap motion-reduce:justify-center',
        copy && 'motion-reduce:hidden'
      )}
    >
      {LOGO_ITEMS.map((item) => (
        <li key={item.name}>
          <a
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={copy ? -1 : undefined}
            className="group flex items-center gap-2.5 px-8 py-2.5 focus-visible:-outline-offset-2"
          >
            <img
              src={item.src}
              alt=""
              className="h-5 w-auto opacity-70 transition duration-300 group-hover:opacity-100 dark:brightness-0 dark:invert dark:group-hover:brightness-100 dark:group-hover:invert-0"
            />
            <span className="whitespace-nowrap font-medium text-muted-foreground text-sm transition-colors duration-300 group-hover:text-foreground">
              {item.name}
            </span>
          </a>
        </li>
      ))}
    </ul>
  );
}

export function LogoStrip() {
  const { t } = useTranslation();
  return (
    <section
      aria-label={t('landing.logos.label')}
      onFocus={({ target }) => {
        // Not on a mouse press: the logo would move away from under the pointer before the click.
        if (target.matches(':focus-visible')) {
          target.scrollIntoView({ block: 'nearest', inline: 'center' });
        }
      }}
      // A strip that stays scrolled runs out of logos before its loop ends.
      onBlur={({ currentTarget }) => {
        currentTarget.scrollLeft = 0;
      }}
      className="mx-auto max-w-7xl overflow-hidden py-6.75 mask-[linear-gradient(to_right,transparent,black_15%,black_85%,transparent)] has-focus-visible:mask-none motion-reduce:mask-none"
    >
      <div className="marquee-track flex w-max motion-reduce:w-auto">
        <Logos />
        <Logos copy />
      </div>
    </section>
  );
}
