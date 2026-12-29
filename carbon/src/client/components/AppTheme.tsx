import { useEffect } from 'react';
import { useAppTheme, useNavigation } from '@/hooks/api';
import { applyTheme } from '@/lib/theme';

/**
 * Shows the app theme on the open page, and every change to it at once. Until
 * the theme has loaded, and when it cannot, /api/theme stays in effect.
 */
export function AppTheme() {
  const { data: theme } = useAppTheme();
  // Its wait starts with the page, next to the session check. AppLayout reads it.
  useNavigation();
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);
  return null;
}
