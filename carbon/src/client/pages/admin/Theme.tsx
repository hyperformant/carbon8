import { HEX_COLOR, RADII, scrollSeconds, THEME_COLORS, THEME_DEFAULTS } from '@shared/theme';
import { IconLoader2 as Loader2, IconMoon as Moon, IconSun as Sun } from '@tabler/icons-react';
import { useTheme } from 'next-themes';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavigationSetting } from '@/components/admin/NavigationSetting';
import { ContentPanel } from '@/components/ContentPanel';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useAppTheme, useChangeAppTheme } from '@/hooks/api';
import { nearestFamily, TAILWIND_COLORS } from '@/lib/tailwind-colors';
import { cn } from '@/lib/utils';

type ThemeColor = (typeof THEME_COLORS)[number];

/** The families of the palette: the colors, then the five grays it begins with. */
const FAMILIES = [...TAILWIND_COLORS.slice(5), ...TAILWIND_COLORS.slice(0, 5)];

/** Eleven in a row, as many as a family has shades. For a finger, as many as fit at 44px. */
const SWATCHES =
  'grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5 @xl:grid-cols-11 pointer-fine:@xs:grid-cols-11';

interface SwatchProps {
  color: string;
  name: string;
  chosen: boolean;
  onClick: () => void;
}

function Swatch({ color, name, chosen, onClick }: SwatchProps) {
  return (
    <button
      type="button"
      title={name}
      aria-pressed={chosen}
      onClick={onClick}
      style={{ backgroundColor: color }}
      className={cn(
        'aspect-square rounded-md border border-border-strong',
        // Inside, because the focus ring is outside. One of its two lines shows on any color.
        chosen && 'border-2 border-foreground ring-2 ring-inset ring-background'
      )}
    />
  );
}

export default function AdminTheme() {
  const { t } = useTranslation();
  const { resolvedTheme, setTheme } = useTheme();
  const { data, isError, isFetching, isFetchedAfterMount, refetch } = useAppTheme({
    refetchOnMount: 'always',
  });
  const { change, reset } = useChangeAppTheme();
  const [selected, setSelected] = useState<ThemeColor>('primary');
  // What is typed in the hex field, which is not a color yet.
  const [typed, setTyped] = useState<string>();

  const theme = { ...THEME_DEFAULTS, ...data };
  const isDark = resolvedTheme === 'dark';

  const color = theme[selected];
  const family = nearestFamily(color);

  const selectColor = (key: ThemeColor) => {
    setSelected(key);
    setTyped(undefined);
  };

  const pickColor = (hex: string) => {
    change({ [selected]: hex });
    setTyped(undefined);
  };

  const typeColor = (text: string) => {
    setTyped(text);
    const hex = text.trim().toLowerCase().replace(/^#?/, '#');
    if (HEX_COLOR.test(hex)) change({ [selected]: hex });
  };

  const radiusLabel = (radius: string) => {
    if (radius === '0px') return t('theme.radiusSharp');
    if (radius === THEME_DEFAULTS.radius) return t('theme.radiusDefault', { radius });
    return radius;
  };

  // The controls wait for a fresh read, so they show what is saved now and not
  // what this tab loaded hours ago.
  const isLoading = isFetching || !isFetchedAfterMount;
  if (isLoading || isError) {
    return (
      <>
        <PageHeader title={t('theme.title')} description={t('theme.description')} />
        <ContentPanel variant="wide">
          <div className="flex flex-col items-center justify-center gap-4 py-12">
            {isLoading ? (
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            ) : (
              <>
                <p role="alert" className="text-sm text-destructive">
                  {t('theme.loadFailed')}
                </p>
                <Button variant="outline" size="sm" onClick={() => refetch()}>
                  {t('theme.tryAgain')}
                </Button>
              </>
            )}
          </div>
        </ContentPanel>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t('theme.title')} description={t('theme.description')} />

      <ContentPanel variant="wide">
        <NavigationSetting
          value={theme.navigation}
          onChange={(navigation) => change({ navigation })}
        />
        <Card>
          <CardHeader>
            <CardTitle>{t('theme.look')}</CardTitle>
            {/* To look at the colors in the other theme. */}
            <CardAction>
              <button
                type="button"
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                className="relative tap-area flex items-center gap-2 rounded-4xl border border-border-strong px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent-strong hover:text-foreground"
              >
                {isDark ? (
                  <>
                    <Moon className="size-3.5" />
                    {t('theme.darkMode')}
                  </>
                ) : (
                  <>
                    <Sun className="size-3.5" />
                    {t('theme.lightMode')}
                  </>
                )}
              </button>
            </CardAction>
          </CardHeader>
          <CardContent className="@container">
            <div className="grid grid-cols-1 gap-x-10 gap-y-6 @2xl:grid-cols-[2fr_3fr]">
              <div className="space-y-1.5">
                {THEME_COLORS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={selected === key}
                    onClick={() => selectColor(key)}
                    className="flex min-h-11 w-full flex-wrap items-center gap-x-3 rounded-md border-2 border-transparent px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-accent aria-pressed:border-primary forced-colors:not-aria-pressed:border-[Canvas]"
                  >
                    <span
                      className="size-6 shrink-0 rounded-sm border border-border-strong"
                      style={{ backgroundColor: theme[key] }}
                    />
                    <span className="flex-1 font-medium">{t(`theme.colorSlots.${key}`)}</span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">
                      {theme[key]}
                    </span>
                  </button>
                ))}
              </div>

              <section aria-labelledby="picked-color" className="@container space-y-4">
                <div>
                  <h2 id="picked-color" className="font-medium">
                    {t(`theme.colorSlots.${selected}`)}
                  </h2>
                  <p className="text-muted-foreground">{t(`theme.colorUses.${selected}`)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <div className="relative size-9 pointer-coarse:size-11 shrink-0 rounded-md has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
                    <div
                      className="size-full rounded-md border border-border-strong"
                      style={{ backgroundColor: color }}
                    />
                    <input
                      type="color"
                      aria-label={t('theme.colorPicker')}
                      value={color}
                      onChange={(e) => pickColor(e.target.value)}
                      className="absolute inset-0 size-full cursor-pointer opacity-0"
                    />
                  </div>
                  <Input
                    aria-label={t('theme.hexValue')}
                    value={typed ?? color}
                    onChange={(e) => typeColor(e.target.value)}
                    onBlur={() => setTyped(undefined)}
                    placeholder="#000000"
                    className="font-mono"
                  />
                </div>
                <fieldset className={SWATCHES}>
                  <legend className="mb-2 text-xs text-muted-foreground">
                    {t('theme.palette')}
                  </legend>
                  {FAMILIES.map(({ name, shades }) => (
                    <Swatch
                      key={name}
                      color={shades[5].hex}
                      name={name}
                      chosen={name === family.name}
                      onClick={() => pickColor(shades[5].hex)}
                    />
                  ))}
                </fieldset>
                <fieldset className={SWATCHES}>
                  <legend className="mb-2 text-xs text-muted-foreground">
                    {t('theme.shades', { color: family.name })}
                  </legend>
                  {family.shades.map(({ name, hex }) => (
                    <Swatch
                      key={name}
                      color={hex}
                      name={`${name} (${hex})`}
                      chosen={hex === color}
                      onClick={() => pickColor(hex)}
                    />
                  ))}
                </fieldset>
              </section>

              <Separator className="@2xl:col-span-2" />

              <div className="space-y-3">
                <h2 className="font-medium">{t('theme.borderRadius')}</h2>
                <Select
                  value={theme.radius}
                  onValueChange={(radius) => {
                    if (radius) change({ radius });
                  }}
                >
                  <SelectTrigger className="w-full" aria-label={t('theme.borderRadius')}>
                    <span>{radiusLabel(theme.radius)}</span>
                  </SelectTrigger>
                  <SelectContent>
                    {RADII.map((radius) => (
                      <SelectItem key={radius} value={radius}>
                        {radiusLabel(radius)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="font-medium">{t('theme.smoothScrolling')}</h2>
                  <Switch
                    aria-label={t('theme.smoothScrollEnabled')}
                    checked={theme.smoothScrollEnabled}
                    onCheckedChange={(checked) => change({ smoothScrollEnabled: checked })}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-4">
                  <span id="smooth-scroll-intensity" className="text-muted-foreground">
                    {t('theme.smoothScrollIntensity')}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {t('theme.smoothScrollDuration', {
                      value: scrollSeconds(theme.smoothScrollIntensity).toFixed(1),
                    })}
                  </span>
                </div>
                <Slider
                  aria-labelledby="smooth-scroll-intensity"
                  value={[theme.smoothScrollIntensity]}
                  onValueChange={(value) => {
                    if (Array.isArray(value)) change({ smoothScrollIntensity: value[0] });
                  }}
                  min={0}
                  max={100}
                  step={5}
                  disabled={!theme.smoothScrollEnabled}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Button
          variant="outline"
          onClick={() => {
            reset();
            setTyped(undefined);
          }}
        >
          {t('theme.resetToDefaults')}
        </Button>
      </ContentPanel>
    </>
  );
}
