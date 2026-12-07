import axios from 'axios';
import { clearTokens, setAccessToken } from '@/lib/auth-client';
import { CSRF_COOKIE, CSRF_HEADER } from '@/lib/bff/session-cookies';

/** Same-origin BFF route (src/app/api/auth/refresh). The refresh token is its HttpOnly cookie. */
export const BFF_REFRESH_URL = '/api/auth/refresh';
export const MFA_REAUTH_REQUIRED = 'MFA_REAUTH_REQUIRED';

const REFRESH_TIMEOUT = 15000; // 15 seconds strict timeout
const REFRESH_LOCK_NAME = 'brightside_auth_token_refresh_lock';

type RefreshOutcome =
  | { ok: true; token: string }
  | { ok: false; error: Error; refused: boolean; code?: string };

function errorInfo(error: unknown): { status?: number; code?: string } {
  const response = (error as { response?: { status?: number; data?: { code?: unknown } } })
    ?.response;
  const code = response?.data?.code;
  return { status: response?.status, code: typeof code === 'string' ? code : undefined };
}

type SessionExpiredHandler = () => void;
let sessionExpiredHandler: SessionExpiredHandler | null = null;

export function setOnSessionExpired(handler: SessionExpiredHandler): void {
  sessionExpiredHandler = handler;
}

let expiring = false;

/** Where a refused refresh sends the user. MFA_REAUTH_REQUIRED gets its own message. */
export function loginUrlFor(code?: string): string {
  return code === MFA_REAUTH_REQUIRED ? '/login?reauth=true' : '/login?expired=true';
}

function handleSessionExpired(code?: string): void {
  clearTokens();
  if (expiring) return;
  expiring = true;

  if (sessionExpiredHandler) {
    try {
      sessionExpiredHandler();
    } catch (e) {
      console.error('Failed to execute session expired callback:', e);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      sessionStorage.clear();
    } catch {}

    // The session cookie is shared, so every tab has lost its session: sign them all out.
    if ('BroadcastChannel' in window) {
      try {
        const channel = new BroadcastChannel('auth_permissions_sync');
        channel.postMessage('logout');
        channel.close();
      } catch {}
    }

    window.location.assign(loginUrlFor(code));
  }
}

/** The CSRF token the BFF set in its readable cookie, or null when there is none. */
export function readCsrfToken(): string | null {
  if (typeof document === 'undefined') return null;
  const prefix = `${CSRF_COOKIE}=`;
  const entry = document.cookie.split('; ').find((part) => part.startsWith(prefix));
  return entry ? decodeURIComponent(entry.slice(prefix.length)) : null;
}

async function performRefresh(): Promise<RefreshOutcome> {
  try {
    const csrf = readCsrfToken();
    const { data } = await axios.post(BFF_REFRESH_URL, null, {
      timeout: REFRESH_TIMEOUT,
      withCredentials: true,
      headers: csrf ? { [CSRF_HEADER]: csrf } : {},
    });
    const token = data?.access_token;
    if (typeof token !== 'string' || !token) {
      return { ok: false, error: new Error('Refresh response missing access token'), refused: false };
    }
    setAccessToken(token);
    return { ok: true, token };
  } catch (error) {
    const { status, code } = errorInfo(error);
    return {
      ok: false,
      error: error instanceof Error ? error : new Error(String(error)),
      // Only a refused refresh ends the session. Timeouts, 5xx and offline keep it (A-8).
      refused: status === 401 || status === 403,
      code,
    };
  }
}

/**
 * Cross-tab mutual exclusion fallback for browsers without the Web Locks API (A-H4).
 * Uses a localStorage lease (6000ms) so a crashed tab cannot hold the lock forever.
 */
async function requestFallbackLock<T>(lockName: string, action: () => Promise<T>): Promise<T> {
  if (typeof window === 'undefined') {
    return await action();
  }

  const LOCK_KEY = `${lockName}_lease`;
  const LOCK_LEASE_MS = 6000;
  const POLL_INTERVAL_MS = 80;
  const MAX_WAIT_MS = 15000;
  const startTime = Date.now();
  const tabId = `${Date.now()}_${Math.random()}`;

  const tryAcquire = (): boolean => {
    try {
      const existing = localStorage.getItem(LOCK_KEY);
      const now = Date.now();
      if (existing) {
        const parsed = JSON.parse(existing);
        if (now < parsed.expiresAt) {
          return false;
        }
      }
      localStorage.setItem(LOCK_KEY, JSON.stringify({ tabId, expiresAt: now + LOCK_LEASE_MS }));
      const check = localStorage.getItem(LOCK_KEY);
      return check ? JSON.parse(check).tabId === tabId : true;
    } catch {
      return true;
    }
  };

  const release = (): void => {
    try {
      const existing = localStorage.getItem(LOCK_KEY);
      if (existing && JSON.parse(existing).tabId === tabId) {
        localStorage.removeItem(LOCK_KEY);
      }
    } catch {}
  };

  while (!tryAcquire()) {
    if (Date.now() - startTime > MAX_WAIT_MS) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  try {
    return await action();
  } finally {
    release();
  }
}

/**
 * Serialises refreshes across tabs. Every tab shares one rotating refresh cookie, and the
 * backend treats a replayed refresh token as theft, so two tabs must never refresh at once.
 */
async function withRefreshLock(action: () => Promise<RefreshOutcome>): Promise<RefreshOutcome> {
  if (typeof navigator !== 'undefined' && 'locks' in navigator) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const lockTimeout = controller ? setTimeout(() => controller.abort(), REFRESH_TIMEOUT) : null;
    try {
      interface LockManagerWithSignal {
        request(
          name: string,
          options: unknown,
          callback: () => Promise<RefreshOutcome>,
        ): Promise<RefreshOutcome>;
      }
      return await (navigator.locks as unknown as LockManagerWithSignal).request(
        REFRESH_LOCK_NAME,
        controller ? { signal: controller.signal } : {},
        async () => {
          if (lockTimeout) clearTimeout(lockTimeout);
          return action();
        },
      );
    } finally {
      if (lockTimeout) clearTimeout(lockTimeout);
    }
  }
  // A-H4 Fallback: Web Locks unsupported (e.g. Safari < 15.4)
  return requestFallbackLock(REFRESH_LOCK_NAME, action);
}

let inFlight: Promise<RefreshOutcome> | null = null;

/** One refresh per tab at a time: concurrent callers share the same request. */
function runRefresh(): Promise<RefreshOutcome> {
  if (!inFlight) {
    inFlight = withRefreshLock(performRefresh)
      .catch(
        (error): RefreshOutcome => ({
          ok: false,
          error: error instanceof Error ? error : new Error(String(error)),
          refused: false,
        }),
      )
      .finally(() => {
        inFlight = null;
      });
  }
  return inFlight;
}

/**
 * Gets a new access token through the BFF. A refused refresh (401/403) signs every tab out and
 * goes to the sign-in page; MFA_REAUTH_REQUIRED shows the "sign in again" message there.
 */
export async function refreshAccessToken(): Promise<string> {
  const outcome = await runRefresh();
  if (outcome.ok) return outcome.token;
  if (outcome.refused) handleSessionExpired(outcome.code);
  throw outcome.error;
}

/**
 * Restores the in-memory access token after a page load. Never redirects: with no session it
 * resolves to null and the caller shows the signed-out state.
 */
export async function restoreSession(): Promise<string | null> {
  const outcome = await runRefresh();
  return outcome.ok ? outcome.token : null;
}

/** Test hook: resets module state between tests. */
export function __resetTokenRefreshForTests(): void {
  inFlight = null;
  expiring = false;
  sessionExpiredHandler = null;
}
