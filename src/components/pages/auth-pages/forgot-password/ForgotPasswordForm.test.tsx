// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { ForgotPasswordForm } from './ForgotPasswordForm';

const m = vi.hoisted(() => ({ push: vi.fn(), forgot: vi.fn(), success: vi.fn(), error: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: m.push }) }));
vi.mock('@/services/auth.service', () => ({ forgotPassword: (a: any) => m.forgot(a) }));
vi.mock('react-toastify', () => ({ toast: { success: m.success, error: m.error } }));
vi.mock('@/components/ui/Button', () => ({
  Button: ({ children, isLoading, loadingText, ...p }: any) => (
    <button {...p}>{isLoading ? loadingText : children}</button>
  ),
}));

beforeEach(() => sessionStorage.clear());
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function submitWith(container: HTMLElement, email: string) {
  fireEvent.change(container.querySelector('#email')!, { target: { value: email } });
  fireEvent.submit(container.querySelector('form')!);
}

describe('ForgotPasswordForm', () => {
  it('requests an OTP, stores the email and navigates to verify-otp', async () => {
    m.forgot.mockResolvedValue({ message: 'OTP sent' });
    const { container } = render(<ForgotPasswordForm />);
    submitWith(container, 'a@example.com');
    await waitFor(() => expect(m.push).toHaveBeenCalledWith('/verify-otp'));
    expect(m.forgot).toHaveBeenCalledWith({ email: 'a@example.com' });
    expect(m.success).toHaveBeenCalledWith('OTP sent');
    expect(sessionStorage.getItem('resetEmail')).toBe('a@example.com');
  });

  it.each([
    [{ response: { data: { message: 'No such user' } }, message: 'x' }, 'No such user'],
    [{ message: 'Network Error' }, 'Network Error'],
    [{}, 'Something went wrong'],
  ])('toasts the error and does not navigate (%j)', async (thrown, expected) => {
    m.forgot.mockRejectedValue(thrown);
    const { container } = render(<ForgotPasswordForm />);
    submitWith(container, 'a@example.com');
    await waitFor(() => expect(m.error).toHaveBeenCalledWith(expected));
    expect(m.push).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('resetEmail')).toBeNull();
    await waitFor(() => expect(container.querySelector('button')!.textContent).toBe('Send OTP'));
  });

  it('has a link back to login', () => {
    const { container } = render(<ForgotPasswordForm />);
    expect(container.querySelector('a')!.getAttribute('href')).toBe('/login');
  });
});
