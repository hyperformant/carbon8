import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';

import '@/lib/i18n';

vi.mock('@/components/Nav', () => ({ Nav: () => null }));
vi.mock('@/components/sections/footer', () => ({ default: () => null }));
vi.mock('@/components/SEO', () => ({ SEO: () => null }));
vi.mock('@/lib/docs', () => {
  const page = {
    slug: 'start',
    frontmatter: { title: 'Start', description: '' },
    Component: ({ components }: { components: { code: React.ElementType } }) => (
      <components.code>npm install -g carbon8</components.code>
    ),
  };
  return { pages: [page], getPage: () => page };
});

it('the docs say npm to a reader who once picked pnpm, unless they can change it back', async () => {
  localStorage.setItem('docs-package-manager', 'pnpm');
  // The saved choice is read when the module loads.
  const { SHOW_PACKAGE_MANAGER_SWITCHER } = await import('@/hooks/usePackageManager');
  const { default: Docs } = await import('@/pages/Docs');
  render(
    <MemoryRouter initialEntries={['/docs/start']}>
      <Routes>
        <Route path="/docs/:slug" element={<Docs />} />
      </Routes>
    </MemoryRouter>
  );

  const command = SHOW_PACKAGE_MANAGER_SWITCHER
    ? 'pnpm add -g carbon8'
    : 'npm install -g carbon8';
  expect(await screen.findByText(command)).toBeInTheDocument();
});
