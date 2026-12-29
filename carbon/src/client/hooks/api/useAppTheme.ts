import { NAVIGATIONS, type Navigation, THEME_DEFAULTS, type Theme } from '@shared/theme';
import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useReducer, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiJson } from '@/lib/api';

/** The query of the saved theme, and the mutation that saves it. */
export const appThemeQueryKey = ['app-theme'] as const;

const appTheme = queryOptions({
  queryKey: appThemeQueryKey,
  queryFn: async ({ client }) => {
    // Back on the Theme page with a change that is not saved yet: the cache
    // is newer than what the server would answer.
    const cached = client.getQueryData<Theme>(appThemeQueryKey);
    if (cached && (unsent || client.isMutating({ mutationKey: appThemeQueryKey }) > 0)) {
      return cached;
    }
    const { theme } = await apiJson<{ theme: Theme }>(
      '/api/v1/admin/theme',
      {},
      'Failed to load theme'
    );
    return theme;
  },
  staleTime: Number.POSITIVE_INFINITY,
  refetchOnWindowFocus: false,
});

/**
 * The app theme. Its cache entry is the only copy: components/AppTheme.tsx
 * shows it and the Theme page changes it. Nothing refetches it on its own,
 * which could put an older theme over a change that is not saved yet.
 */
export function useAppTheme(options?: { refetchOnMount: 'always' }) {
  return useQuery({ ...appTheme, ...options });
}

const navigationQueryKey = ['app-navigation'] as const;
const NAVIGATION_WAIT_MS = 3000;

/**
 * Where the navigation of this tab is, or undefined while that is not known yet.
 * It comes from the saved theme. When that fails or takes over 3 seconds it is the
 * default, and it stays that: the bar never moves on its own, only when the owner
 * picks another place (useChangeAppTheme).
 */
export function useNavigation(): Navigation | undefined {
  const { data } = useQuery({
    queryKey: navigationQueryKey,
    queryFn: async ({ client }) => {
      const wait = new Promise<Theme>((resolve) => {
        setTimeout(resolve, NAVIGATION_WAIT_MS, {});
      });
      const theme = await Promise.race([client.ensureQueryData(appTheme), wait]).catch(
        (): Theme => ({})
      );
      // Also the default for a saved name that this version of the app does not have.
      return NAVIGATIONS.find((name) => name === theme.navigation) ?? THEME_DEFAULTS.navigation;
    },
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });
  return data;
}

/** The changes that no request carries yet. */
let unsent: Theme | undefined;

/** Sends only what changed; the server merges it into the saved theme. */
async function sendUnsent(): Promise<void> {
  if (!unsent) return;
  const changes = unsent;
  unsent = undefined;
  const body = Object.fromEntries(
    Object.entries(changes).map(([key, value]) => [
      key,
      // A saved theme holds only what differs from the defaults: null takes it out.
      value === THEME_DEFAULTS[key as keyof Theme] ? null : value,
    ])
  );
  try {
    // keepalive: the request outlives the tab.
    await apiJson(
      '/api/v1/admin/theme',
      { method: 'PATCH', body, keepalive: true },
      'Failed to save theme'
    );
  } catch (err) {
    // Still not saved: the next save carries it too.
    unsent = { ...changes, ...(unsent as Theme | undefined) };
    throw err;
  }
}

/** A mutation that still waits dies with the tab, so a closing tab sends the change itself. */
function sendBeforeClose(): void {
  sendUnsent().catch(() => {});
}

const SAVE_DELAY_MS = 500;

/**
 * Changes the app theme. A change shows at once and is saved 500 ms after the
 * last one, or right away when the user leaves the page or closes the tab.
 */
export function useChangeAppTheme() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // The cache tells React a moment later. Drawing the page in the same event
  // keeps every step of an arrow key held on the slider.
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const { mutate } = useMutation({
    mutationKey: appThemeQueryKey,
    // One save at a time, so an older change never lands after a newer one.
    scope: { id: 'app-theme' },
    mutationFn: sendUnsent,
    onError: () => toast.error(t('theme.saveFailed')),
  });

  useEffect(() => {
    // Never removed (adding it again does nothing): after the page is left,
    // its last save can still wait for the one before it.
    window.addEventListener('pagehide', sendBeforeClose);
    return () => {
      clearTimeout(timer.current);
      if (unsent) mutate();
    };
  }, [mutate]);

  const change = (values: Theme) => {
    client.setQueryData<Theme>(appThemeQueryKey, (theme) => ({ ...theme, ...values }));
    if (values.navigation) client.setQueryData(navigationQueryKey, values.navigation);
    redraw();
    unsent = { ...unsent, ...values };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => mutate(), SAVE_DELAY_MS);
  };

  return { change, reset: () => change(THEME_DEFAULTS) };
}
