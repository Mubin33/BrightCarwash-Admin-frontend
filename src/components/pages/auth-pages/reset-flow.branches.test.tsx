// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axiosInstance from '@/lib/axios-instance';
import { toast } from 'react-toastify';
import { ResetPasswordForm } from './reset-password/ResetPasswordForm';
import { VerifyOtpForm } from './verify-otp/VerifyOtpForm';

vi.mock('@/lib/axios-instance', () => ({ default: { post: vi.fn(), get: vi.fn() } }));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }) }));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

const post = vi.mocked(axiosInstance.post);
const GOOD = 'NewPassw0rd!';

function passwords(a: string, b = a) {
  fireEvent.change(screen.getByLabelText('New Password'), { target: { value: a } });
  fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: b } });
}
const submitReset = () => fireEvent.click(screen.getByRole('button', { name: 'Reset Password' }));

beforeEach(() => {
  vi.clearAllMocks();
  post.mockReset();
  sessionStorage.clear();
});
afterEach(cleanup);

describe('reset password: guards before any request', () => {
  it('without a started flow it sends the user back to forgot-password, and refuses to submit', async () => {
    render(<ResetPasswordForm />);
    expect(push).toHaveBeenCalledWith('/forgot-password');
    passwords(GOOD);
    submitReset();
    expect(toast.error).toHaveBeenCalledWith('Session expired. Please try again.');
    expect(post).not.toHaveBeenCalled();
  });

  describe('with a verified code', () => {
    beforeEach(() => {
      sessionStorage.setItem('resetEmail', 'a@example.com');
      sessionStorage.setItem('verifiedOtp', '246810');
    });

    it('rejects a weak password and a mismatch locally', () => {
      render(<ResetPasswordForm />);
      passwords('weak');
      submitReset();
      expect(vi.mocked(toast.error).mock.calls[0][0]).toMatch(/at least|uppercase|character/i);
      passwords(GOOD, `${GOOD}x`);
      submitReset();
      expect(toast.error).toHaveBeenLastCalledWith('Passwords do not match');
      expect(post).not.toHaveBeenCalled();
    });

    it('when an authenticator code is required, an empty code is refused locally', () => {
      sessionStorage.setItem('resetMfaRequired', 'true');
      render(<ResetPasswordForm />);
      passwords(GOOD);
      fireEvent.change(screen.getByLabelText('Authenticator or Recovery Code'), { target: { value: '   ' } });
      submitReset();
      expect(toast.error).toHaveBeenCalledWith('Please enter your authenticator or recovery code');
      expect(post).not.toHaveBeenCalled();
    });

    it.each([
      [{ response: { status: 400, data: { message: ['too short', 'too common'] } } }, 'too short, too common'],
      [{ response: { status: 400, data: { message: 'OTP expired' } } }, 'OTP expired'],
      [{ message: 'Network Error' }, 'Network Error'],
      [{}, 'Reset failed'],
    ])('shows the server error %#', async (err, shown) => {
      post.mockRejectedValue(err);
      render(<ResetPasswordForm />);
      passwords(GOOD);
      submitReset();
      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(shown));
      expect(push).not.toHaveBeenCalledWith('/login');
    });

    it('once blocked (423), submitting again sends nothing', async () => {
      post.mockRejectedValue({ response: { status: 423, data: { code: 'MFA_ACCOUNT_HARD_LOCKED' } } });
      render(<ResetPasswordForm />);
      passwords(GOOD);
      submitReset();
      await screen.findByRole('alert');
      fireEvent.submit(screen.getByRole('button', { name: 'Reset Password' }).closest('form')!);
      expect(post).toHaveBeenCalledTimes(1);
    });
  });
});

describe('verify reset code', () => {
  const typeOtp = (v: string) => fireEvent.change(screen.getByLabelText('OTP Code'), { target: { value: v } });
  const verify = () => fireEvent.click(screen.getByRole('button', { name: 'Verify OTP' }));

  it('without an email it goes back to forgot-password and never calls the API', () => {
    render(<VerifyOtpForm />);
    expect(push).toHaveBeenCalledWith('/forgot-password');
    typeOtp('123456');
    verify();
    expect(toast.error).toHaveBeenCalledWith('Email not found. Please try again.');
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    [{ message: 'timeout of 15000ms exceeded' }, 'timeout of 15000ms exceeded'],
    [{}, 'Invalid OTP'],
  ])('reports a failed check %#', async (err, shown) => {
    sessionStorage.setItem('resetEmail', 'a@example.com');
    post.mockRejectedValue(err);
    render(<VerifyOtpForm />);
    typeOtp('123456');
    verify();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(shown));
    expect(sessionStorage.getItem('verifiedOtp')).toBeNull();
  });
});
