import { NAVIGATIONS, type Navigation } from '@shared/theme';
import { type SVGProps, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { cn } from '@/lib/utils';
import logoIconUrl from '../../assets/logo-icon.svg';

/** A box in the color of a panel class (index.css), so it follows the owner's colors. */
function Panel({ className, ...box }: SVGProps<SVGRectElement>) {
  return (
    <rect
      fill="var(--panel-from)"
      stroke="var(--panel-line)"
      className={cn('[rx:calc(var(--radius)*0.5)]', className)}
      {...box}
    />
  );
}

/** The gradient of `panel-brand`. An SVG cannot use the one from CSS. */
const BRAND = 'navigation-setting-brand';

function BrandGradient() {
  return (
    <svg aria-hidden="true" className="absolute size-0">
      <linearGradient id={BRAND} x2="1" y2="1">
        <stop stopColor="var(--panel-brand-from)" />
        <stop offset="1" stopColor="var(--panel-brand-to)" />
      </linearGradient>
    </svg>
  );
}

/** The same box as Panel, in the brand color. */
function BrandPanel(box: SVGProps<SVGRectElement>) {
  return <Panel className="panel-brand" fill={`url(#${BRAND})`} {...box} />;
}

/** The current link of a floating bar. */
function Current(circle: SVGProps<SVGCircleElement>) {
  return <circle r={8} fill={`url(#${BRAND})`} {...circle} />;
}

/** A name, drawn as a line. */
function Name(line: SVGProps<SVGRectElement>) {
  return <rect height={5} rx={2.5} className="fill-muted-foreground" {...line} />;
}

function Profile(circle: SVGProps<SVGCircleElement>) {
  return <circle r={5.5} className="fill-none stroke-border" {...circle} />;
}

/** What is next to the navigation: a greeting, four figures and two cards. */
function Page({ x, y, width }: { x: number; y: number; width: number }) {
  const gap = 8;
  const figure = { y: y + 33, width: (width - 3 * gap) / 4, height: 28 };
  const step = figure.width + gap;
  const card = (width - gap) / 2;
  return (
    <>
      <BrandPanel x={x} y={y} width={width} height={24} />
      <Panel className="panel-contrast" x={x} {...figure} />
      <Panel className="panel-accent" x={x + step} {...figure} />
      <BrandPanel x={x + 2 * step} {...figure} />
      <Panel className="panel-contrast" x={x + 3 * step} {...figure} />
      {[x, x + card + gap].map((left) => (
        <rect
          key={left}
          x={left}
          y={y + 70}
          width={card}
          height={108 - y}
          className="fill-card [rx:calc(var(--radius)*0.5)]"
        />
      ))}
    </>
  );
}

/** Docked navigation: a box with the frame's corners, cut off at the line next to it. */
function Docked({ className }: { className: string }) {
  return (
    <rect
      x={1}
      y={1}
      width={318}
      height={188}
      className={cn('fill-sidebar [rx:calc(var(--radius)*1.1)]', className)}
    />
  );
}

const logo = { href: logoIconUrl, width: 10, height: 11.6 };

const DRAWINGS: Record<Navigation, () => React.ReactNode> = {
  'docked-left': () => (
    <>
      <Docked className="[clip-path:inset(0_246.5px_0_0)]" />
      <image {...logo} x={13} y={12} />
      <Name x={27} y={15} width={24} />
      <rect
        x={11}
        y={33}
        width={50}
        height={13}
        className="fill-none stroke-border [rx:calc(var(--radius)*0.4)]"
      />
      <g className="panel-brand">
        <BrandPanel x={11} y={56} width={50} height={13} />
        <Name x={17} y={60} width={26} className="fill-foreground" />
      </g>
      <Name x={17} y={76} width={22} />
      <Name x={17} y={92} width={24} />
      <Profile cx={19} cy={172} />
      <path d="M72.5 1V189" className="stroke-border" />
      <Page x={88} y={14} width={216} />
    </>
  ),
  'docked-top': () => (
    <>
      <Docked className="[clip-path:inset(0_0_156.5px_0)]" />
      <image {...logo} x={14} y={11} />
      <g className="panel-brand">
        <BrandPanel x={33} y={9} width={40} height={15} />
        <Name x={40} y={14} width={26} className="fill-foreground" />
      </g>
      <Name x={82} y={14} width={24} />
      <Name x={115} y={14} width={28} />
      <Profile cx={300} cy={16.5} />
      <path d="M1 32.5H319" className="stroke-border" />
      <Page x={16} y={46} width={288} />
    </>
  ),
  'floating-left': () => (
    <>
      <g className="panel-contrast">
        <Panel x={10} y={10} width={30} height={170} className="[rx:var(--radius)]" />
        <image {...logo} x={20} y={18} />
        <Current cx={25} cy={78} />
        <circle cx={25} cy={97} r={3} className="fill-foreground/72" />
        <circle cx={25} cy={114} r={3} className="fill-foreground/72" />
        <Profile cx={25} cy={166} className="fill-none stroke-foreground/72" />
      </g>
      <Page x={56} y={14} width={248} />
    </>
  ),
  'floating-top': () => (
    <>
      <g className="panel-contrast">
        <Panel x={10} y={10} width={300} height={28} className="[rx:var(--radius)]" />
        <image {...logo} x={20} y={18} />
        <Current cx={143} cy={24} />
        <circle cx={162} cy={24} r={3} className="fill-foreground/72" />
        <circle cx={179} cy={24} r={3} className="fill-foreground/72" />
        <Profile cx={296} cy={24} className="fill-none stroke-foreground/72" />
      </g>
      <Page x={16} y={50} width={288} />
    </>
  ),
};

interface NavigationSettingProps {
  value: Navigation;
  onChange: (value: Navigation) => void;
}

/**
 * Where the navigation is, as four drawings of the app in its own colors.
 * Custom: Shadcn's radio group has no variant with a picture in each option.
 */
export function NavigationSetting({ value, onChange }: NavigationSettingProps) {
  const { t } = useTranslation();
  const id = useId();

  return (
    <Card>
      <CardHeader>
        <CardTitle id={id}>{t('theme.navigation.title')}</CardTitle>
      </CardHeader>
      <CardContent className="@container">
        <BrandGradient />
        <RadioGroup
          aria-labelledby={id}
          value={value}
          onValueChange={(picked) => onChange(picked as Navigation)}
          className="grid-cols-1 gap-2.5 @min-[14rem]:grid-cols-2 pointer-coarse:gap-2.5 @2xl:grid-cols-4 @2xl:gap-3.5"
        >
          {NAVIGATIONS.map((name) => {
            const Drawing = DRAWINGS[name];
            return (
              // biome-ignore lint/a11y/noLabelWithoutControl: the radio button is in it
              <label
                key={name}
                className="cursor-pointer rounded-xl border border-border-strong p-1.75 pb-2.5 transition-colors hover:bg-accent has-data-checked:border-primary has-data-checked:outline has-data-checked:-outline-offset-2 has-data-checked:outline-primary @2xl:p-2.25 @2xl:pb-3"
              >
                <svg viewBox="0 0 320 190" aria-hidden="true" className="w-full">
                  <rect
                    x={0.5}
                    y={0.5}
                    width={319}
                    height={189}
                    className="fill-(--page) stroke-border [rx:calc(var(--radius)*1.1)]"
                  />
                  <Drawing />
                </svg>
                <span className="mt-2.5 grid grid-cols-[auto_1fr] items-center gap-x-1.75 gap-y-1.25 @2xl:mx-0.5 @2xl:mt-3.5 @2xl:gap-x-2.5 @2xl:gap-y-0.5">
                  <RadioGroupItem
                    value={name}
                    aria-labelledby={`${id}-${name}`}
                    aria-describedby={`${id}-${name}-description`}
                    className="@2xl:size-4.5"
                  />
                  <span
                    id={`${id}-${name}`}
                    className="text-sm font-semibold @2xl:text-[0.9375rem]"
                  >
                    {t(`theme.navigation.${name}.name`)}
                  </span>
                  <span
                    id={`${id}-${name}-description`}
                    className="col-span-2 text-xs text-muted-foreground @2xl:col-span-1 @2xl:col-start-2 @2xl:text-[0.8125rem]"
                  >
                    {t(`theme.navigation.${name}.description`)}
                  </span>
                </span>
              </label>
            );
          })}
        </RadioGroup>
      </CardContent>
    </Card>
  );
}
