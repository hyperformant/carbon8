import {
  IconArrowRight as ArrowRight,
  IconCheck as Check,
  IconCircleCheck as CircleCheck,
  IconX as X,
} from '@tabler/icons-react';
import { Children, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { Badge } from './ui/badge';
import { buttonVariants } from './ui/button';

const TONES = ['panel-pale', 'panel-accent', 'panel-brand'];

export interface PriceCardProps {
  /** Its place among the plans. The three colors take turns, however many plans there are. */
  index: number;
  name: string;
  icon?: ReactNode;
  description?: string | null;
  price: ReactNode;
  features: { text: string; included: boolean }[];
  cta: { label: string; href: string };
  /** Its button is the filled one. */
  popular?: boolean;
  /**
   * `full` (/pricing) lists every feature, also what the plan leaves out, then the button.
   * `short` (the home page) has the button and a note first, then a few features.
   */
  layout?: 'full' | 'short';
  note?: string;
}

/** One plan, on the home page and on /pricing. */
export function PriceCard({
  index,
  name,
  icon,
  description,
  price,
  features,
  cta,
  popular = false,
  layout = 'full',
  note,
}: PriceCardProps) {
  const { t } = useTranslation();
  const short = layout === 'short';
  const Name = short ? 'h3' : 'h2';
  const Included = short ? CircleCheck : Check;

  const button = (
    <Link
      to={cta.href}
      className={cn(
        buttonVariants({ variant: popular ? 'default' : 'outline', size: 'lg' }),
        'w-full'
      )}
    >
      {cta.label}
      {!short && <ArrowRight className="ml-1" />}
    </Link>
  );

  return (
    <div
      className={cn(
        'relative flex flex-col rounded-[calc(var(--radius)*2)] border',
        short ? 'p-7.75 sm:max-md:px-6' : 'p-5.5 lg:p-7',
        TONES[index % TONES.length]
      )}
    >
      {popular && !short && (
        <Badge className="absolute -top-2.75 left-1/2 h-6.25 -translate-x-1/2 border-transparent bg-foreground px-3 text-background">
          {t('pricing.popular')}
        </Badge>
      )}

      <Name className="wrap-anywhere flex items-center gap-2 text-[1.22rem] leading-normal tracking-[-0.02em]">
        {icon}
        {name}
      </Name>
      {description && (
        // Room for two lines wherever cards stand side by side and one of them needs both, so
        // the prices of a row are at one height.
        <p
          className={cn('mt-2 text-muted-foreground text-sm sm:min-h-10.5', !short && 'xl:min-h-0')}
        >
          {description}
        </p>
      )}
      <div
        className={cn(
          'font-semibold tracking-[-0.04em]',
          short ? 'my-7 text-[3.33rem] leading-none' : 'mt-3.5 mb-6 text-4xl'
        )}
      >
        {price}
      </div>

      {short && (
        <>
          {button}
          {note && (
            <p className="mt-7 max-w-49 text-muted-foreground text-sm sm:min-h-10.5">{note}</p>
          )}
          <hr className="my-6" />
        </>
      )}

      <ul className={cn('flex flex-col text-sm', short ? 'gap-2' : 'mb-8 flex-1 gap-3')}>
        {features.map(({ text, included }) => (
          <li key={text} className={cn('flex gap-2.5', !included && 'text-panel-faint')}>
            {included ? (
              <Included className="mt-0.5 size-4 shrink-0" />
            ) : (
              <X className="mt-0.5 size-4 shrink-0" />
            )}
            <span>
              {!included && <span className="sr-only">{t('pricing.notIncluded')} </span>}
              {text}
            </span>
          </li>
        ))}
      </ul>

      {!short && button}
    </div>
  );
}

/**
 * Any number of price cards: four stand in one row (two and two until there is room), more
 * than four in rows of three. A row that is not full is centered. `--gap` is the space between them.
 */
export function PriceCards({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'mx-auto flex flex-wrap justify-center gap-(--gap) [--cols:1] [--gap:1.5rem] sm:[--cols:2]',
        Children.count(children) === 4 ? 'xl:[--cols:4]' : 'lg:[--cols:3]',
        '*:w-[calc((100%-(var(--cols)-1)*var(--gap))/var(--cols))]',
        className
      )}
    >
      {children}
    </div>
  );
}
