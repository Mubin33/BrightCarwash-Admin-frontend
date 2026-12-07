import { defineConfig } from '@playwright/test';

/**
 * Admin dashboard browser journeys (F-08 / C10). Run with `pnpm test:e2e`.
 *
 * No real network: the backend is tests/e2e/support/mock-api-server.mjs on 127.0.0.1:4010.
 * The app is a production build served by `next start`, built with every backend URL pointing
 * at the mock. That covers both callers:
 *  - the sign-in BFF route handlers (src/app/api/auth/*) call API_BASE_URL server to server;
 *  - the browser calls NEXT_PUBLIC_API_BASE_URL (inlined at build time) for everything else.
 * So the real BFF code runs (cookies, origin checks, token stripping) and only the NestJS
 * backend is replaced. The build writes .next with the mock URLs: run `pnpm build` again before
 * using `next start` for anything else. Set E2E_SKIP_BUILD=1 to reuse an existing E2E build, and
 * E2E_REUSE_SERVERS=1 to attach to a mock and app that are already running.
 */
const APP = 'http://localhost:3100';
const MOCK = 'http://127.0.0.1:4010';

const appEnv = {
  API_BASE_URL: MOCK,
  NEXT_PUBLIC_API_BASE_URL: MOCK,
  NEXT_PUBLIC_AI_BASE_URL: MOCK,
  NEXT_PUBLIC_STORAGE_URL: MOCK,
  // Production refuses to sign in without it (fail closed). Test-only value; the mock ignores it.
  BFF_SHARED_SECRET: 'e2e-only-not-a-secret',
  NEXT_TELEMETRY_DISABLED: '1',
};

const build = process.env.E2E_SKIP_BUILD ? '' : 'node ./node_modules/next/dist/bin/next build && ';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.ts',
  outputDir: './e2e-artifacts/test-results',
  fullyParallel: false,
  workers: 1, // one shared mock backend holds state; every test resets it first
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['json', { outputFile: 'e2e-artifacts/report.json' }]],
  use: {
    baseURL: APP,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    { name: 'large', use: { browserName: 'chromium', viewport: { width: 1440, height: 900 } } },
    {
      name: 'small',
      use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    },
  ],
  webServer: [
    {
      command: 'node tests/e2e/support/mock-api-server.mjs',
      url: `${MOCK}/__test/log`,
      reuseExistingServer: !!process.env.E2E_REUSE_SERVERS,
      timeout: 30_000,
    },
    {
      command: `${build}node ./node_modules/next/dist/bin/next start --port 3100`,
      url: `${APP}/login`,
      reuseExistingServer: !!process.env.E2E_REUSE_SERVERS,
      timeout: 600_000,
      env: appEnv,
    },
  ],
});
