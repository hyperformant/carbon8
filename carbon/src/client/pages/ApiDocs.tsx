import { ApiReferenceReact } from '@scalar/api-reference-react';
import { useTheme } from 'next-themes';
import '@scalar/api-reference-react/style.css';
import './api-docs.css';
import { Nav } from '@/components/Nav';
import { SEO } from '@/components/SEO';

export default function ApiDocs() {
  const { resolvedTheme } = useTheme();

  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <SEO title="API Reference" description="Interactive API documentation" />

      <div className="scalar-wrapper pt-20 mx-auto max-w-7xl px-6">
        <ApiReferenceReact
          // Scalar reads the theme only when it starts.
          key={resolvedTheme}
          configuration={{
            url: '/api/openapi.json',
            forceDarkModeState: resolvedTheme === 'light' ? 'light' : 'dark',
            hideDownloadButton: true,
            // Scalar's own toolbar, hosting invitation and AI chat: on by
            // default on localhost, and they advertise Scalar's products.
            showDeveloperTools: 'never',
            agent: { disabled: true },
            customCss: `
              /* Scalar's variables from the app's, which follow the theme and an
                 owner's colors. The third selector is for the request examples: Scalar
                 gives them its dark code colors in both themes. */
              .dark-mode, .light-mode, .light-mode .dark-mode {
                --scalar-font: var(--font-sans);
                --scalar-font-code: var(--font-mono);

                --scalar-color-1: var(--foreground);
                --scalar-color-2: var(--muted-foreground);
                --scalar-color-3: var(--muted-foreground);
                --scalar-color-accent: var(--primary);
                --scalar-color-blue: var(--primary);
                --scalar-color-green: var(--success);
                --scalar-color-yellow: var(--warning);
                --scalar-color-orange: var(--warning);
                --scalar-color-red: var(--destructive);
                --scalar-color-purple: var(--secondary-accent);
                --scalar-code-keyword: var(--secondary-accent);
                --scalar-code-string: var(--primary);
                --scalar-code-number: var(--warning);
                --scalar-code-function: var(--warning);
                --scalar-code-builtin: var(--primary);
                --scalar-code-type: var(--foreground);
                --scalar-code-parameter: var(--destructive);
                --scalar-code-property: var(--success);

                --scalar-background-1: var(--background);
                --scalar-background-2: var(--background);
                --scalar-background-3: var(--muted);
                --scalar-background-accent: var(--accent);
                --scalar-border-color: var(--border-strong);

                --scalar-radius: var(--radius);
                --scalar-radius-lg: var(--radius-xl);
                --scalar-shadow-1: 0 0 0 1px var(--border-strong);

                --scalar-sidebar-background-1: transparent;
                --scalar-sidebar-border-color: transparent;
                --scalar-sidebar-color-1: var(--foreground);
                --scalar-sidebar-color-2: var(--muted-foreground);
                --scalar-sidebar-color-active: var(--primary);
                --scalar-sidebar-item-hover-background: var(--accent);
                --scalar-sidebar-item-active-background: transparent;
                --scalar-sidebar-search-background: transparent;
                --scalar-sidebar-search-border-color: var(--input);
                --scalar-sidebar-search-color: var(--muted-foreground);
              }

              /* Layout variables */
              .scalar-api-reference {
                --scalar-custom-header-height: 5rem;
                --scalar-sidebar-width: 14rem;
              }
            `,
          }}
        />
      </div>
    </div>
  );
}
