import { useEffect } from 'react';
import { useAppTheme } from '@/hooks/api';
import { applyTheme } from '@/lib/theme';

/**
 * Shows the app theme on the open page, and every change to it at once. Until
 * the theme has loaded, and when it cannot, /api/theme stays in effect.
 */
export function AppTheme() {
  const { data: theme } = useAppTheme();
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);
  return null;
}
