/**
 * The shared second-factor form (sign-in second step and step-up prompt): six
 * authenticator digits submit on their own, a backup code submits as
 * `backup`, a short code never reaches the server, and a refused code shows
 * the reason and clears the field for another try.
 */

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

import { TwoFactorCodeForm } from '@/components/auth/TwoFactorCodeForm';

// input-otp probes the layout with elementFromPoint, which jsdom lacks.
if (!document.elementFromPoint) document.elementFromPoint = () => null;

type Submit = (code: string, kind: 'totp' | 'backup') => Promise<void>;
const setup = (onSubmit: Submit = vi.fn(async () => {}), props = {}) => {
  render(<TwoFactorCodeForm onSubmit={onSubmit} {...props} />);
  return onSubmit;
};

describe('TwoFactorCodeForm', () => {
  it('submits six authenticator digits as soon as they are typed', async () => {
    const onSubmit = setup();
    await userEvent.type(screen.getByLabelText('auth.mfa.codeLabel'), '123456');
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith('123456', 'totp'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('refuses a short code without calling the server', async () => {
    const onSubmit = setup();
    await userEvent.type(screen.getByLabelText('auth.mfa.codeLabel'), '123');
    await userEvent.click(screen.getByRole('button', { name: 'auth.mfa.verify' }));
    expect(await screen.findByText('auth.mfa.codeLength')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows why a code was refused and clears the field', async () => {
    setup(vi.fn(async () => Promise.reject(new Error('INVALID_CODE'))));
    const field = screen.getByLabelText('auth.mfa.codeLabel');
    await userEvent.type(field, '999999');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(field).toHaveValue('');
  });

  it.each([
    ['a code of the authenticator', 'auth.mfa.codeLabel', '999999'],
    ['a backup code', 'auth.mfa.backupLabel', 'aaaaa-bbbbb{Enter}'],
  ])('keeps the focus on the field while it checks %s', async (_kind, label, code) => {
    let refuse: (reason: Error) => void = () => {};
    setup(() => new Promise((_, reject) => (refuse = reject)));
    if (label === 'auth.mfa.backupLabel') {
      await userEvent.click(screen.getByRole('button', { name: 'auth.mfa.useBackupCode' }));
    }
    const field = screen.getByLabelText(label);
    await userEvent.type(field, code);
    // A browser takes the focus from a field that gets disabled. This one only stops taking text.
    expect(screen.getByRole('button', { name: 'auth.mfa.verifying' })).toBeDisabled();
    expect(field).toBeEnabled();
    expect(field).toHaveAttribute('readonly');

    refuse(new Error('INVALID_CODE'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(field).toHaveFocus();
    expect(field).not.toHaveAttribute('readonly');
  });

  it('submits a trimmed backup code as kind backup', async () => {
    const onSubmit = setup();
    await userEvent.click(screen.getByRole('button', { name: 'auth.mfa.useBackupCode' }));
    await userEvent.type(screen.getByLabelText('auth.mfa.backupLabel'), '  aaaaa-bbbbb ');
    await userEvent.click(screen.getByRole('button', { name: 'auth.mfa.verify' }));
    expect(onSubmit).toHaveBeenCalledWith('aaaaa-bbbbb', 'backup');
  });

  it('does not submit an empty backup code', async () => {
    const onSubmit = setup();
    await userEvent.click(screen.getByRole('button', { name: 'auth.mfa.useBackupCode' }));
    await userEvent.click(screen.getByRole('button', { name: 'auth.mfa.verify' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('hides the backup-code switch when backup codes are not allowed', () => {
    setup(undefined, { allowBackupCode: false, submitLabel: 'Confirm' });
    expect(screen.queryByRole('button', { name: 'auth.mfa.useBackupCode' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
  });
});
