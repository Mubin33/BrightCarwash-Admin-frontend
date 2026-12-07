import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.mts';

// Critical-module coverage gate that CI runs today (AGENTS.md sections 1 and 2). Run: pnpm test:coverage:critical
//
// vitest.coverage.config.mts measures all of src/ and still fails (160 files are below the per-file
// minimum), so CI cannot run it yet. This gate measures only the modules of Table 14 that already
// meet their target, so that losing a test for one of them fails CI. As more reach their target,
// move them into CRITICAL_FULL / CRITICAL_MIN below. Never lower a threshold or add an ignore comment.
const CRITICAL_FULL = [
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
  'src/hooks/usePermission.ts',
  'src/lib/file-validation.ts',
  'src/lib/excel-export.ts',
  'src/lib/reset-session.ts',
  'src/services/auth.service.ts',
  'src/services/notification.api.ts',
  'src/components/auth/RecoveryCodesPanel.tsx',
  'src/components/pages/settings/TwoFactorSettings.tsx',
  'src/components/pages/auth-pages/verify-otp/VerifyOtpForm.tsx',
  'src/components/pages/auth-pages/reset-password/ResetPasswordForm.tsx',
  'src/lib/store.ts',
  'src/context/SocketContext.tsx',
];
// Table 14 modules that meet the general 98/95 minimum but not yet 100%.
const CRITICAL_MIN = [
  'src/hooks/useAuth.ts',
  'src/components/auth/EnrollAuthenticator.tsx',
  'src/components/auth/VerifyAuthenticator.tsx',
  'src/components/pages/settings/EnableTwoFactorModal.tsx',
  'src/components/pages/settings/DisableTwoFactorModal.tsx',
  'src/components/shared/Sidebar.tsx',
];

const FULL = { lines: 100, statements: 100, functions: 100, branches: 100 } as const;
const MIN = { lines: 98, statements: 98, functions: 98, branches: 95 } as const;

export default mergeConfig(
  base,
  defineConfig({
    test: {
      coverage: {
        provider: 'v8',
        include: [...CRITICAL_FULL, ...CRITICAL_MIN],
        exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts'],
        reporter: ['text-summary', 'json-summary'],
        reportsDirectory: 'coverage/unit-critical',
        thresholds: {
          ...Object.fromEntries(CRITICAL_FULL.map((glob) => [glob, { ...FULL, perFile: true }])),
          ...Object.fromEntries(CRITICAL_MIN.map((glob) => [glob, { ...MIN, perFile: true }])),
        },
      },
    },
  }),
);
