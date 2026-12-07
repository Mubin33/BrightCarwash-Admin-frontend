import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AxiosError, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import axiosInstance from './axios-instance';
import { clearTokens, setAccessToken } from './auth-client';
import { refreshAccessToken } from './token-refresh';

// The refresh call is the boundary: the interceptor decides whether to use it.
vi.mock('./token-refresh', () => ({
  refreshAccessToken: vi.fn(),
}));

const refresh = vi.mocked(refreshAccessToken);
const RESET_URL = '/admin/members/m1/2fa/reset';

function respond(config: InternalAxiosRequestConfig, status: number, data: unknown): AxiosResponse {
  return { data, status, statusText: '', headers: {}, config };
}

/** Answers the first request with `first`, every retry with 200 { ok: true }. */
function adapterAnswering(first: { status: number; data: unknown }) {
  const seen: Array<string | undefined> = [];
  const adapter: AxiosAdapter = async (config) => {
    seen.push(config.headers?.Authorization as string | undefined);
    if (seen.length === 1 && first.status >= 400) {
      throw new AxiosError(
        `Request failed with status code ${first.status}`,
        AxiosError.ERR_BAD_REQUEST,
        config,
        null,
        respond(config, first.status, first.data),
      );
    }
    return respond(config, 200, { ok: true });
  };
  return { adapter, seen };
}

describe('axiosInstance 401 handling: wrong MFA code is not a dead session (backend #118)', () => {
  const originalAdapter = axiosInstance.defaults.adapter;

  beforeEach(() => {
    refresh.mockReset();
    clearTokens();
    setAccessToken('AT-old');
  });

  afterEach(() => {
    axiosInstance.defaults.adapter = originalAdapter;
    clearTokens();
  });

  it('rejects 401 MFA_CODE_INVALID as is: no refresh and no retry', async () => {
    const { adapter, seen } = adapterAnswering({
      status: 401,
      data: { code: 'MFA_CODE_INVALID', message: 'Invalid authenticator code' },
    });
    axiosInstance.defaults.adapter = adapter;

    const err = await axiosInstance.post(RESET_URL, { mfa_code: '000000' }).catch((e: AxiosError) => e);

    expect(err).toBeInstanceOf(AxiosError);
    expect((err as AxiosError).response?.status).toBe(401);
    expect((err as AxiosError).response?.data).toEqual({
      code: 'MFA_CODE_INVALID',
      message: 'Invalid authenticator code',
    });
    expect(refresh).not.toHaveBeenCalled();
    // A retry would count a second wrong attempt towards the admin's own MFA lock
    expect(seen).toEqual(['Bearer AT-old']);
  });

  it('rejects 401 MFA_PASSWORD_INCORRECT as is: no refresh and no retry', async () => {
    const { adapter, seen } = adapterAnswering({
      status: 401,
      data: { code: 'MFA_PASSWORD_INCORRECT', message: 'Incorrect password' },
    });
    axiosInstance.defaults.adapter = adapter;

    const err = await axiosInstance
      .post('/auth/2fa/enable/start', { password: 'nope' })
      .catch((e: AxiosError) => e);

    expect((err as AxiosError).response?.status).toBe(401);
    expect(refresh).not.toHaveBeenCalled();
    // A retry would count a second wrong password towards the account's MFA lock
    expect(seen).toEqual(['Bearer AT-old']);
  });

  it.each([
    ['no code', { message: 'Unauthorized' }],
    ['another code', { code: 'TOKEN_EXPIRED' }],
    ['a non-string code', { code: 401 }],
    ['an empty body', undefined],
  ])('still refreshes and retries any other 401 (%s)', async (_label, data) => {
    const { adapter, seen } = adapterAnswering({ status: 401, data });
    axiosInstance.defaults.adapter = adapter;
    // Like the real refresh, store the new token (the request interceptor reads it on retry)
    refresh.mockImplementationOnce(async () => {
      setAccessToken('AT-new');
      return 'AT-new';
    });

    const res = await axiosInstance.post(RESET_URL, { mfa_code: '123456' });

    expect(res.data).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(seen).toEqual(['Bearer AT-old', 'Bearer AT-new']);
  });

  it('does not treat MFA_CODE_INVALID on another status as a session error either', async () => {
    const { adapter, seen } = adapterAnswering({ status: 400, data: { code: 'MFA_CODE_INVALID' } });
    axiosInstance.defaults.adapter = adapter;

    await expect(axiosInstance.post(RESET_URL, {})).rejects.toMatchObject({ response: { status: 400 } });
    expect(refresh).not.toHaveBeenCalled();
    expect(seen).toHaveLength(1);
  });
});
