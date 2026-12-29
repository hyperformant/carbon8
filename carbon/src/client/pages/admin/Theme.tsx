import { HEX_COLOR, RADII, THEME_COLORS, THEME_DEFAULTS } from '@shared/theme';
import { IconLoader2 as Loader2, IconMoon as Moon, IconSun as Sun } from '@tabler/icons-react';
import { useTheme } from 'next-themes';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ContentPanel } from '@/components/ContentPanel';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { useAppTheme, useChangeAppTheme } from '@/hooks/api';
import { TAILWIND_COLORS } from '@/lib/tailwind-colors';
import { cn } from '@/lib/utils';

type ThemeColor = (typeof THEME_COLORS)[number];

export default function AdminTheme() {
  const { t } = useTranslation();
  const { resolvedTheme, setTheme } = useTheme();
  const { data, isError, isFetching, isFetchedAfterMount, refetch } = useAppTheme({
    refetchOnMount: 'always',
  });
  const { change, reset } = useChangeAppTheme();
  const [selected, setSelected] = useState<ThemeColor | null>(null);
  // What the hex field shows, which while typing is not a color yet.
  const [hexInput, setHexInput] = useState('');

  const theme = { ...THEME_DEFAULTS, ...data };
  const isDark = resolvedTheme === 'dark';

  const selectColor = (key: ThemeColor) => {
    setSelected(key);
    setHexInput(theme[key]);
  };

  const pickColor = (text: string) => {
    setHexInput(text);
    const hex = text.trim().toLowerCase();
    if (selected && HEX_COLOR.test(hex)) change({ [selected]: hex });
  };

  const handleReset = () => {
    reset();
    setSelected(null);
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
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          {/* Left Column - Settings */}
          <div className="space-y-6">
            {/* Colors, with a toggle to look at them in the other theme */}
            <Card>
              <CardHeader>
                <CardTitle>{t('theme.colors')}</CardTitle>
                <CardAction>
                  <button
                    type="button"
                    onClick={() => setTheme(isDark ? 'light' : 'dark')}
                    className="relative tap-area flex items-center gap-2 rounded-4xl border border-border-strong px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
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
              <CardContent className="space-y-1">
                {THEME_COLORS.map((key) => {
                  const isActive = selected === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => selectColor(key)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-md px-3 py-2 pointer-coarse:min-h-11 text-left text-sm transition-colors hover:bg-accent',
                        isActive && 'ring-1 ring-primary'
                      )}
                    >
                      <div
                        className="size-4 shrink-0 rounded-[calc(var(--radius)*0.4)] border border-border-strong"
                        style={{ backgroundColor: theme[key] }}
                      />
                      <span className="flex-1 font-medium">{t(`theme.colorSlots.${key}`)}</span>
                      <span className="shrink-0 text-xs text-muted-foreground font-mono">
                        {theme[key]}
                      </span>
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            {/* Border Radius */}
            <Card>
              <CardHeader>
                <CardTitle>{t('theme.borderRadius')}</CardTitle>
              </CardHeader>
              <CardContent>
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
              </CardContent>
            </Card>
            {/* Smooth Scrolling */}
            <Card>
              <CardHeader>
                <CardTitle>{t('theme.smoothScrolling')}</CardTitle>
                <CardAction>
                  <Switch
                    aria-label={t('theme.smoothScrollEnabled')}
                    checked={theme.smoothScrollEnabled}
                    onCheckedChange={(checked) => change({ smoothScrollEnabled: checked })}
                  />
                </CardAction>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between text-sm">
                  <span id="smooth-scroll-intensity" className="text-muted-foreground">
                    {t('theme.smoothScrollIntensity')}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {t('theme.smoothScrollDuration', {
                      value: ((theme.smoothScrollIntensity / 100) * 2.0).toFixed(1),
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
              </CardContent>
            </Card>
            {/* Reset Button */}
            <Button variant="outline" onClick={handleReset}>
              {t('theme.resetToDefaults')}
            </Button>
          </div>

          {/* Right Column - Color Picker */}
          <div>
            {selected ? (
              <Card className="sticky top-6">
                <CardHeader>
                  <CardTitle>{t(`theme.colorSlots.${selected}`)}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Color swatch + hex input + native picker */}
                  <div className="flex items-center gap-3">
                    <div className="relative size-9 pointer-coarse:size-11 shrink-0 rounded-md has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring">
                      <div
                        className="size-full rounded-md border border-border-strong"
                        style={{ backgroundColor: theme[selected] }}
                      />
                      <input
                        type="color"
                        aria-label={t('theme.colorPicker')}
                        value={theme[selected]}
                        onChange={(e) => pickColor(e.target.value)}
                        className="absolute inset-0 size-full cursor-pointer opacity-0"
                      />
                    </div>
                    <Input
                      aria-label={t('theme.hexValue')}
                      value={hexInput}
                      onChange={(e) => pickColor(e.target.value)}
                      placeholder="#000000"
                      className="font-mono"
                    />
                  </div>

                  {/* Tailwind Colors Grid */}
                  <div>
                    <h3 className="mb-3 text-sm font-semibold">{t('theme.tailwindColors')}</h3>
                    <div className="space-y-2">
                      {TAILWIND_COLORS.map((family) => (
                        <div key={family.name} className="flex flex-wrap items-center gap-1.5">
                          <span className="w-16 shrink-0 text-xs text-muted-foreground capitalize pointer-coarse:w-full">
                            {family.name}
                          </span>
                          <div className="flex flex-wrap gap-0.5 pointer-coarse:gap-2">
                            {family.shades.map((shade) => {
                              const isSelected = theme[selected] === shade.hex;
                              return (
                                <button
                                  key={shade.shade}
                                  type="button"
                                  title={`${shade.name} (${shade.hex})`}
                                  aria-pressed={isSelected}
                                  onClick={() => pickColor(shade.hex)}
                                  className={cn(
                                    'size-5 pointer-coarse:size-11 shrink-0 rounded-[calc(var(--radius)*0.4)] border transition-transform hover:scale-125',
                                    isSelected
                                      ? 'ring-2 ring-primary ring-offset-1 ring-offset-background border-primary'
                                      : 'border-border-strong'
                                  )}
                                  style={{ backgroundColor: shade.hex }}
                                />
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  <p className="text-sm">{t('theme.selectColor')}</p>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      </ContentPanel>
    </>
  );
}
