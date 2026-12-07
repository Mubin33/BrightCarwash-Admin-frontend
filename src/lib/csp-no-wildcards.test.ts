import { describe, it, expect } from 'vitest';
import { buildCsp } from './security-headers';

const PRODUCTION = {
    isDev: false,
    apiBaseUrl: 'https://api.brightsidecarwash.com/api',
    aiBaseUrl: 'https://ai.brightsidecarwash.com/api/v1',
    storageUrl: 'https://brightside-media.s3.us-east-1.amazonaws.com',
    socketUrl: 'https://api.brightsidecarwash.com',
    additionalImageHosts: [],
    devOrigins: [],
};

function directives(csp: string): Map<string, string[]> {
    return new Map(
        csp
            .split(';')
            .map((d) => d.trim().split(/\s+/))
            .filter((parts) => parts[0])
            .map(([name, ...sources]) => [name, sources]),
    );
}

describe('AU6 / A-1: the production policy lists exact hosts only', () => {
    it('has no wildcard host in any directive', () => {
        for (const [name, sources] of directives(buildCsp(PRODUCTION))) {
            const wildcards = sources.filter((s) => s.includes('*'));
            expect({ directive: name, wildcards }).toEqual({ directive: name, wildcards: [] });
        }
    });

    it('does not allow Google-hosted images by wildcard', () => {
        const imgSrc = directives(buildCsp(PRODUCTION)).get('img-src') ?? [];
        expect(imgSrc.some((s) => s.includes('googleusercontent'))).toBe(false);
        expect(imgSrc).toContain('https://brightside-media.s3.us-east-1.amazonaws.com');
    });

    it('still allows an exact extra image host from configuration', () => {
        const imgSrc = directives(buildCsp({ ...PRODUCTION, additionalImageHosts: ['lh3.googleusercontent.com'] })).get('img-src') ?? [];
        expect(imgSrc).toContain('https://lh3.googleusercontent.com');
    });

    it('keeps unsafe-inline out of production script-src', () => {
        const scriptSrc = directives(buildCsp(PRODUCTION)).get('script-src') ?? [];
        expect(scriptSrc).not.toContain("'unsafe-inline'");
        expect(scriptSrc).not.toContain("'unsafe-eval'");
    });
});
