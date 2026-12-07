<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Grand Global Coding Standard v1.1

All development, code changes, security fixes and pull requests in this repository follow the **Grand Global Coding Standard v1.1** (*BrightSide Source Code Review and Test Plan for Beyond AI*).

---

## 1. Quality and unit test coverage

Coverage targets from the standard:

- **Global and non-critical modules**: at least **98% lines, statements and functions** and **95% branches**, per file.
- **Critical modules (Table 14, below)**: **100% on every measure** (lines, statements, functions and branches).

These thresholds are enforced by `pnpm test:coverage` (`vitest.coverage.config.mts`, provider `@vitest/coverage-v8`). It measures every first-party file under `src/` (only tests, `src/mocks/`, `__mocks__` and `.d.ts` files are left out), checks the aggregate and every single file, and exits non-zero when any threshold is missed. Do not lower a threshold or add a coverage-ignore comment to make it pass; if an ignore is unavoidable, justify it in the PR description.

`test:coverage` holds these files to 100% on every measure:

- `src/lib/auth-client.ts`, `src/lib/bff/**`, `src/app/api/auth/**` (sign-in BFF)
- `src/proxy.ts`, `src/lib/login-redirect.ts`, `src/lib/security-headers.ts` (route guard and CSP)
- `src/lib/token-refresh.ts` (token refresh)
- `src/lib/permissions.ts`, `src/components/shared/PermissionGuard.tsx` (permission checks)
- `src/lib/payment-utils.ts` (payment amounts, in dollars)
- `src/hooks/useCampaignActions.ts`, `src/services/campaign.api.ts` (campaign launch and status actions)

CI runs `pnpm test:coverage:critical` (`vitest.coverage.critical.config.mts`), which holds the Table 14 modules that already meet their target to it, per file: 100% for the modules listed above and a few more, 98/95 for the rest of its list.
CI does not run `pnpm test:coverage` yet, because 160 files are still below the per-file minimum; it is a manual check until they are not.
`src/lib/coverage-gate.test.ts` fails when a module from the list above is dropped from the CI gate, a threshold is lowered, or a listed path no longer matches a file.

The other Table 14 modules below are still 100% targets; the gate holds them to the per-file 98/95 minimum until they reach 100% and are added to the list in `vitest.coverage.config.mts`.

Rules that apply now:

- **Unit isolation**: unit tests must not reach live databases, external networks or third-party services. Mock the HTTP layer (`vi.mock("@/lib/axios-instance")`) or use MSW or local fakes. Do not stub the code under test.
- **Regression proof**: a bug fix includes a regression test that fails on the defect and passes on the fix.

---

## 2. Critical-module list (Table 14, 100% coverage target)

These modules handle authentication, authorization, file parsing and security boundaries. Changes to them need tests for every branch:

| Category | Target module(s) | Primary test file(s) |
|---|---|---|
| **Token refresh and session revocation** | `src/lib/token-refresh.ts`, `src/lib/auth-client.ts`, `src/hooks/useAuth.ts` | `src/lib/token-refresh.test.ts`, `src/lib/two-factor-trust.test.ts`, `src/hooks/useAuth.test.tsx` (AU5) |
| **Multi-factor authentication (TOTP / recovery codes, optional 2FA, remember device)** | `src/components/auth/EnrollAuthenticator.tsx`, `src/components/auth/VerifyAuthenticator.tsx`, `src/components/auth/RecoveryCodesPanel.tsx`, `src/components/pages/settings/TwoFactorSettings.tsx`, `EnableTwoFactorModal.tsx`, `DisableTwoFactorModal.tsx`, `parseMfaError` in `src/services/auth.service.ts` | `EnrollAuthenticator.test.tsx`, `VerifyAuthenticator.test.tsx`, `RecoveryCodesPanel.test.tsx`, `TwoFactorSettings.test.tsx`, `EnableTwoFactorModal.test.tsx`, `DisableTwoFactorModal.test.tsx`, `src/services/auth.service.test.ts` (AU15) |
| **Password reset with authenticator code** | `src/components/pages/auth-pages/verify-otp/VerifyOtpForm.tsx`, `src/components/pages/auth-pages/reset-password/ResetPasswordForm.tsx`, `src/lib/reset-session.ts` | `VerifyOtpForm.test.tsx`, `ResetPasswordForm.test.tsx`, `src/lib/reset-session.test.ts` (AU15) |
| **Role-based access control (RBAC)** | `src/lib/permissions.ts`, `src/hooks/usePermission.ts`, `src/components/shared/Sidebar.tsx` | `src/lib/permissions.test.ts` (AU8) |
| **Security headers and CSP nonce** | `src/lib/security-headers.ts`, `src/proxy.ts`, `next.config.ts` | `src/lib/security-headers.test.ts`, `src/proxy-csp.test.ts` (AU6) |
| **Open redirect and URL sanitization** | `isSafeInternalRedirect` in `src/hooks/useAuth.ts` | `src/hooks/redirect.test.ts` (AU13) |
| **File upload and attachment validation** | `src/lib/file-validation.ts` | `src/lib/file-validation.test.ts` (AU11) |
| **Supply chain and spreadsheet export (CWE-1236)** | `src/lib/excel-export.ts` | `src/lib/excel-export.test.ts` (XU5) |
| **Real-time notification socket gateway** | `src/context/SocketContext.tsx`, `src/services/notification.api.ts` | `src/context/SocketContext.test.tsx` (AU7) |
| **Store and cache invalidation on logout** | `src/lib/store.ts` | `src/lib/store.test.ts`, `src/lib/cache-and-filters.test.ts` (AU9) |

---

## 3. Verification and build commands

Run these before opening a PR:

| Step | Command | Description |
|---|---|---|
| **Install** | `pnpm install --frozen-lockfile` | Deterministic install from `pnpm-lock.yaml` |
| **Unit tests** | `pnpm test` | Runs every Vitest suite (use `pnpm test --maxWorkers=2` on small machines) |
| **One test file** | `pnpm vitest run <path-to-test>` | Runs a single test file |
| **Coverage gate** | `pnpm test:coverage` | All Vitest suites with coverage over all of `src/`; fails below the thresholds in section 1. HTML report in `coverage/unit-all/` |
| **Browser journeys** | `pnpm test:e2e` | Playwright journeys (`tests/e2e/`) at 390x844 and 1440x900, with an axe check on every page visited. Builds the app against the local mock backend `tests/e2e/support/mock-api-server.mjs` (no real network) and serves it on port 3100. Needs Chromium once: `npx playwright install chromium`. Run `pnpm run build` again afterwards before using `next start` for anything else |
| **Typecheck** | `npx tsc --noEmit` | 0 errors allowed |
| **Lint** | `pnpm run lint` | 0 errors; add no new warnings in the files you touch |
| **Production build** | `pnpm run build` | Next.js 16 production build |
| **Dev server** | `pnpm run dev` | Local server on port 3000 |

---

### Run by CI

These commands run on every pull request and push to `main` (`.github/workflows/`). A change that breaks one of them cannot merge once the checks are required in the GitHub branch settings.

- `pnpm install --frozen-lockfile`
- `pnpm run lint`
- `npx tsc --noEmit --skipLibCheck`
- `node .github/scripts/check-skipped-tests.mjs`: fails on a skipped, todo or focused test that is not approved with a reason and an issue in `.github/approved-skips.json` (empty today)
- `pnpm test`
- `pnpm run test:coverage:critical`
- `pnpm run build`
- `node .github/scripts/check-pr.mjs --self-test`
- `node .github/scripts/check-pr.mjs`
- `node .github/scripts/audit-gate.mjs`

`.github/workflows/security.yml` also runs a gitleaks secret scan, and `build-and-push.yml` builds the image on `main`.

### Manual checks only

CI does not run these. Run them yourself when the change touches what they cover, and say so in the pull request.

- `pnpm test:coverage`: the full-source per-file gate. It fails today (160 files are below the minimum), so it is not in CI yet.
- `pnpm test:e2e`: the Playwright journeys. The axe checks in them fail on most pages today, so they are not in CI yet.
- `pnpm run dev`
- Running `npx tsc --noEmit` without `--skipLibCheck` is stricter than the CI typecheck.

## 4. Architecture and security directives

- **Package manager (F-14 / C12)**: use `pnpm` only (`"packageManager": "pnpm@11.28.8"` in `package.json`). Never commit `package-lock.json` (it is in `.gitignore`). Record non-registry dependencies, such as `xlsx` from `cdn.sheetjs.com` (Apache-2.0), in `DEPENDENCIES.md` (E8).
- **Session and storage hygiene**: never keep long-lived tokens or MFA secrets in localStorage, the URL or logs. The TOTP `secret`, `otpauth_uri` and challenge tokens live in component state only.
- **Remembered device**: the backend `trusted_device_token` never reaches page scripts. The auth BFF (`src/lib/bff/auth-bff.ts`) keeps it in the HttpOnly `bs_admin_td` cookie, adds it to the sign-in body, and clears it when 2FA is turned off or remembered devices are forgotten.
- **Fail closed**: when authentication or the network is ambiguous, fall back to a signed-out state.
- **Rendered HTML**: sanitize with DOMPurify before rendering.

---

## 5. Commits and review

- **Conventional Commits**: `type(scope): summary`, for example `fix(auth): handle MFA lockout`.
- **No AI attribution**: no `Co-Authored-By` lines for AI tools, no "Generated with ..." footers, and no AI tool as commit author, in commits, PR descriptions or review comments. Commits are authored by the human developer.
- **Tool assistance is still disclosed**: the no-attribution rule does not prevent disclosure, and it does not remove the duty to be open about how a change was made. Every PR records substantial AI or code-generation tool assistance in the "Tool assistance" section of the PR template (the tool and what it did), or ticks that none was used. `.github/scripts/check-pr.mjs` fails a PR whose description leaves that section unticked.
- **Independent review**: every PR is reviewed by someone other than its author (a person, or a reviewer that did not write the change) before it is merged. Authors do not merge their own PRs.

---

## 6. Keeping this file current

When a PR adds a security-critical module or a new architecture boundary, update this file in the same PR, and make sure new code has tests that meet the targets in section 1.
