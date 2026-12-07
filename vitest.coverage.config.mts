import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.mts';

// Unit-coverage gate over ALL first-party source (Grand Global standard C3/C4/C6, F-03).
// Run: pnpm test:coverage
//
// Vitest 4+ removed `coverage.all`: every file matched by `include` is reported whether a test
// loads it or not, which is what `all: true` used to do. Only tests, mock data, type
// declarations and Next config are left out; there is no allow-list of "tested" folders.
const FULL = { lines: 100, statements: 100, functions: 100, branches: 100, perFile: true } as const;

export default mergeConfig(
  base,
  defineConfig({
    test: {
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        exclude: [
          '**/*.test.{ts,tsx}',
          '**/*.spec.{ts,tsx}',
          '**/__tests__/**',
          '**/__mocks__/**',
          'src/mocks/**',
          '**/*.d.ts',
          'next.config.*',
        ],
        reporter: ['text-summary', 'json-summary', 'json', 'html'],
        reportsDirectory: 'coverage/unit-all',
        thresholds: {
          // The aggregate must meet these, and so must every single file (perFile).
          lines: 98,
          statements: 98,
          functions: 98,
          branches: 95,
          perFile: { lines: 98, statements: 98, functions: 98, branches: 95 },
          // Critical modules (AGENTS.md section 2): 100% on every measure, for each file.
          'src/lib/auth-client.ts': FULL,
          'src/lib/bff/**': FULL,
          'src/app/api/auth/**': FULL,
          'src/proxy.ts': FULL,
          'src/lib/login-redirect.ts': FULL,
          'src/lib/security-headers.ts': FULL,
          'src/lib/token-refresh.ts': FULL,
          'src/lib/permissions.ts': FULL,
          'src/components/shared/PermissionGuard.tsx': FULL,
          'src/lib/payment-utils.ts': FULL,
          'src/hooks/useCampaignActions.ts': FULL,
          'src/services/campaign.api.ts': FULL,
        },
      },
    },
  }),
);
