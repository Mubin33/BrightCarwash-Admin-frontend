import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/axios-instance', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/lib/bff-client', () => ({ default: { post: vi.fn() } }));
vi.mock('@/lib/token-refresh', () => ({ restoreSession: vi.fn() }));

import axiosInstance from '@/lib/axios-instance';
import bffClient from '@/lib/bff-client';
import {
  changePassword,
  forgotPassword,
  getProfile,
  parseMfaError,
  setPassword,
  verify2fa,
} from './auth.service';

const apiPost = vi.mocked(axiosInstance.post);
const apiGet = vi.mocked(axiosInstance.get);
const bffPost = vi.mocked(bffClient.post);

beforeEach(() => vi.resetAllMocks());

describe('auth service calls', () => {
  it('verify2fa posts the trimmed code to the BFF', async () => {
    bffPost.mockResolvedValue({ data: { success: true } });
    await expect(verify2fa({ challenge_token: 'ch-1', code: ' 123456 ' })).resolves.toEqual({ success: true });
    expect(bffPost).toHaveBeenCalledWith('/api/auth/login/2fa/verify', { challenge_token: 'ch-1', code: '123456' });
  });

  it.each([
    ['forgotPassword', () => forgotPassword({ email: 'a@example.com' }), '/auth/forgot-password/send-otp', { email: 'a@example.com' }],
    ['changePassword', () => changePassword({ old_password: 'o', new_password: 'n' }), '/auth/change-password', { old_password: 'o', new_password: 'n' }],
    ['setPassword', () => setPassword({ email: 'a@example.com', token: 't', password: 'p' }), '/auth/set-password', { email: 'a@example.com', token: 't', password: 'p' }],
  ])('%s posts to the backend and returns its body', async (_name, call, url, body) => {
    apiPost.mockResolvedValue({ data: { success: true, message: 'ok' } });
    await expect(call()).resolves.toEqual({ success: true, message: 'ok' });
    expect(apiPost).toHaveBeenCalledWith(url, body);
  });

  it('getProfile falls back to the staff role and no permissions when the backend omits them', async () => {
    apiGet.mockResolvedValue({
      data: { data: { id: 'u1', first_name: 'A', last_name: 'B', email: 'a@example.com', avatar: null } },
    });
    await expect(getProfile()).resolves.toMatchObject({ role: 'staff', roleId: undefined, roles: [], roleIds: [], permissions: [] });
  });
});

describe('parseMfaError: Retry-After forms', () => {
  const tooMany = (headers: unknown, data: Record<string, unknown> = {}) => ({ response: { status: 429, headers, data } });

  it('uses a numeric header value', () => {
    expect(parseMfaError(tooMany({ 'retry-after': 90 })).retryAfter).toBe(90);
  });

  it('ignores a non-positive numeric header and uses the default minute', () => {
    expect(parseMfaError(tooMany({ 'Retry-After': 0 })).retryAfter).toBe(60);
  });

  it('reads a header object whose get() has no value through its plain keys', () => {
    const headers = { get: () => null, 'Retry-After': '120' };
    const parsed = parseMfaError(tooMany(headers));
    expect(parsed.retryAfter).toBe(120);
    expect(parsed.message).toBe('Too many attempts. Try again in 2 minutes.');
  });
});
