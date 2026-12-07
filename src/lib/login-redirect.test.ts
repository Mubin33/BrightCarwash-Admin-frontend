import { describe, expect, it } from 'vitest';
import { loginRedirectPath } from './login-redirect';

describe('AU13: the sign-in redirect target stays on this origin', () => {
  it('keeps a relative path', () => {
    expect(loginRedirectPath('/payments')).toBe('/payments');
    expect(loginRedirectPath('/leads/lead-1')).toBe('/leads/lead-1');
  });

  it('replaces a protocol-relative or absolute target with the dashboard', () => {
    expect(loginRedirectPath('//evil.example/x')).toBe('/dashboard');
    expect(loginRedirectPath('https://evil.example')).toBe('/dashboard');
    expect(loginRedirectPath('')).toBe('/dashboard');
  });
});
