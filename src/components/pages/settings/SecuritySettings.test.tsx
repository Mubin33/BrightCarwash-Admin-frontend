// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const h = vi.hoisted(() => ({
  unwrap: vi.fn(),
  change: vi.fn(),
  isLoading: false,
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('react-toastify', () => ({ toast: h.toast }));
vi.mock('@/services/settings.api', () => ({
  useChangePasswordMutation: () => [h.change, { isLoading: h.isLoading }],
}));

vi.mock('./TwoFactorSettings', () => ({
  TwoFactorSettings: () => <div data-testid="two-factor-settings" />,
}));

import { SecuritySettings } from './SecuritySettings';

const GOOD = 'Str0ng!Passw0rd';

const fill = (cur: string, next: string, conf: string) => {
  fireEvent.change(screen.getByPlaceholderText('Enter current password'), { target: { value: cur } });
  fireEvent.change(screen.getByPlaceholderText('Enter new password'), { target: { value: next } });
  fireEvent.change(screen.getByPlaceholderText('Re-enter new password'), { target: { value: conf } });
};
const save = () => fireEvent.click(screen.getByText('Save Changes'));

beforeEach(() => {
  vi.clearAllMocks();
  h.isLoading = false;
  h.change.mockReturnValue({ unwrap: h.unwrap });
  h.unwrap.mockResolvedValue({});
});
afterEach(cleanup);

describe('SecuritySettings', () => {
  it('shows the two-factor settings above the password form', () => {
    render(<SecuritySettings />);
    const twoFactor = screen.getByTestId('two-factor-settings');
    const password = screen.getByPlaceholderText('Enter current password');
    expect(twoFactor.compareDocumentPosition(password) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('requires all fields', () => {
    render(<SecuritySettings />);
    save();
    expect(screen.getByText('Current password is required')).toBeTruthy();
    expect(screen.getByText('New password is required')).toBeTruthy();
    expect(screen.getByText('Please confirm your new password')).toBeTruthy();
    expect(h.toast.warning).toHaveBeenCalledWith('Please fix the errors below');
    expect(h.change).not.toHaveBeenCalled();
  });

  it('rejects weak new passwords', () => {
    render(<SecuritySettings />);
    fill('oldpass', 'short', 'short');
    save();
    expect(screen.getByText(/Password must/)).toBeTruthy();
    expect(h.change).not.toHaveBeenCalled();
  });

  it('rejects mismatched confirmation', () => {
    render(<SecuritySettings />);
    fill('oldpass', GOOD, GOOD + 'x');
    save();
    expect(screen.getByText('Passwords do not match')).toBeTruthy();
    expect(h.change).not.toHaveBeenCalled();
  });

  it('rejects reusing the current password', () => {
    render(<SecuritySettings />);
    fill(GOOD, GOOD, GOOD);
    save();
    expect(screen.getByText('New password must be different from current password')).toBeTruthy();
    expect(h.change).not.toHaveBeenCalled();
  });

  it('clears a field error when the user edits that field', () => {
    render(<SecuritySettings />);
    save();
    expect(screen.getByText('Current password is required')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Enter current password'), { target: { value: 'a' } });
    expect(screen.queryByText('Current password is required')).toBeNull();
  });

  it('changes password, toasts and resets the form', async () => {
    render(<SecuritySettings />);
    fill('oldpass', GOOD, GOOD);
    save();
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith('Password changed successfully'));
    expect(h.change).toHaveBeenCalledWith({ old_password: 'oldpass', new_password: GOOD });
    expect((screen.getByPlaceholderText('Enter current password') as HTMLInputElement).value).toBe('');
    expect((screen.getByPlaceholderText('Enter new password') as HTMLInputElement).value).toBe('');
  });

  it('shows string server error and flags the old-password field when it mentions current', async () => {
    h.unwrap.mockRejectedValue({ data: 'Current password is incorrect' });
    render(<SecuritySettings />);
    fill('oldpass', GOOD, GOOD);
    save();
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Current password is incorrect'));
    expect(screen.getAllByText('Current password is incorrect').length).toBeGreaterThan(0);
  });

  it('uses data.message and flags old-password errors mentioning "old"', async () => {
    h.unwrap.mockRejectedValue({ data: { message: 'Old password mismatch' } });
    render(<SecuritySettings />);
    fill('oldpass', GOOD, GOOD);
    save();
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Old password mismatch'));
  });

  it('does not flag the old field for unrelated errors and uses error.message', async () => {
    h.unwrap.mockRejectedValue({ message: 'Network down' });
    render(<SecuritySettings />);
    fill('oldpass', GOOD, GOOD);
    save();
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Network down'));
    expect(screen.queryAllByText('Network down').length).toBe(0);
  });

  it('falls back to a default message', async () => {
    h.unwrap.mockRejectedValue({});
    render(<SecuritySettings />);
    fill('oldpass', GOOD, GOOD);
    save();
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith('Failed to change password'));
  });

  it('toggles password visibility per field', () => {
    const { container } = render(<SecuritySettings />);
    const toggles = container.querySelectorAll('button[tabindex="-1"]');
    expect(toggles.length).toBe(3);
    toggles.forEach((t, i) => {
      const input = screen.getAllByPlaceholderText(/password/i)[i] as HTMLInputElement;
      expect(input.type).toBe('password');
      fireEvent.click(t);
      expect(input.type).toBe('text');
      fireEvent.click(t);
      expect(input.type).toBe('password');
    });
  });

  it('disables the save button while saving', () => {
    h.isLoading = true;
    render(<SecuritySettings />);
    expect(screen.getByText('Saving...').closest('button')!.disabled).toBe(true);
  });
});
