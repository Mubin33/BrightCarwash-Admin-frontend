// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, waitFor, screen } from '@testing-library/react';
import { ChangePasswordForm } from './ChangePasswordForm';

const m = vi.hoisted(() => ({ change: vi.fn(), success: vi.fn(), error: vi.fn() }));

vi.mock('@/services/auth.service', () => ({ changePassword: (a: any) => m.change(a) }));
vi.mock('react-toastify', () => ({ toast: { success: m.success, error: m.error } }));
vi.mock('@/components/ui/Button', () => ({
  Button: ({ children, isLoading, loadingText, ...p }: any) => (
    <button {...p}>{isLoading ? loadingText : children}</button>
  ),
}));

const STRONG = 'Str0ng!Passw0rd';
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function fill(c: HTMLElement, old: string, pw: string, confirm: string) {
  fireEvent.change(c.querySelector('#oldPassword')!, { target: { value: old } });
  fireEvent.change(c.querySelector('#newPassword')!, { target: { value: pw } });
  fireEvent.change(c.querySelector('#confirmPassword')!, { target: { value: confirm } });
  fireEvent.submit(c.querySelector('form')!);
}

describe('ChangePasswordForm', () => {
  it('rejects a weak new password', () => {
    const { container } = render(<ChangePasswordForm />);
    fill(container, 'old', 'nouppercase1!', 'nouppercase1!');
    expect(m.error).toHaveBeenCalledWith('Password must contain at least one uppercase letter');
    expect(m.change).not.toHaveBeenCalled();
  });

  it('rejects mismatched confirmation', () => {
    const { container } = render(<ChangePasswordForm />);
    fill(container, 'old', STRONG, 'Different1!Password');
    expect(m.error).toHaveBeenCalledWith('Passwords do not match');
    expect(m.change).not.toHaveBeenCalled();
  });

  it('changes the password and clears all fields', async () => {
    m.change.mockResolvedValue({ message: 'Password changed' });
    const { container } = render(<ChangePasswordForm />);
    fill(container, 'oldpw', STRONG, STRONG);
    await waitFor(() => expect(m.success).toHaveBeenCalledWith('Password changed'));
    expect(m.change).toHaveBeenCalledWith({ old_password: 'oldpw', new_password: STRONG });
    for (const id of ['#oldPassword', '#newPassword', '#confirmPassword']) {
      expect((container.querySelector(id) as HTMLInputElement).value).toBe('');
    }
  });

  it.each([
    [{ response: { data: { message: 'Wrong current password' } }, message: 'x' }, 'Wrong current password'],
    [{ message: 'Network Error' }, 'Network Error'],
    [{}, 'Change password failed'],
  ])('toasts failures and keeps the form values (%j)', async (thrown, expected) => {
    m.change.mockRejectedValue(thrown);
    const { container } = render(<ChangePasswordForm />);
    fill(container, 'oldpw', STRONG, STRONG);
    await waitFor(() => expect(m.error).toHaveBeenCalledWith(expected));
    expect((container.querySelector('#oldPassword') as HTMLInputElement).value).toBe('oldpw');
  });

  it('toggles visibility of each field independently with focusable, labelled buttons', () => {
    const { container } = render(<ChangePasswordForm />);
    const toggles = screen.getAllByRole('button', { name: 'Show password' });
    expect(toggles).toHaveLength(3);
    toggles.forEach((b) => {
      // Keyboard users can reach the toggle (tabIndex=-1 was removed)
      expect(b.hasAttribute('tabindex')).toBe(false);
      expect(b.getAttribute('aria-pressed')).toBe('false');
    });
    const [b1, b2, b3] = toggles;
    const ids = ['#oldPassword', '#newPassword', '#confirmPassword'].map((i) => container.querySelector(i) as HTMLInputElement);
    fireEvent.click(b1);
    expect(ids.map((i) => i.type)).toEqual(['text', 'password', 'password']);
    expect(b1.getAttribute('aria-label')).toBe('Hide password');
    expect(b1.getAttribute('aria-pressed')).toBe('true');
    expect(b2.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(b2);
    fireEvent.click(b3);
    expect(ids.map((i) => i.type)).toEqual(['text', 'text', 'text']);
    expect(screen.getAllByRole('button', { name: 'Hide password' })).toHaveLength(3);
    fireEvent.click(b1);
    fireEvent.click(b2);
    fireEvent.click(b3);
    expect(ids.map((i) => i.type)).toEqual(['password', 'password', 'password']);
    expect(screen.getAllByRole('button', { name: 'Show password' })).toHaveLength(3);
  });
});

describe('ChangePasswordForm contrast (#176)', () => {
  it('the show/hide buttons use the muted-on-dark token and keep their names', () => {
    render(<ChangePasswordForm />);
    for (const b of screen.getAllByRole('button', { name: 'Show password' })) {
      expect(b.className).toContain('text-muted-on-dark');
      expect(b.className).not.toContain('#777980');
    }
  });
});
