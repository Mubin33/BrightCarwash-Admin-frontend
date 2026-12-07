import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import axios from 'axios';
import {
  BFF_REFRESH_URL,
  MFA_REAUTH_REQUIRED,
  __resetTokenRefreshForTests,
  loginUrlFor,
  readCsrfToken,
  refreshAccessToken,
  restoreSession,
  setOnSessionExpired,
} from './token-refresh';
import { clearTokens, getAccessToken, setAccessToken } from './auth-client';

function httpError(status: number, code?: string): Error {
  return Object.assign(new Error(`HTTP ${status}`), {
    response: { status, data: code ? { code } : {} },
  });
}

interface BrowserStubs {
  assign: ReturnType<typeof vi.fn>;
  posted: unknown[];
  sessionClear: ReturnType<typeof vi.fn>;
  storage: Map<string, string>;
}

/** A minimal browser: window.location, sessionStorage, localStorage and BroadcastChannel. */
function stubBrowser(options: { locks?: unknown; broadcast?: boolean } = {}): BrowserStubs {
  const assign = vi.fn();
  const posted: unknown[] = [];
  const sessionClear = vi.fn();
  const storage = new Map<string, string>();
  class FakeChannel {
    postMessage(m: unknown) {
      posted.push(m);
    }
    close() {}
  }
  const win: Record<string, unknown> = { location: { assign } };
  if (options.broadcast !== false) win.BroadcastChannel = FakeChannel;
  vi.stubGlobal('window', win);
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  vi.stubGlobal('sessionStorage', { clear: sessionClear });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => void storage.set(k, v),
    removeItem: (k: string) => void storage.delete(k),
  });
  vi.stubGlobal('navigator', options.locks ? { locks: options.locks } : {});
  return { assign, posted, sessionClear, storage };
}

describe('AU5 token refresh through the same-origin BFF (F-07)', () => {
  let post: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    __resetTokenRefreshForTests();
    clearTokens();
    vi.stubGlobal('navigator', {});
    post = vi.spyOn(axios, 'post');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('posts to the BFF with no body and keeps the new access token in memory only', async () => {
    post.mockResolvedValue({ data: { access_token: 'new-access' } });

    await expect(refreshAccessToken()).resolves.toBe('new-access');

    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(BFF_REFRESH_URL, null, {
      timeout: 15000,
      withCredentials: true,
      headers: {},
    });
    expect(getAccessToken()).toBe('new-access');
  });

  it('sends the CSRF cookie value as the X-CSRF-Token header', async () => {
    vi.stubGlobal('document', { cookie: 'a=1; bs_admin_csrf=tok%2Fen; b=2' });
    post.mockResolvedValue({ data: { access_token: 'new-access' } });

    await refreshAccessToken();

    expect(post).toHaveBeenCalledWith(BFF_REFRESH_URL, null, {
      timeout: 15000,
      withCredentials: true,
      headers: { 'x-csrf-token': 'tok/en' },
    });
  });

  it('readCsrfToken is null without a document or without the cookie', () => {
    expect(readCsrfToken()).toBeNull();
    vi.stubGlobal('document', { cookie: 'a=1' });
    expect(readCsrfToken()).toBeNull();
  });

  it('shares one request between concurrent callers in a tab', async () => {
    let resolve!: (v: unknown) => void;
    post.mockReturnValue(new Promise((r) => (resolve = r)));

    const a = refreshAccessToken();
    const b = refreshAccessToken();
    const c = restoreSession();
    resolve({ data: { access_token: 'shared' } });

    await expect(Promise.all([a, b, c])).resolves.toEqual(['shared', 'shared', 'shared']);
    expect(post).toHaveBeenCalledTimes(1);

    // The next refresh after the first settles is a new request
    post.mockResolvedValue({ data: { access_token: 'second' } });
    await expect(refreshAccessToken()).resolves.toBe('second');
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('treats a reply without an access token as a transient failure', async () => {
    const { assign } = stubBrowser();
    setAccessToken('old');
    post.mockResolvedValue({ data: {} });

    await expect(refreshAccessToken()).rejects.toThrow('Refresh response missing access token');
    expect(getAccessToken()).toBe('old');
    expect(assign).not.toHaveBeenCalled();
  });

  it('a refused refresh (401) clears the token, signs every tab out and goes to sign-in', async () => {
    const { assign, posted, sessionClear } = stubBrowser();
    const handler = vi.fn();
    setOnSessionExpired(handler);
    setAccessToken('old');
    post.mockRejectedValue(httpError(401));

    await expect(refreshAccessToken()).rejects.toThrow('HTTP 401');

    expect(getAccessToken()).toBeNull();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(sessionClear).toHaveBeenCalledTimes(1);
    expect(posted).toEqual(['logout']);
    expect(assign).toHaveBeenCalledWith('/login?expired=true');
  });

  it('401 MFA_REAUTH_REQUIRED sends the user to sign-in with the re-authentication message', async () => {
    const { assign } = stubBrowser();
    post.mockRejectedValue(httpError(401, MFA_REAUTH_REQUIRED));

    await expect(refreshAccessToken()).rejects.toThrow();
    expect(assign).toHaveBeenCalledWith('/login?reauth=true');
  });

  it('403 is also refused, and a second refusal does not redirect again', async () => {
    const { assign } = stubBrowser();
    const handler = vi.fn();
    setOnSessionExpired(handler);
    post.mockRejectedValue(httpError(403));

    await expect(refreshAccessToken()).rejects.toThrow();
    await expect(refreshAccessToken()).rejects.toThrow();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('a throwing session-expired callback is logged and the redirect still happens', async () => {
    const { assign } = stubBrowser();
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    setOnSessionExpired(() => {
      throw new Error('boom');
    });
    post.mockRejectedValue(httpError(401));

    await expect(refreshAccessToken()).rejects.toThrow();
    expect(error).toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith('/login?expired=true');
  });

  it('survives sessionStorage and BroadcastChannel failures during sign-out', async () => {
    const { assign } = stubBrowser();
    vi.stubGlobal('sessionStorage', {
      clear: () => {
        throw new Error('blocked');
      },
    });
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        constructor() {
          throw new Error('unsupported');
        }
      },
    );
    post.mockRejectedValue(httpError(401));

    await expect(refreshAccessToken()).rejects.toThrow();
    expect(assign).toHaveBeenCalledWith('/login?expired=true');
  });

  it('skips the broadcast when the browser has no BroadcastChannel', async () => {
    const { assign, posted } = stubBrowser({ broadcast: false });
    post.mockRejectedValue(httpError(401));

    await expect(refreshAccessToken()).rejects.toThrow();
    expect(posted).toEqual([]);
    expect(assign).toHaveBeenCalled();
  });

  it('without a window (server render) a refusal only clears the token', async () => {
    setAccessToken('old');
    post.mockRejectedValue(httpError(401));

    await expect(refreshAccessToken()).rejects.toThrow();
    expect(getAccessToken()).toBeNull();
  });

  it.each([
    ['a 500', httpError(500)],
    ['a 502 from the BFF', httpError(502)],
    ['a network error', new Error('Network Error')],
    ['a timeout', Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED' })],
  ])('%s is transient: the session and the token are kept (A-8)', async (_label, err) => {
    const { assign, sessionClear } = stubBrowser();
    setAccessToken('old');
    post.mockRejectedValue(err);

    await expect(refreshAccessToken()).rejects.toBe(err);
    expect(getAccessToken()).toBe('old');
    expect(assign).not.toHaveBeenCalled();
    expect(sessionClear).not.toHaveBeenCalled();
  });

  it('wraps a non-Error rejection', async () => {
    post.mockRejectedValue('plain string');
    await expect(refreshAccessToken()).rejects.toThrow('plain string');
  });

  it('ignores a non-string error code', async () => {
    const { assign } = stubBrowser();
    post.mockRejectedValue(
      Object.assign(new Error('x'), { response: { status: 401, data: { code: 42 } } }),
    );
    await expect(refreshAccessToken()).rejects.toThrow();
    expect(assign).toHaveBeenCalledWith('/login?expired=true');
  });

  describe('restoreSession (page load)', () => {
    it('returns the access token on success', async () => {
      post.mockResolvedValue({ data: { access_token: 'restored' } });
      await expect(restoreSession()).resolves.toBe('restored');
      expect(getAccessToken()).toBe('restored');
    });

    it('returns null and never redirects when there is no session', async () => {
      const { assign } = stubBrowser();
      const handler = vi.fn();
      setOnSessionExpired(handler);
      post.mockRejectedValue(httpError(401, 'NO_SESSION'));

      await expect(restoreSession()).resolves.toBeNull();
      expect(assign).not.toHaveBeenCalled();
      expect(handler).not.toHaveBeenCalled();
    });

    it('returns null on a transient failure', async () => {
      post.mockRejectedValue(httpError(503));
      await expect(restoreSession()).resolves.toBeNull();
    });
  });

  describe('cross-tab lock (A-H4): tabs share one rotating refresh cookie', () => {
    it('runs the refresh inside a Web Lock with an abort signal', async () => {
      const request = vi.fn(async (_name: string, _opts: unknown, cb: () => Promise<unknown>) => cb());
      stubBrowser({ locks: { request } });
      post.mockResolvedValue({ data: { access_token: 'locked' } });

      await expect(refreshAccessToken()).resolves.toBe('locked');
      expect(request).toHaveBeenCalledTimes(1);
      expect(request.mock.calls[0][0]).toBe('brightside_auth_token_refresh_lock');
      expect((request.mock.calls[0][1] as { signal?: AbortSignal }).signal).toBeInstanceOf(
        AbortSignal,
      );
    });

    it('uses empty lock options when AbortController is unavailable', async () => {
      const request = vi.fn(async (_name: string, _opts: unknown, cb: () => Promise<unknown>) => cb());
      stubBrowser({ locks: { request } });
      vi.stubGlobal('AbortController', undefined);
      post.mockResolvedValue({ data: { access_token: 'ok' } });

      await expect(refreshAccessToken()).resolves.toBe('ok');
      expect(request.mock.calls[0][1]).toEqual({});
    });

    it('a failed lock acquisition is a transient failure', async () => {
      const { assign } = stubBrowser({
        locks: { request: vi.fn().mockRejectedValue(new Error('aborted')) },
      });
      await expect(refreshAccessToken()).rejects.toThrow('aborted');
      expect(post).not.toHaveBeenCalled();
      expect(assign).not.toHaveBeenCalled();
    });

    it('a rejected lock with a non-Error value is wrapped', async () => {
      stubBrowser({ locks: { request: vi.fn().mockRejectedValue('nope') } });
      await expect(refreshAccessToken()).rejects.toThrow('nope');
    });

    it('falls back to a localStorage lease and releases it afterwards', async () => {
      const { storage } = stubBrowser();
      post.mockImplementation(async () => {
        expect(storage.has('brightside_auth_token_refresh_lock_lease')).toBe(true);
        return { data: { access_token: 'leased' } };
      });

      await expect(refreshAccessToken()).resolves.toBe('leased');
      expect(storage.has('brightside_auth_token_refresh_lock_lease')).toBe(false);
    });

    it('takes over an expired lease', async () => {
      const { storage } = stubBrowser();
      storage.set(
        'brightside_auth_token_refresh_lock_lease',
        JSON.stringify({ tabId: 'other', expiresAt: Date.now() - 1 }),
      );
      post.mockResolvedValue({ data: { access_token: 'ok' } });

      await expect(refreshAccessToken()).resolves.toBe('ok');
      expect(storage.has('brightside_auth_token_refresh_lock_lease')).toBe(false);
    });

    it('waits for another tab that holds the lease, then proceeds', async () => {
      vi.useFakeTimers();
      const { storage } = stubBrowser();
      storage.set(
        'brightside_auth_token_refresh_lock_lease',
        JSON.stringify({ tabId: 'other', expiresAt: Date.now() + 200 }),
      );
      post.mockResolvedValue({ data: { access_token: 'after-wait' } });

      const pending = refreshAccessToken();
      await vi.advanceTimersByTimeAsync(100);
      expect(post).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      await expect(pending).resolves.toBe('after-wait');
    });

    it('gives up waiting after 15 seconds rather than hanging, and keeps the other tab lease', async () => {
      vi.useFakeTimers();
      const { storage } = stubBrowser();
      const lease = JSON.stringify({ tabId: 'other', expiresAt: Date.now() + 60000 });
      storage.set('brightside_auth_token_refresh_lock_lease', lease);
      post.mockResolvedValue({ data: { access_token: 'late' } });

      const pending = refreshAccessToken();
      await vi.advanceTimersByTimeAsync(15200);
      await expect(pending).resolves.toBe('late');
      expect(storage.get('brightside_auth_token_refresh_lock_lease')).toBe(lease);
    });

    it('proceeds when localStorage throws', async () => {
      stubBrowser();
      vi.stubGlobal('localStorage', {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
        removeItem: () => {},
      });
      post.mockResolvedValue({ data: { access_token: 'ok' } });
      await expect(refreshAccessToken()).resolves.toBe('ok');
    });

    it('treats a lease that vanished after writing as acquired', async () => {
      stubBrowser();
      const store = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: () => {},
        removeItem: (k: string) => void store.delete(k),
      });
      post.mockResolvedValue({ data: { access_token: 'ok' } });
      await expect(refreshAccessToken()).resolves.toBe('ok');
    });
  });

  it('loginUrlFor maps only MFA_REAUTH_REQUIRED to the re-authentication notice', () => {
    expect(loginUrlFor(MFA_REAUTH_REQUIRED)).toBe('/login?reauth=true');
    expect(loginUrlFor('NO_SESSION')).toBe('/login?expired=true');
    expect(loginUrlFor()).toBe('/login?expired=true');
  });
});
