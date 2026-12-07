import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import config from '../../vitest.coverage.critical.config.mts';

// node:fs.globSync exists at runtime (Node 22+) but not in the installed type definitions.
const globSync = (fs as unknown as { globSync(pattern: string): string[] }).globSync;

// X-14 / TD-A7: the critical-module coverage gate must not silently lose a module. A renamed or deleted
// file would leave a glob that matches nothing (and so checks nothing), and a lowered threshold would let
// a critical module slip. These checks fail in both cases.
const coverage = (config as { test: { coverage: { include: string[]; thresholds: Record<string, Record<string, number | boolean>> } } }).test.coverage;

// AGENTS.md section 1: the files held to 100% on every measure.
const MUST_BE_FULL = [
  'src/lib/auth-client.ts',
  'src/lib/bff/**/*.ts',
  'src/app/api/auth/**/*.ts',
  'src/proxy.ts',
  'src/lib/login-redirect.ts',
  'src/lib/security-headers.ts',
  'src/lib/token-refresh.ts',
  'src/lib/permissions.ts',
  'src/components/shared/PermissionGuard.tsx',
  'src/lib/payment-utils.ts',
  'src/hooks/useCampaignActions.ts',
  'src/services/campaign.api.ts',
];

describe('critical-module coverage gate configuration', () => {
  it('lists every module that AGENTS.md holds to 100%, each with a 100% per-file threshold', () => {
    for (const glob of MUST_BE_FULL) {
      expect(coverage.include, glob).toContain(glob);
      expect(coverage.thresholds[glob], glob).toEqual({ lines: 100, statements: 100, functions: 100, branches: 100, perFile: true });
    }
  });

  it('holds the notification socket to 100% and the sidebar (RBAC menu) to the 98/95 minimum (#236)', () => {
    expect(coverage.include).toContain('src/context/SocketContext.tsx');
    expect(coverage.thresholds['src/context/SocketContext.tsx']).toEqual({ lines: 100, statements: 100, functions: 100, branches: 100, perFile: true });
    expect(coverage.include).toContain('src/components/shared/Sidebar.tsx');
    expect(coverage.thresholds['src/components/shared/Sidebar.tsx']).toMatchObject({ lines: 98, statements: 98, functions: 98, branches: 95, perFile: true });
  });

  it('never goes below the 98/98/98/95 per-file minimum for any listed module', () => {
    for (const glob of coverage.include) {
      const t = coverage.thresholds[glob];
      expect(t, `${glob} has no threshold`).toBeDefined();
      expect(t.perFile, glob).toBe(true);
      expect(t.lines as number, glob).toBeGreaterThanOrEqual(98);
      expect(t.statements as number, glob).toBeGreaterThanOrEqual(98);
      expect(t.functions as number, glob).toBeGreaterThanOrEqual(98);
      expect(t.branches as number, glob).toBeGreaterThanOrEqual(95);
    }
  });

  it('every listed path still matches at least one source file', () => {
    for (const glob of coverage.include) {
      expect(globSync(glob).length, `${glob} matches no file`).toBeGreaterThan(0);
    }
  });
});
