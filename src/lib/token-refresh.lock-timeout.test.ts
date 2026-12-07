import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { __resetTokenRefreshForTests, refreshAccessToken } from './token-refresh';
import { clearTokens, getAccessToken } from './auth-client';

// A-H4: a tab that waits too long for the cross-tab refresh lock gives up after 15 s.
describe('token refresh: Web Lock wait times out', () => {
  beforeEach(() => {
    __resetTokenRefreshForTests();
    clearTokens();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('aborts the lock request after 15 s; no refresh call, no redirect, no token', async () => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    const post = vi.spyOn(axios, 'post');
    let seenSignal: AbortSignal | undefined;
    const request = vi.fn(
      (_name: string, opts: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          // Another tab holds the lock: the callback never runs until the signal aborts.
          seenSignal = opts.signal;
          opts.signal?.addEventListener('abort', () => reject(new Error('lock wait aborted')));
        }),
    );
    vi.stubGlobal('navigator', { locks: { request } });

    const pending = refreshAccessToken();
    const settled = expect(pending).rejects.toThrow('lock wait aborted');
    expect(seenSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(seenSignal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await settled;

    expect(seenSignal?.aborted).toBe(true);
    expect(post).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
  });
});
