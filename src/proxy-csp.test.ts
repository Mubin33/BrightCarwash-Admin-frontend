import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy, config } from './proxy';

function scriptSrc(policy: string | null): string {
  return (policy ?? '').split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src ')) ?? '';
}

function nonceOf(policy: string | null): string | undefined {
  return scriptSrc(policy).match(/'nonce-([A-Za-z0-9+/=]+)'/)?.[1];
}

describe('proxy CSP nonce (#122)', () => {
  it('sends a script-src nonce, without unsafe-inline, on the pages it lets through', () => {
    const res = proxy(new NextRequest('http://localhost/login'));
    const policy = res.headers.get('content-security-policy');
    const nonce = nonceOf(policy);
    expect(nonce).toBeTruthy();
    expect(scriptSrc(policy)).not.toContain("'unsafe-inline'");
    // Forwarded to the render, so Next.js can put the same nonce on its inline scripts.
    expect(res.headers.get('x-middleware-request-x-nonce')).toBe(nonce);
    expect(res.headers.get('x-middleware-request-content-security-policy')).toBe(policy);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
  });

  it('uses a new nonce for every request', () => {
    const first = nonceOf(proxy(new NextRequest('http://localhost/login')).headers.get('content-security-policy'));
    const second = nonceOf(proxy(new NextRequest('http://localhost/login')).headers.get('content-security-policy'));
    expect(first).toBeTruthy();
    expect(second).not.toBe(first);
  });

  it('never trusts a nonce sent by the client', () => {
    const req = new NextRequest('http://localhost/login', { headers: { 'x-nonce': 'attacker' } });
    const res = proxy(req);
    expect(res.headers.get('x-middleware-request-x-nonce')).not.toBe('attacker');
    expect(nonceOf(res.headers.get('content-security-policy'))).not.toBe('attacker');
  });

  it('still redirects an unauthenticated user from a protected page to login', () => {
    const res = proxy(new NextRequest('http://localhost/dashboard'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost/login?redirect=%2Fdashboard');
  });

  it('runs on every page route but not on static files', () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    for (const path of ['/', '/login', '/leads/123', '/campaigns', '/some-new-page']) {
      expect(matcher.test(path), path).toBe(true);
    }
    for (const path of ['/_next/static/chunks/a.js', '/_next/image', '/images/logo.png', '/icons/x.svg', '/video/a.mp4', '/favicon.ico']) {
      expect(matcher.test(path), path).toBe(false);
    }
  });
});
