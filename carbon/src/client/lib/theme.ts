import { THEME_DEFAULTS, type Theme, themeCss } from '@shared/theme';

/**
 * Shows a theme on the open page. Its <style> takes the place of the
 * /api/theme link the page loaded with: that file would keep the old
 * colors in effect after a reset.
 */
export function applyTheme(theme: Theme): void {
  let style = document.getElementById('app-theme-overrides');
  if (!style) {
    style = document.createElement('style');
    style.id = 'app-theme-overrides';
    document.head.appendChild(style);
  }
  style.textContent = themeCss(theme);
  document.querySelector('link[href="/api/theme"]')?.remove();

  // Notify SmoothScroll component of scroll settings changes
  document.dispatchEvent(
    new CustomEvent('theme:scroll-settings', {
      detail: {
        enabled: theme.smoothScrollEnabled ?? THEME_DEFAULTS.smoothScrollEnabled,
        intensity: theme.smoothScrollIntensity ?? THEME_DEFAULTS.smoothScrollIntensity,
      },
    })
  );
}
