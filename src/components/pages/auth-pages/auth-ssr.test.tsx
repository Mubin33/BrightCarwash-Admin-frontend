// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { LoginForm } from './login/LoginForm';
import { VerifyOtpForm } from './verify-otp/VerifyOtpForm';
import { ResetPasswordForm } from './reset-password/ResetPasswordForm';

const push = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ login: vi.fn() }) }));
vi.mock('@/components/auth/MultiFactorChallenge', () => ({ MultiFactorChallenge: () => null }));
vi.mock('@/components/ui/Button', () => ({ Button: ({ children }: any) => <button>{children}</button> }));
vi.mock('next/link', () => ({ default: ({ children }: any) => <a>{children}</a> }));

describe('server-side rendering (no window)', () => {
  it('LoginForm renders without the session-expired notice', () => {
    expect(typeof window).toBe('undefined');
    const html = renderToString(<LoginForm />);
    expect(html).toContain('Email Address');
    expect(html).not.toContain('session has expired');
  });

  it('VerifyOtpForm renders without touching sessionStorage or redirecting', () => {
    const html = renderToString(<VerifyOtpForm />);
    expect(html).toContain('OTP Code');
    expect(push).not.toHaveBeenCalled();
  });

  it('ResetPasswordForm renders without touching sessionStorage or redirecting', () => {
    const html = renderToString(<ResetPasswordForm />);
    expect(html).toContain('New Password');
    expect(push).not.toHaveBeenCalled();
  });
});
