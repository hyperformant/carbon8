import {
  IconTrendingDown as TrendingDown,
  IconTrendingUp as TrendingUp,
} from '@tabler/icons-react';
import { type ComponentType, type CSSProperties, lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

// The chart library is large, so only a card that has a trend loads it.
const KpiTrend = lazy(() => import('./KpiTrend'));

export interface KpiCardProps {
  label: string;
  /** Undefined when it could not be loaded: the card says that instead of the hint. */
  value: string | undefined;
  icon: ComponentType<{ className?: string }>;
  loading?: boolean;
  /** Puts the card on a panel. Without it the card is outlined. */
  tone?: 'contrast' | 'accent' | 'brand';
  /** `lg` is the large number of the admin pages. */
  size?: 'default' | 'lg';
  /** The line under the value. */
  hint?: string;
  /** Puts an arrow up (true) or down (false) before the hint. */
  positive?: boolean;
  /** Counts in order of time, drawn along the bottom edge. */
  trend?: number[];
}

/** One headline number, on the dashboard and the admin pages. */
export function KpiCard({
  label,
  value,
  icon: Icon,
  loading,
  tone,
  size = 'default',
  hint,
  positive,
  trend,
}: KpiCardProps) {
  const { t } = useTranslation();
  const large = size === 'lg';
  const missing = value === undefined;
  const Arrow = positive ? TrendingUp : TrendingDown;
  const showArrow = positive !== undefined && !loading && !missing;

  return (
    <Card className={cn('relative', tone && `panel-${tone}`)}>
      <CardHeader className="pb-1">
        <div className="flex items-center justify-between gap-2">
          <CardDescription
            className={cn('text-xs font-medium tracking-wide uppercase', large && 'sm:text-sm')}
          >
            {label}
          </CardDescription>
          {/* Up to 8px around the icon on both sides, unless the label needs the room. */}
          <span className="flex h-8 max-w-8 shrink-0 grow basis-4 items-center justify-center text-muted-foreground">
            <Icon className="size-4 shrink-0" />
          </span>
        </div>
      </CardHeader>
      <CardContent className={large ? '@container pb-3' : 'pb-4'}>
        {loading ? (
          <Skeleton className={cn('w-24 rounded-md', large ? 'h-12' : 'mt-1 mb-1.5 h-6')} />
        ) : (
          <p
            className={cn(
              'tracking-tight',
              // A long number gets smaller instead of running out of the card: a character
              // of this face is about half as wide as its font size.
              large
                ? 'text-[min(3rem,calc(100cqi/var(--length)/0.51))]/[3rem] font-bold tabular-nums'
                : 'truncate text-2xl font-semibold'
            )}
            style={{ '--length': value?.length ?? 1 } as CSSProperties}
          >
            {value ?? '–'}
          </p>
        )}
        <div
          className={cn(
            'flex items-center gap-1 text-xs text-muted-foreground',
            // As high without a hint, so the page does not move when the value arrives.
            large ? 'mt-1.5 min-h-5 font-medium' : 'mt-0.5 min-h-4',
            // Green and red do not read on a panel, so there it keeps the second text color.
            showArrow && !tone && (positive ? 'text-success' : 'text-destructive')
          )}
        >
          {showArrow && <Arrow className="size-3 shrink-0" />}
          {loading ? (
            <Skeleton className="h-4 w-32 max-w-full rounded-md" />
          ) : (
            <span className={cn(!large && 'truncate')}>
              {missing ? t('common.notLoaded') : hint}
            </span>
          )}
        </div>
      </CardContent>
      {/* As high as the padding under the text, so it covers nothing and nothing moves when it arrives. */}
      {trend && !loading && (
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-9">
          <Suspense fallback={null}>
            <KpiTrend counts={trend} />
          </Suspense>
        </div>
      )}
    </Card>
  );
}
