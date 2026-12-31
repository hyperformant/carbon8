/** A command on /carbon8 with its copy button. */

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { CommandBox } from '@/components/WorkflowSection';

it('copies the command without its prompt, and says that it did', async () => {
  const user = userEvent.setup();
  render(<CommandBox command="npm install -g carbon8" />);
  await user.click(screen.getByRole('button', { name: 'Copy command' }));
  expect(await navigator.clipboard.readText()).toBe('npm install -g carbon8');
  expect(await screen.findByRole('button', { name: 'Copied!' })).toBeInTheDocument();
});
