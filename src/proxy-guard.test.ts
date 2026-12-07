import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from './proxy';

/*
 * Route guard (AUTH-013) after F-07: the proxy reads only the HttpOnly `bs_admin_session` flag
 * cookie that the auth BFF sets. Tokens are no longer readable here, and the old script-written
 * `accessToken` / `refreshToken` cookies are expired on the way through.
 */

function request(path: string, cookies: Record<string, string> = {}): NextRequest {
  const cookie = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  return new NextRequest(`http://localhost${path}`, cookie ? { headers: { cookie } } : undefined);
}

const SIGNED_IN = { bs_admin_session: '1' };

function location(res: Response): string | null {
  return res.headers.get('location');
}

/** True when the proxy let the request through to the page (NextResponse.next). */
function passedThrough(res: Response): boolean {
  return res.headers.get('x-middleware-next') === '1';
}

describe('proxy session-cookie guard (F-07)', () => {
  it('lets a signed-in user (session flag "1") open a protected page', () => {
    const res = proxy(request('/leads/42', SIGNED_IN));
    expect(passedThrough(res)).toBe(true);
    expect(location(res)).toBeNull();
  });

  it.each([
    ['no cookie', {}],
    ['a session flag other than "1"', { bs_admin_session: 'true' }],
    ['an empty session flag', { bs_admin_session: '' }],
    // The old token cookies no longer count as a session, even with a valid-looking JWT
    ['only a legacy accessToken cookie', { accessToken: 'eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjk5OTk5OTk5OTl9.sig' }],
    ['only a legacy refreshToken cookie', { refreshToken: 'rt' }],
  ])('sends a protected page to login with %s', (_label, cookies) => {
    const res = proxy(request('/teams', cookies));
    expect(res.status).toBe(307);
    expect(location(res)).toBe('http://localhost/login?redirect=%2Fteams');
  });

  it('keeps nested protected paths as the redirect target', () => {
    const res = proxy(request('/website-cms/faq'));
    expect(location(res)).toBe('http://localhost/login?redirect=%2Fwebsite-cms%2Ffaq');
  });

  it('does not guard paths that only share a prefix with a protected section', () => {
    const res = proxy(request('/dashboards-public'));
    expect(passedThrough(res)).toBe(true);
  });

  it('sends a signed-in user from the sign-in page and from / to the dashboard', () => {
    for (const path of ['/login', '/forgot-password', '/']) {
      const res = proxy(request(path, SIGNED_IN));
      expect(res.status, path).toBe(307);
      expect(location(res), path).toBe('http://localhost/dashboard');
    }
  });

  it('lets a signed-out user open the public pages', () => {
    for (const path of ['/', '/login', '/reset-password']) {
      expect(passedThrough(proxy(request(path))), path).toBe(true);
    }
  });

  describe('invitation link (UAT 6 Nov, bug 1, #200)', () => {
    const link = '/set-password?token=abc.def&email=new.member%40example.com';

    it.each([link, '/auth/set-password?token=abc.def&email=new.member%40example.com'])(
      'opens %s in a browser that is signed in as another user',
      (path) => {
        const res = proxy(request(path, SIGNED_IN));
        expect(passedThrough(res)).toBe(true);
        expect(location(res)).toBeNull();
        expect(res.headers.get('content-security-policy')).toBeTruthy();
      },
    );

    it('opens it in a signed-out browser', () => {
      expect(passedThrough(proxy(request(link)))).toBe(true);
    });

    it('still sends a signed-in user away from the other sign-in pages', () => {
      for (const path of ['/reset-password', '/verify-otp', '/signup']) {
        expect(location(proxy(request(path, SIGNED_IN))), path).toBe('http://localhost/dashboard');
      }
    });
  });

  describe('sign-in requested by the client (?signin, ?expired, ?reauth)', () => {
    it.each(['/login?signin=1', '/login?expired=true', '/login?reauth=true', '/login?signin'])(
      'shows %s even when a stale session flag is still set',
      (path) => {
        const res = proxy(request(path, SIGNED_IN));
        expect(passedThrough(res)).toBe(true);
        expect(location(res)).toBeNull();
        expect(res.headers.get('content-security-policy')).toBeTruthy();
      },
    );

    it('applies to the other public auth pages too', () => {
      expect(passedThrough(proxy(request('/forgot-password?expired=true', SIGNED_IN)))).toBe(true);
    });

    it('does not apply to other query parameters', () => {
      const res = proxy(request('/login?redirect=%2Fleads', SIGNED_IN));
      expect(location(res)).toBe('http://localhost/dashboard');
    });

    it('still sends a signed-in user from / to the dashboard', () => {
      const res = proxy(request('/?signin=1', SIGNED_IN));
      expect(location(res)).toBe('http://localhost/dashboard');
    });

    it('does not open protected pages without a session', () => {
      const res = proxy(request('/dashboard?signin=1'));
      expect(location(res)).toBe('http://localhost/login?redirect=%2Fdashboard');
    });
  });

  describe('legacy token cookie purge', () => {
    function expired(res: ReturnType<typeof proxy>, name: string) {
      const c = res.cookies.get(name);
      return c !== undefined && c.value === '' && c.maxAge === 0 && c.path === '/';
    }

    it('expires both legacy cookies on a page that is let through', () => {
      const res = proxy(request('/leads', { ...SIGNED_IN, accessToken: 'at', refreshToken: 'rt' }));
      expect(passedThrough(res)).toBe(true);
      expect(expired(res, 'accessToken')).toBe(true);
      expect(expired(res, 'refreshToken')).toBe(true);
      const setCookie = res.headers.get('set-cookie') ?? '';
      expect(setCookie).toMatch(/accessToken=;/);
      expect(setCookie).toMatch(/refreshToken=;/);
    });

    it('expires them on the redirect to login as well', () => {
      const res = proxy(request('/payments', { accessToken: 'at', refreshToken: 'rt' }));
      expect(res.status).toBe(307);
      expect(expired(res, 'accessToken')).toBe(true);
      expect(expired(res, 'refreshToken')).toBe(true);
    });

    it('only expires the legacy cookies that are present', () => {
      const res = proxy(request('/login', { refreshToken: 'rt' }));
      expect(expired(res, 'refreshToken')).toBe(true);
      expect(res.cookies.get('accessToken')).toBeUndefined();
    });

    it('never touches the BFF session cookie and sets nothing without legacy cookies', () => {
      const res = proxy(request('/leads', SIGNED_IN));
      expect(res.cookies.get('bs_admin_session')).toBeUndefined();
      expect(res.headers.get('set-cookie')).toBeNull();
    });
  });
});
