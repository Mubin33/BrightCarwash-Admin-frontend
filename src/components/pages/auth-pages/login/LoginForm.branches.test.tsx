// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { LoginResult } from '@/types/auth';
import { LoginForm } from './LoginForm';

const login = vi.fn<(c: { email: string; password: string }) => Promise<LoginResult>>();
const completeLogin = vi.fn();

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ login, completeLogin }) }));
vi.mock('@/hooks/usePermission', () => ({ usePermission: () => true }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

// Stand-ins for the MFA screens that expose their callbacks as buttons.
type StepProps = { enrollmentToken?: string; challengeToken?: string; onDone: (r: unknown) => void; onCancel: () => void };
vi.mock('@/components/auth/EnrollAuthenticator', () => ({
  EnrollAuthenticator: ({ enrollmentToken, onDone, onCancel }: StepProps) => (
    <div>
      <p>enroll: {enrollmentToken}</p>
      <button type="button" onClick={() => onDone({ authorization: { access_token: 'enrolled' } })}>finish enroll</button>
      <button type="button" onClick={onCancel}>cancel enroll</button>
    </div>
  ),
}));
vi.mock('@/components/auth/VerifyAuthenticator', () => ({
  VerifyAuthenticator: ({ challengeToken, onDone, onCancel }: StepProps) => (
    <div>
      <p>verify: [{challengeToken}]</p>
      <button type="button" onClick={() => onDone({ authorization: { access_token: 'verified' } })}>finish verify</button>
      <button type="button" onClick={onCancel}>cancel verify</button>
    </div>
  ),
}));

function signIn() {
  fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'staff@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Secret#123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Login' }));
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('LoginForm outcomes', () => {
  it('an empty form is refused locally', () => {
    render(<LoginForm />);
    fireEvent.click(screen.getByRole('button', { name: 'Login' }));
    expect(screen.getByText('Please fill in all fields')).toBeTruthy();
    expect(login).not.toHaveBeenCalled();
  });

  it('a refused sign-in without a message shows the default and clears the password', async () => {
    login.mockResolvedValue({ success: false, error: '' } as LoginResult);
    render(<LoginForm />);
    signIn();
    expect(await screen.findByText('Invalid email or password')).toBeTruthy();
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('');
  });

  it.each([
    [{ response: { data: { message: 'Account temporarily locked' } } }, 'Account temporarily locked'],
    [new Error('Network Error'), 'Network Error'],
    [{}, 'Login failed'],
  ])('a thrown error is shown %#', async (err, shown) => {
    login.mockRejectedValue(err);
    render(<LoginForm />);
    signIn();
    expect(await screen.findByText(shown)).toBeTruthy();
  });

  it('a successful sign-in leaves the form to the auth hook (no error)', async () => {
    login.mockResolvedValue({ success: true } as LoginResult);
    render(<LoginForm />);
    signIn();
    await waitFor(() => expect(login).toHaveBeenCalled());
    expect(screen.queryByText('Invalid email or password')).toBeNull();
  });

  it('enrollment: finishing completes the sign-in; cancelling returns to an empty password', async () => {
    login.mockResolvedValue({ success: false, mfaEnrollmentRequired: true, enrollmentToken: 'enr-1' } as LoginResult);
    render(<LoginForm />);
    signIn();
    fireEvent.click(await screen.findByRole('button', { name: 'finish enroll' }));
    await waitFor(() => expect(completeLogin).toHaveBeenCalledWith({ authorization: { access_token: 'enrolled' } }));

    fireEvent.click(screen.getByRole('button', { name: 'cancel enroll' }));
    expect((screen.getByLabelText('Password') as HTMLInputElement).value).toBe('');
  });

  it('verification: uses the challenge object when present, else the bare token; cancel goes back', async () => {
    login.mockResolvedValueOnce({
      success: false, mfaRequired: true, challengeToken: 'ignored', challenge: { challenge_token: 'ch-snake' },
    } as LoginResult);
    render(<LoginForm />);
    signIn();
    expect(await screen.findByText('verify: [ch-snake]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'finish verify' }));
    await waitFor(() => expect(completeLogin).toHaveBeenCalledWith({ authorization: { access_token: 'verified' } }));
    fireEvent.click(screen.getByRole('button', { name: 'cancel verify' }));

    login.mockResolvedValueOnce({ success: false, mfaRequired: true, challenge: {} } as LoginResult);
    signIn();
    expect(await screen.findByText('verify: []')).toBeTruthy();
  });
});
