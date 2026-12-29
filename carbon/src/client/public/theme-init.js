// Sets the light or dark theme before the first paint; index.html loads this
// file before any style. A file, because the security policy refuses inline
// scripts.
//
// next-themes sets the theme again once the app runs, with the settings in
// main.tsx: storage key "theme", dark by default, "system" follows the
// computer. This must give the same answer, or the page changes color while
// it loads.
(() => {
  const root = document.documentElement;
  let theme = 'dark';
  try {
    theme = localStorage.getItem('theme') || theme;
  } catch {
    // Storage is blocked: keep the default, as next-themes does.
  }
  if (theme === 'system') {
    theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  root.classList.remove('light', 'dark');
  root.classList.add(theme);
  root.style.colorScheme = theme === 'light' ? 'light' : 'dark';
})();
