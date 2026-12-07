// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axiosInstance from '@/lib/axios-instance';
import bffClient from '@/lib/bff-client';
import { clearTokens, getAccessToken } from '@/lib/auth-client';
import { toast } from 'react-toastify';
import { useAuth } from './useAuth';

vi.mock('@/lib/axios-instance', () => ({ default: { post: vi.fn(), get: vi.fn() } }));
vi.mock('@/lib/bff-client', () => ({ default: { post: vi.fn() } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }) }));
vi.mock('@/lib/store', () => ({
  useAppDispatch: () => vi.fn(),
  useAppSelector: (select: (s: { auth: { user: null; isAuthenticated: boolean; isLoading: boolean } }) => unknown) =>
    select({ auth: { user: null, isAuthenticated: false, isLoading: false } }),
  resetAllApiCaches: vi.fn(),
}));
vi.mock('@/components/shared/Sidebar', () => ({ filterItemsByPermission: vi.fn(() => []) }));
vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

const post = vi.mocked(bffClient.post);
const apiPost = vi.mocked(axiosInstance.post);
const get = vi.mocked(axiosInstance.get);
const PROFILE = { data: { data: { id: 'u1', first_name: 'A', last_name: 'B', email: 'a@example.com', avatar: null, roleUsers: [], permissions: [] } } };

beforeEach(() => {
  vi.clearAllMocks();
  post.mockReset();
  get.mockReset();
  clearTokens();
});

describe('useAuth: MFA verification and enrollment', () => {
  it('a verify step without a challenge token is an unexpected response', async () => {
    post.mockResolvedValueOnce({ data: { success: true, mfa_required: true, method: 'totp' } });
    const { result } = renderHook(() => useAuth());
    let out: unknown;
    await act(async () => {
      out = await result.current.login({ email: 'a@example.com', password: 'x' });
    });
    expect(out).toMatchObject({ success: false, error: 'Unexpected login response format' });
    expect(getAccessToken()).toBeNull();
  });

  it('verifyMfa warns when few recovery codes remain and signs in', async () => {
    post.mockResolvedValueOnce({ data: { success: true, authorization: { access_token: 'acc' }, roles: [], recovery_codes_remaining: 2 } });
    get.mockResolvedValue(PROFILE);
    const { result } = renderHook(() => useAuth());
    let out: { success?: boolean; recovery_codes_remaining?: number } = {};
    await act(async () => {
      out = await result.current.verifyMfa('ch-1', '3f9a0-0c2b7');
    });
    expect(out).toMatchObject({ success: true, recovery_codes_remaining: 2 });
    expect(vi.mocked(toast.warning).mock.calls[0][0]).toContain('You have 2 recovery codes left.');
    expect(getAccessToken()).toBe('acc');
  });

  it('verifyMfa with plenty of codes left does not warn', async () => {
    post.mockResolvedValueOnce({ data: { success: true, authorization: { access_token: 'acc' }, roles: [] } });
    get.mockResolvedValue(PROFILE);
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.verifyMfa('ch-1', '123456');
    });
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it('verifyMfa rejects a response without tokens and keeps no session', async () => {
    post.mockResolvedValueOnce({ data: { success: true } });
    const { result } = renderHook(() => useAuth());
    await expect(result.current.verifyMfa('ch-1', '123456')).rejects.toThrow('Invalid response from multi-factor verification');
    expect(getAccessToken()).toBeNull();
  });

  it('startEnrollment and confirmEnrollment pass through to the service', async () => {
    apiPost.mockResolvedValueOnce({ data: { secret: 'S' } });
    post.mockResolvedValueOnce({ data: { recovery_codes: ['r1'] } });
    const { result } = renderHook(() => useAuth());
    await expect(result.current.startEnrollment('enr-1')).resolves.toEqual({ secret: 'S' });
    expect(apiPost).toHaveBeenCalledWith('/auth/login/2fa/enroll/start', { enrollment_token: 'enr-1' });
    await expect(result.current.confirmEnrollment('enr-1', ' 123456 ')).resolves.toEqual({ recovery_codes: ['r1'] });
    expect(post).toHaveBeenCalledWith('/api/auth/login/2fa/enroll/confirm', { enrollment_token: 'enr-1', code: '123456' });
  });
});
