// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, waitFor, screen } from '@testing-library/react';
import { SetPasswordForm } from './SetPasswordForm';

const m = vi.hoisted(() => ({ push: vi.fn(), set: vi.fn(), success: vi.fn(), error: vi.fn(), query: '' }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: m.push }),
  useSearchParams: () => new URLSearchParams(m.query),
}));
vi.mock('@/services/auth.service', () => ({ setPassword: (a: any) => m.set(a) }));
vi.mock('react-toastify', () => ({ toast: { success: m.success, error: m.error } }));
vi.mock('@/components/ui/Button', () => ({
  Button: ({ children, isLoading, loadingText, ...p }: any) => (
    <button {...p}>{isLoading ? loadingText : children}</button>
  ),
}));

const STRONG = 'Str0ng!Passw0rd';
afterEach(() => { cleanup(); vi.clearAllMocks(); m.query = ''; });

function fillAndSubmit(c: HTMLElement, pw: string, confirm: string) {
  fireEvent.change(c.querySelector('#password')!, { target: { value: pw } });
  fireEvent.change(c.querySelector('#confirmPassword')!, { target: { value: confirm } });
  fireEvent.submit(c.querySelector('form')!);
}

describe('SetPasswordForm', () => {
  it('rejects a weak password', () => {
    m.query = 'email=a@example.com&token=t';
    const { container } = render(<SetPasswordForm />);
    fillAndSubmit(container, 'short', 'short');
    expect(m.error).toHaveBeenCalledWith('Password must be at least 8 characters');
    expect(m.set).not.toHaveBeenCalled();
  });

  it('rejects mismatched confirmation', () => {
    m.query = 'email=a@example.com&token=t';
    const { container } = render(<SetPasswordForm />);
    fillAndSubmit(container, STRONG, 'Other1!Password');
    expect(m.error).toHaveBeenCalledWith('Passwords do not match');
    expect(m.set).not.toHaveBeenCalled();
  });

  it.each([['token=t'], ['email=a@example.com'], ['']])('rejects an invitation link missing parts (%j)', (q) => {
    m.query = q;
    const { container } = render(<SetPasswordForm />);
    fillAndSubmit(container, STRONG, STRONG);
    expect(m.error).toHaveBeenCalledWith('Invalid invitation link');
    expect(m.set).not.toHaveBeenCalled();
  });

  it('sets the password with the invitation token and redirects to login', async () => {
    m.query = 'email=a@example.com&token=tok';
    m.set.mockResolvedValue({});
    const { container } = render(<SetPasswordForm />);
    fillAndSubmit(container, STRONG, STRONG);
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/login?signin=1'));
    expect(m.set).toHaveBeenCalledWith({ email: 'a@example.com', token: 'tok', password: STRONG });
    expect(m.success).toHaveBeenCalledWith('Password set successfully');
  });

  it.each([
    [{ response: { data: { message: 'Token expired' } }, message: 'x' }, 'Token expired'],
    [{ message: 'Network Error' }, 'Network Error'],
    [{}, 'Failed to set password'],
  ])('toasts failures without redirecting (%j)', async (thrown, expected) => {
    m.query = 'email=a@example.com&token=tok';
    m.set.mockRejectedValue(thrown);
    const { container } = render(<SetPasswordForm />);
    fillAndSubmit(container, STRONG, STRONG);
    await waitFor(() => expect(m.error).toHaveBeenCalledWith(expected));
    expect(m.push).not.toHaveBeenCalled();
  });

  it('toggles visibility of both fields with focusable, labelled buttons', () => {
    const { container } = render(<SetPasswordForm />);
    const toggles = screen.getAllByRole('button', { name: 'Show password' });
    expect(toggles).toHaveLength(2);
    toggles.forEach((b) => {
      // Keyboard users can reach the toggle (tabIndex=-1 was removed)
      expect(b.hasAttribute('tabindex')).toBe(false);
      expect(b.getAttribute('aria-pressed')).toBe('false');
    });
    const [b1, b2] = toggles;
    const p = container.querySelector('#password') as HTMLInputElement;
    const c = container.querySelector('#confirmPassword') as HTMLInputElement;
    fireEvent.click(b1);
    fireEvent.click(b2);
    expect([p.type, c.type]).toEqual(['text', 'text']);
    expect(b1.getAttribute('aria-label')).toBe('Hide password');
    expect(b1.getAttribute('aria-pressed')).toBe('true');
    expect(b2.getAttribute('aria-label')).toBe('Hide password');
    fireEvent.click(b1);
    fireEvent.click(b2);
    expect([p.type, c.type]).toEqual(['password', 'password']);
    expect(screen.getAllByRole('button', { name: 'Show password' })).toHaveLength(2);
  });
});
