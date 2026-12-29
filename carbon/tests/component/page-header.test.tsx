import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import { PageHeader } from '@/components/PageHeader';

it('names the page once, in its heading and in the browser tab', () => {
  render(
    <MemoryRouter initialEntries={['/admin/users']}>
      <PageHeader
        title="Users"
        description="Everyone who signed up."
        back={{ to: '/admin/dashboard', label: 'Admin' }}
      />
    </MemoryRouter>
  );
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Users');
  expect(document.title).toMatch(/^Users \|/);
  expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin/dashboard');
});
