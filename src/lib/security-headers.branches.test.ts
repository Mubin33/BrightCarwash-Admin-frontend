import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCsp, getImageRemotePatterns, getSecurityHeaders } from './security-headers';

// AU6: every configuration branch of the CSP and image-host builders (critical module, 100%).
const ENV_KEYS = [
  'NEXT_PUBLIC_API_BASE_URL',
  'NEXT_PUBLIC_AI_BASE_URL',
  'NEXT_PUBLIC_STORAGE_URL',
  'NEXT_PUBLIC_SOCKET_URL',
  'ADDITIONAL_IMAGE_HOSTS',
  'ALLOWED_DEV_ORIGINS',
];

function directive(csp: string, name: string): string {
  return csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';
}

describe('security headers: configuration branches', () => {
  beforeEach(() => {
    for (const k of ENV_KEYS) vi.stubEnv(k, '');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('lists one ws origin when the socket and API share an origin', () => {
    const csp = buildCsp({
      isDev: false,
      apiBaseUrl: 'https://api.example.com/api',
      socketUrl: 'https://api.example.com',
    });
    const connect = directive(csp, 'connect-src');
    expect(connect.match(/wss:\/\/api\.example\.com/g)).toHaveLength(1);
    expect(connect.match(/https:\/\/api\.example\.com/g)).toHaveLength(1);
  });

  it('reads extra image hosts and dev origins from the environment', () => {
    vi.stubEnv('ADDITIONAL_IMAGE_HOSTS', 'https://cdn.example.com/x, img.example.org');
    vi.stubEnv('ALLOWED_DEV_ORIGINS', '192.168.1.5:3000');
    const csp = buildCsp({ isDev: true });
    expect(directive(csp, 'img-src')).toContain('https://cdn.example.com');
    expect(directive(csp, 'img-src')).toContain('https://img.example.org');
    expect(directive(csp, 'connect-src')).toContain('http://192.168.1.5:3000 ws://192.168.1.5:3000');
  });

  it('takes isDev from NODE_ENV when not given: HSTS only in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const prod = getSecurityHeaders();
    expect(prod.find((h) => h.key === 'Strict-Transport-Security')?.value).toContain('max-age=63072000');
    expect(directive(prod.find((h) => h.key === 'Content-Security-Policy')!.value, 'script-src')).not.toContain('unsafe-eval');

    vi.stubEnv('NODE_ENV', 'development');
    const dev = getSecurityHeaders();
    expect(dev.some((h) => h.key === 'Strict-Transport-Security')).toBe(false);
  });

  it('image patterns come from the environment, keeping http for an http storage URL', () => {
    vi.stubEnv('NEXT_PUBLIC_STORAGE_URL', 'http://minio.local:9000/bucket');
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'http://api.local:4000/api');
    vi.stubEnv('ADDITIONAL_IMAGE_HOSTS', 'cdn.example.com');
    expect(getImageRemotePatterns()).toEqual([
      { protocol: 'http', hostname: 'minio.local', pathname: '/**' },
      { protocol: 'http', hostname: 'api.local', pathname: '/**' },
      { protocol: 'https', hostname: 'cdn.example.com', pathname: '/**' },
    ]);
  });

  it('adds no API pattern when the API shares the storage host, and no duplicate extra host', () => {
    const patterns = getImageRemotePatterns({
      storageUrl: 'https://files.example.com/b',
      apiBaseUrl: 'https://files.example.com/api',
      additionalImageHosts: ['files.example.com', 'cdn.example.com'],
    });
    expect(patterns).toEqual([
      { protocol: 'https', hostname: 'files.example.com', pathname: '/**' },
      { protocol: 'https', hostname: 'cdn.example.com', pathname: '/**' },
    ]);
  });

  it('uses https for an https API host that differs from storage', () => {
    const patterns = getImageRemotePatterns({
      storageUrl: 'https://files.example.com',
      apiBaseUrl: 'https://api.example.com/api',
      additionalImageHosts: [],
    });
    expect(patterns[1]).toEqual({ protocol: 'https', hostname: 'api.example.com', pathname: '/**' });
  });

  it('falls back to the default S3 host when no storage URL is configured', () => {
    expect(getImageRemotePatterns()).toEqual([
      { protocol: 'https', hostname: 's3.us-east-1.amazonaws.com', pathname: '/**' },
    ]);
  });
});
