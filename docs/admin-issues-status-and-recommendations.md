# BrightSide Carwash Admin Dashboard: Issue Status Report and Recommendations

| | |
|---|---|
| Date | 2026-11-17 |
| Repository | BetopiaLtd/BrightSideCarwash-AdminDashboard-frontend |
| Branch reviewed | `fix/git-issue16oct26` (8 commits ahead of `main`; `main` is at PR #239 on top of PR #238 "Merge issues") |
| Method | Every open issue was compared against the current code, the commit history and the merged pull requests (PRs). Spot checks were repeated for this report (branch protection, which commits are on `main`, the CI workflow on `main`, the permission code, console call counts, capped lists). |
| Issue state | GitHub state at review time: 190 issues in total, 156 closed, 34 open. |

> **At a glance** (full detail in section 4, Executive Summary)
> - Open admin dashboard issues reviewed: **34** (190 in total, 156 already closed).
> - Fixed in code but still open on GitHub, waiting for QA to close: **11** (3 of them depend on work that exists only on the branch).
> - Not yet resolved: **23**, of which **11 partially fixed** and **12 need external input**.
> - Overall status: **AMBER** (most code is in place; the branch is not merged, browser tests have never run on GitHub, `main` has no branch protection and several fixes wait on configuration or decisions).
> - Biggest gaps: 8 unmerged commits, no branch protection on `main`, staging image settings not applied, no implementation of veteran verification (#97).
> - Top actions are listed in section 3 and section 4.

## How to read this report

Each open issue is given exactly one status. **Fixed - Pending QA / Closure** means the fix was verified in code but the issue is still open on GitHub; closing it is a QA task, not an engineering task. For every such issue the report says whether the fix is on `main` (merged, mostly through PR #238) or whether part of it exists only on the branch `fix/git-issue16oct26` and still needs merging. **Partially fixed** means some of the required work is done and a named part is missing. **Needs external input** means the remaining work depends on something code cannot supply: a business decision, credentials, hosting settings, a deployment, or a sign-off. Short explanations of jargon: a "branch" is a separate line of code changes; "merge" means adding it to `main`; "CI" is the automatic test pipeline; "branch protection" is a GitHub setting that forces review and passing checks before code reaches `main`; "CSP" (Content Security Policy) is a browser rule listing which sites a page may load scripts and images from; "e2e" (end-to-end) tests drive a real browser through whole user journeys; "axe" is an automatic accessibility checker; "BFF" is a small server layer inside the dashboard that keeps sign-in tokens out of reach of page scripts; "epic" is a parent issue that groups smaller issues. Nothing in this report was changed in the code or on GitHub; it is documentation only.

---

## 1. Fixed Issues (Not Yet Closed)

11 issues have a verified fix but remain open. **QA owns closure**: QA should run the checks listed per issue, attach evidence (for example a green CI run link or a staging screenshot) as a comment and then close the issue. Engineers should not close them without that evidence.

"On main" means merged. "Branch part" means a further piece exists only on `fix/git-issue16oct26` and needs merging. Important: the browser-test (e2e) job in CI exists only on the branch, so every issue whose proof is an e2e test cannot show a green GitHub run until the branch is merged.

### 1.1 Summary table

| Issue | Title | Where the fix lives | Status |
|---|---|---|---|
| #121 | Payments screen shows every amount 100x too small | On main (PR #165); CI proof needs branch e2e job afff9e3 | **Fixed - Pending QA / Closure** |
| #123 | A-3 Scheduled campaign cannot be suspended | On main (PR #167, #238); branch part 0dc210b (needs merge) | **Fixed - Pending QA / Closure** |
| #124 | A-4 Campaign list shows only 10 newest | On main (PR #166) | **Fixed - Pending QA / Closure** |
| #205 | UAT 6 Nov Bug 6: Edit greyed out for SCHEDULED campaigns | On main (757a4fb) | **Fixed - Pending QA / Closure** |
| #214 | A-23 Edit-mode Save sends empty schedule for scheduled campaign | On main (2497d4f); branch part 0dc210b and backend 1ef7c88 (need merge) | **Fixed - Pending QA / Closure** |
| #217 | A-26 Edit-lead form sends all fields; no version check | On main (5427de0); branch part 1470740 and backend 52ecaba (need merge) | **Fixed - Pending QA / Closure** |
| #221 | A-29 Report ranges compute start at noon UTC | On main (504da79) | **Fixed - Pending QA / Closure** |
| #225 | A-33 Reset 2FA dialog covers its buttons at 390 px | On main (4931935); CI proof needs branch e2e job | **Fixed - Pending QA / Closure** |
| #233 | TD-A4 campaigns-team spec accepts native confirm but Suspend uses in-app dialog | On main (d50a0db); CI proof needs branch e2e job | **Fixed - Pending QA / Closure** |
| #235 | TD-A6 Sign-in e2e lacks expiry, reuse, other-account, logout-reuse cases | On main (ba8e729); CI proof needs branch e2e job | **Fixed - Pending QA / Closure** |
| #237 | TD-A8 Browser journeys not run by CI | Branch only (afff9e3, a72f045, cd6fa4b); not on main | **Fixed - Pending QA / Closure** |

Totals: 3 fixed entirely on `main` (#124, #205, #221); 4 fixed on `main` but only provable in CI once the branch e2e job is merged (#121, #225, #233, #235); 3 with a branch-only part that must be merged (#123, #214, #217); 1 that exists only on the branch (#237). In plain terms: until the branch is merged, 8 of these 11 issues cannot be fully closed (#121, #123, #214, #217, #225, #233, #235, #237).

### 1.2 Detail per issue

**#121 Payments screen shows every amount 100x too small.** **Fixed - Pending QA / Closure.** Description: the payment screen divided dollar amounts by 100, and Pending/Failed payments showed 0 with a green arrow. Fixed: dollars are shown correctly and untracked payments get a "not tracked" marker (PR #165, on `main`); `src/lib/payment-utils.ts` is in the 100% critical coverage list; an e2e journey `tests/e2e/bookings-payments.spec.ts` exists on `main`. Not yet proven: the e2e job that runs it in CI is branch only (afff9e3); the Pending/Failed figures need the Square webhook work in the backend (issue N-12, tracked in the backend repo). QA should verify: payments seeded at 45.00 and 120.50 display exactly that, and Pending/Failed read "not tracked", not zero.

**#123 A-3 Scheduled campaign cannot be suspended.** **Fixed - Pending QA / Closure.** Description: the Suspend button only appeared for an ACTIVE status that the backend never uses. Fixed: Suspend and Restart now follow the real statuses; deleted and delete-blocked campaigns are handled (PR #167, #238 on `main`). Branch part: 0dc210b uses the RESTART action to reschedule (branch only). QA should verify: create, schedule, suspend and restart a campaign on staging after the branch is merged; the e2e case for "11 campaigns present" was not found in the spec and should be added.

**#124 A-4 Campaign list shows only 10 newest.** **Fixed - Pending QA / Closure.** Description: the list requested no paging, so older campaigns were unreachable. Fixed: server-side paging, search and status filter (PR #166, on `main`). QA should verify: with 11 or more campaigns, the eleventh is reachable. The matching e2e case was not found and should be added.

**#205 UAT 6 Nov Bug 6: Edit greyed out for SCHEDULED campaigns.** **Fixed - Pending QA / Closure.** Description: Edit appeared disabled for scheduled campaigns. Fixed: commit 757a4fb on `main`, covered by `CampaignColumns.test.tsx`; the issue notes the staging build was stale. QA should verify: redeploy the staging admin site and confirm Edit opens the form.

**#214 A-23 Edit-mode Save sends empty schedule for scheduled campaign.** **Fixed - Pending QA / Closure.** Description: saving a scheduled campaign in the wizard cleared the schedule locally while the email provider (Brevo) kept the old time. Fixed on `main`: 2497d4f stops sending an empty schedule, disables "Send now" and offers Suspend. Branch only: 0dc210b makes a reschedule use the RESTART action (the old update-then-launch path returned a conflict error). Backend branch only: 1ef7c88 refuses an empty schedule on a scheduled campaign. QA should verify: merge both branches together, then reschedule on staging against Brevo. Until then, a direct API call can still clear a schedule.

**#217 A-26 Edit-lead form sends all fields; no version check.** **Fixed - Pending QA / Closure.** Description: a stale edit form could silently revert a lead's stage or deposit set elsewhere, and attachments were written non-atomically. Fixed on `main`: the form sends only changed fields (5427de0). Branch only: 1470740 sends `expectedUpdatedAt` and shows a "Reload" prompt when the server answers 409 `LEAD_STALE`. Backend branch only: 52ecaba performs the stale check and appends attachments atomically. QA should verify: two browser tabs editing one lead, and parallel uploads. The backend must be deployed first (see section 3.4).

**#221 A-29 Report ranges compute start at noon UTC.** **Fixed - Pending QA / Closure.** Description: on daylight-saving days report ranges started an hour off and the end dropped the last second. Fixed: `getBusinessReportDateRange` in `src/lib/date-utils.ts` returns Central-time dates, tested for 1 Nov 2026 and 8 Mar 2026 (504da79, on `main`). QA should verify: on staging, a report across the 1 Nov boundary includes payments between 00:00 and 00:59.

**#225 A-33 Reset 2FA dialog covers its buttons at 390 px.** **Fixed - Pending QA / Closure.** Description: on a phone-width screen the dialog buttons were pushed off screen. Fixed: the header wraps, the dialog scrolls, and the e2e spec taps Cancel and Reset at 390x844 (4931935, on `main`). QA should verify: confirm on a real phone, and confirm the e2e run in CI once the branch is merged.

**#233 TD-A4 campaigns-team spec accepts native confirm but Suspend uses in-app dialog.** **Fixed - Pending QA / Closure.** Description: the browser journey would time out because the in-app Suspend dialog was never confirmed. Fixed: the spec now cancels once, confirms in the in-app dialog, restarts, and fails on any native dialog (d50a0db, on `main`). QA should verify: green run on GitHub after the branch is merged.

**#235 TD-A6 Sign-in e2e lacks expiry, reuse, other-account, logout-reuse cases.** **Fixed - Pending QA / Closure.** Description: the four refused sign-in cases were untested. Fixed: four journeys added against the mock server (ba8e729, on `main`). Caveat: they run against a mock, so backend enforcement is not proven by these tests. QA should verify: green run on GitHub after the branch merge; backend tests live in the backend repo.

**#237 TD-A8 Browser journeys not run by CI.** **Fixed - Pending QA / Closure.** Description: the browser journeys were not in CI because accessibility checks failed on most pages. Fixed on the branch only: an `e2e` job in `.github/workflows/ci.yml` (afff9e3), accessibility fixes across the dashboard (a72f045) and axe made blocking (cd6fa4b). Locally reported as 26 of 26 passing on both screen sizes three times in a row. Not on `main`, and the job has never run on GitHub (runner differences and timing are untested; this was confirmed: `main` CI has no e2e job). QA should verify: open a PR, watch the first GitHub run, then make the job a required check.

---

## 2. Unresolved Issues

23 issues are not resolved: **11 partially fixed** and **12 need external input**. Epics are listed last (section 2.5). The status label in each table row is the single official status for that issue.

### 2.1 Security, sessions and access

| Issue | Title | Status |
|---|---|---|
| #122 | A-1 Admin login tokens script-readable, CSP exfiltration | Partially fixed |
| #129 | A-6 AI chat pages shown to roles the chatbot service refuses | Needs external input |
| #223 | A-31 Chatbot page access depends on role names | Partially fixed |
| #228 | A-36 Production CSP allows Unlayer script on dashboard origin | Needs external input |

**#122 A-1 Admin login tokens script-readable.** Description: sign-in tokens were stored where page scripts could read them, and the CSP allowed unsafe inline scripts and wildcard hosts. Current status: on `main` the production script policy uses a per-request nonce with no unsafe-inline and no wildcard hosts, tokens are held by the BFF layer in HttpOnly cookies, and the BFF checks the request origin (PRs #170, #171, #179, #180, #183). Branch only: eba29a7 keeps the device proof in an HttpOnly cookie and forwards it on login (backend issue N-43). Still missing: the release must be paired with the matching backend release and `BFF_SHARED_SECRET` set on both sides (a server setting, not verifiable from code); the style policy still allows `'unsafe-inline'` (`src/lib/security-headers.ts:155`); the third-party editor host stays in the script policy (#228). The issue comment that origin checking is open is stale: the code now checks it. Impact: until deployed with the shared secret, login may fail; the risk of script-based token theft is already reduced. Risk: High if the rollout is mis-ordered.

**#129 A-6 AI chat pages shown to roles the chatbot service refuses.** Description: the navigation showed chatbot pages by one permission while the chatbot service admitted only the role named Admin. Current status: each chatbot page is gated on its own permission (`chatbot_session.read`, `chatbot_campaign.read`) on `main` (PR #160 and #159). Still missing: the client has not recorded which roles may use AI chat, backend issue #53 is still open, and the permissions e2e journey is missing. Impact: roles may see pages the server refuses, or lose pages they should have.

**#223 A-31 Chatbot page access depends on role names.** Description: chatbot pages passed for roles by name. Current status: the chatbot-specific role-name rule is removed and pages use permissions (99fe237, on `main`). Still missing: the general bypass remains at `src/lib/permissions.ts:188-189` (verified on `main`): any role whose name normalises to "superadmin" or "superuser" passes every check. The author left it on purpose because it affects display only and the server enforces permissions. Impact: display-only over-exposure for a role named like a superadmin; no data exposure.

**#228 A-36 Production CSP allows Unlayer script on dashboard origin.** Description: the third-party email editor script host (`editor.unlayer.com`) is allowed in the script policy on every page while the CSRF cookie is readable by scripts. Current status: not fixed, no code change on `main` or the branch. Still missing: an architecture decision between (a) making the two editor navigations full page loads and allowing the editor host only on the editor route (cheaper, but the campaign wizard loses its in-memory state), or (b) running the editor in a sandboxed frame on a separate origin (new infrastructure). Integrity checking of the editor script is not possible because the editor library injects it. Impact: a compromised editor script could mint tokens during a session; exploitation needs a compromise of the editor vendor's content network.

### 2.2 UAT image, storage, cache and onboarding bugs

These issues came from user acceptance testing on staging. Most share one root cause: a setting and a redeploy, not code.

| Issue | Title | Status |
|---|---|---|
| #191 | UAT 1 Profile photo not persisting / broken avatar | Needs external input |
| #192 | UAT 2 Campaign cover images not rendering | Needs external input |
| #193 | UAT 3 Testimonial photos broken | Needs external input |
| #194 | UAT 4 Hero status toast before Update; change not reaching website | Needs external input |
| #195 | UAT 5 Testimonials lag behind Published/Draft | Needs external input |
| #196 | UAT 6 News and Blog cover images broken | Needs external input |
| #197 | UAT 7 Gallery images broken in admin table, grid and Edit modal | Needs external input |
| #198 | UAT 8 Published gallery items do not appear on website | Needs external input |
| #200 | UAT 6 Nov Bug 1: Invitation activation link opens 502 | Needs external input |

**#191, #192, #193, #196, #197 (broken images).** Description: uploaded photos, campaign covers, testimonial photos, news covers and gallery images show as broken on staging. Current status: code is done on `main` (PR #199): a placeholder or initials avatar replaces a failed image, and the image allow-list in the CSP is built from `NEXT_PUBLIC_STORAGE_URL`. Still missing: the Vercel admin project needs `NEXT_PUBLIC_STORAGE_URL` set to the storage bucket address and the site redeployed, because the value is read at build time. No staging evidence exists for any of the five. Impact: images are invisible in the admin on staging; no data loss.

**#194, #195, #198 (website cache).** Description: status changes and newly published items took about five minutes to reach the public website. Current status: the admin side removed the hero status auto-save (cd3505b, on `main`); the website cache fix (60 seconds) is website repo PR #78. Still missing: deploy the website to staging and time one change; there is no automated test that selecting a hero status does not save. Impact: editors may think publishing failed.

**#200 Invitation activation link opens 502.** Description: invitation emails link to the server proxy instead of the admin site. Current status: no code change needed; the admin `/set-password` page exists. Still missing: on the staging server, set `CLIENT_APP_URL` to the admin site address, restart the backend service and re-send invitations. Impact: invited team members cannot activate accounts on staging.

### 2.3 Lists, data integrity and campaigns

| Issue | Title | Status |
|---|---|---|
| #226 | A-34 Pickers and saves work on capped lists | Partially fixed |

**#226 A-34 Pickers and saves work on capped lists.** Description: lead pickers searched only the first 100 leads, the duplicate check scanned 100, FAQ reorder wrote in parallel and exports were unordered. Current status: on `main`, the group creation picker uses server-side search, the add-lead duplicate check uses an exact email lookup, and FAQ drag is disabled when the list is filtered or paged (1555fc8). Branch only: 72f6c50 reorders FAQs with one server call; backend branch only: 19a7f45 adds that endpoint and a stable group export order. Still missing: merge of both; other 100-row lists remain on `main` (`GroupsContent.tsx:45`, `useGroupsContent.ts:19`, `AssignMemberModal.tsx:34`, and the first page size in `CreateGroupModal.tsx:45`); a 25,000-lead export was not verified. Impact: members beyond the first 100 can be invisible in some pickers and counts; exports could skip or duplicate leads.

### 2.4 Code quality, CI and quality gates

| Issue | Title | Status |
|---|---|---|
| #125 | X-1 Near-100% unit coverage, admin dashboard | Partially fixed |
| #145 | A-22 Docker root, forced install, .env copies, dead code, console calls | Partially fixed |
| #176 | F-08 Playwright journeys and accessibility checks | Partially fixed |
| #213 | X-14 (admin part) CI and release path do not enforce gates | Partially fixed |
| #218 | X-10 (admin part) Tests-with-change check weak | Partially fixed |
| #236 | TD-A7 (admin part) Coverage gates leave out critical modules | Partially fixed |

**#125 X-1 Near-100% unit coverage.** Description: the client's standard is 98% lines, statements and functions, 95% branches, and 100% for critical code, plus mutation testing. Current status: per-file gates are configured and a critical-module gate runs in CI on `main` (PR #184, #239). Still missing: the all-source gate is not in CI and cannot pass (about 65.8% of lines, 160 files below target); no mutation testing tool is configured (verified: no Stryker in the repository); test mock code is still bundled as lazily loaded chunks. Impact: the client's near-100% requirement cannot be demonstrated.

**#145 A-22 Docker root, forced install, .env copies, dead code, console calls.** Description: image hardening and code hygiene. Current status: the Docker image is multi-stage, pinned, non-root, installs from the lockfile and excludes `.env` files (PR #164). Still missing: 60 non-test `console.*` calls remain in `src` on `main` (the audit counted 59; the issue cited 61); about 184 commented-out code lines remain; mock code is excluded only by a runtime guard. Impact: low, hygiene and small information leaks.

**#176 F-08 Playwright journeys and accessibility checks.** Description: browser journeys with keyboard and axe checks on desktop and phone sizes, run in CI. Current status: the journeys exist on `main` (PR #184). Still missing: `main` CI has no e2e job (verified from `ci.yml` on `origin/main`: only the "Lint, Typecheck, Test & Build" job); the job and blocking axe exist only on the branch and have never run on GitHub; no lead export journey; Grand Global has not agreed the list of critical journeys; the test backend is a local mock. Impact: regressions can ship unseen.

**#213 X-14 CI and release path do not enforce gates.** Description: coverage, e2e, skipped tests, review and image provenance gates were absent across three repositories. Current status: on `main` there is a critical-coverage gate, a skipped-or-focused-test check and a PR check mapping source changes to tests (PR #238). Still missing: branch protection, required reviews and required checks are not set (verified: the GitHub protection API returns 404 for the admin repository `main`); full-source coverage; the image build workflow still reports success when it skips because a file holds `CHANGE_ME` values; release scripts live in the backend repository; no mutation reports. Impact: failing or unreviewed changes can reach `main` and the release path.

**#218 X-10 (admin part) Tests-with-change check weak.** Description: the PR check accepted any changed test and allowed easy opt-outs. Current status: a stricter check is on `main` (`.github/scripts/check-pr.mjs`, 45 self-test cases). Still missing: second-person approval of opt-outs (no CODEOWNERS file exists), making the check required (needs branch protection), UI-only changes cannot be mapped. Impact: the check can still be bypassed.

**#236 TD-A7 (admin part) Coverage gates leave out critical modules.** Description: coverage gates did not cover all critical modules or run in CI. Current status: CI runs `test:coverage:critical` (23 files at 100%, five at 98/95) and a test guards against dropping files (eae5849). Still missing: `SocketContext.tsx` (29.6%) and `Sidebar.tsx` (96.34%) are not in the gate; five modules are below 100%; no mutation reports. Impact: unlisted modules can lose tests unnoticed.

### 2.5 Process, decisions and new features

| Issue | Title | Status |
|---|---|---|
| #97 | Integrate VA.gov Veteran Confirmation API | Needs external input |

**#97 Integrate VA.gov Veteran Confirmation API.** Description: verify US veteran status through the VA Lighthouse API and flag the customer profile. Current status: not started; there is no implementation in the admin or backend repositories (the only veteran reference is website hero text). The issue was closed without a PR and reopened by an audit. Still missing: a VA sandbox API key, a decision on how to handle the identifying number (privacy and compliance), a backend endpoint and a profile flag. Impact: veteran claims stay unverified; low if veteran pricing is not live.

### 2.6 Epics (parent issues)

| Issue | Epic | Status | Open children and blockers |
|---|---|---|---|
| #119 | [Epic] Money display and broken admin features | Partially fixed | Admin children #121, #123, #124 await QA; backend children (backend #23, #24) not audited here; CI evidence needed |
| #120 | [Epic] Lead/profile data integrity, access rules, dashboard API calls | Partially fixed | #129 (client decision); backend children (#32-37, 39, 41, 57) not audited here; permissions e2e (AB4) missing |

Epic notes: **#119** closes when #121, #123, #124 are closed, the backend children are closed and the CI run on the fix commits is linked. **#120** has all admin children closed except #129; it closes when that decision is recorded and the backend children are done.

### 2.7 Issues blocked on named external inputs

| Issue(s) | Who must supply | What |
|---|---|---|
| #191, #192, #193, #196, #197 | Whoever holds the Vercel admin project | Set `NEXT_PUBLIC_STORAGE_URL` to the storage bucket address, redeploy, attach a staging screenshot |
| #194, #195, #198 | Website team | Deploy website PR #78 to staging and time a status change |
| #200 | Server operator (Beyond AI or hosting owner) | Set `CLIENT_APP_URL` to the staging admin address, restart the backend, re-send invitations |
| #129, #120 | BrightSide client | Which roles may use the AI chat pages (release decision D-13) |
| #97 | BrightSide client; legal reviewer | Register for a VA sandbox key; decide handling of the identifying number |
| #228 | Product owner and security owner | Choose full page loads with editor-only CSP route, or sandboxed frame on a separate origin |
| #213, #218, #176 | GitHub repository admin; Grand Global | Branch protection and required checks; CODEOWNERS; agreement on critical journeys |
| #122 | Server operator | `BFF_SHARED_SECRET` set on both sides at release |

---

## 3. Recommendations for Unresolved Issues

### 3.1 Prioritized action list (can be pasted to the project manager)

**First (this week, low effort, high protection)**
1. A repository admin applies two settings: `NEXT_PUBLIC_STORAGE_URL` in Vercel (then redeploy) and `CLIENT_APP_URL` on staging (then restart). This clears #191, #192, #193, #196, #197 and #200 with no code.
2. Review and merge the backend branch first, then the admin branch `fix/git-issue16oct26` (see 3.4). This brings in 8 admin commits that `main` lacks and lets QA close #121, #123, #214, #217, #225, #233, #235, #237.
3. A GitHub repository admin turns on branch protection on `main` (one review, required checks, no force pushes). Today the protection API returns 404, so anyone with write access can push to `main`.

**Second (next 2 weeks)**
4. Watch the first GitHub run of the new e2e job and make it a required check (#237, #176).
5. Deploy the website (PR #78) and verify the cache items (#194, #195, #198).
6. Deploy with `BFF_SHARED_SECRET` on both sides and verify staging login (#122).
7. Send the client the role question for AI chat (#129) and record the answer.

**Third (before launch)**
8. Decide the editor security architecture (#228) and the superadmin bypass (#223).
9. Raise unit coverage and extend the critical gate, or sign a written exception (#125, #236, #213).
10. Start #97 only after the API key and privacy decision exist.
11. QA closes the 11 fixed issues in section 1 using the checks listed there.

### 3.2 Recommendation per unresolved issue

Priority scale: Critical (launch gate or money/security exposure), High, Medium, Low.

#### Security, sessions and access

**#122 A-1 Admin login tokens.** Solution: deploy the existing BFF with its shared secret and finish the CSP. Steps: (1) merge eba29a7; (2) set `BFF_SHARED_SECRET` on admin and backend and release together; (3) verify staging login across a page reload; (4) plan removal of `'unsafe-inline'` from the style policy; (5) document the rollout and close. Priority: **Critical**, sign-in security for an admin tool. Dependencies: matching backend release, #228. Risks: login failures if secrets differ. Owner: admin engineer and server operator.

**#129 AI chat roles.** Solution: record the client decision and add the permissions journey. Steps: (1) client lists the roles allowed; (2) record on the issue; (3) add the AB4 permissions e2e (`e2e/permissions.spec.ts`); (4) close together with backend #53. Priority: **Medium**, display consistency. Dependencies: backend #53, client. Owner: project manager, admin engineer.

**#223 Superadmin bypass.** Solution: either remove or formally accept it. Steps: (1) decide; (2) if removing, drop the check at `permissions.ts:188-189` (the seeded Super User role already holds all permissions), update the e2e mock users; (3) otherwise record acceptance and close. Priority: **Low**, display only because the server enforces. Dependencies: none. Risks: hidden pages for a role that relied on the bypass. Owner: admin engineer, tech lead.

**#228 Unlayer CSP.** Solution: option (a), full page loads for the editor with a route-scoped CSP. Steps: (1) owner picks (a) or (b); (2) for (a), persist the campaign wizard state across the page load; (3) scope the editor host to `/campaigns/create/editor` only; (4) add a test that no other route lists the host; (5) manual QA of the wizard. Priority: **Low-Medium**, exploitation needs a vendor compromise. Dependencies: product and security decision. Risks: lost wizard state if persistence is missed. Owner: product owner, admin engineer.

#### UAT image, storage, cache and onboarding bugs

**#191, #192, #193, #196, #197 broken images.** Solution: one configuration change. Steps: (1) set `NEXT_PUBLIC_STORAGE_URL=https://s3.us-east-1.amazonaws.com/bright-side-car-wash` in the Vercel admin project; (2) redeploy (build-time value); (3) check profile photo, business logo and hero, campaign cards, testimonials, news grid, list and modal, gallery table, grid and modal; (4) attach screenshots and close each. Priority: **High** for #191, #192, #193, #196 (cheap and visible), **Medium** for #197. Dependencies: Vercel access. Risks: none beyond a redeploy. Owner: repo admin.

**#194, #195, #198 website cache.** Solution: deploy and verify. Steps: (1) deploy website PR #78 to staging; (2) change a hero status, a testimonial and a gallery item and time the public site (about 60 seconds); (3) add a unit test that picking a hero status does not save; (4) optionally trigger instant refresh on admin save. Priority: **Medium** for #194 and #195, **Low** for #198. Dependencies: website deploy. Owner: website engineer.

**#200 Invitation link 502.** Solution: fix the staging setting. Steps: (1) set `CLIENT_APP_URL=https://brightside-admin-staging.vercel.app` in the staging backend environment file; (2) restart the backend (script `4-set-client-url.sh`); (3) send a fresh invite and open the link; (4) close. Priority: **High**, blocks onboarding on staging, trivial fix. Dependencies: server access. Owner: server operator.

#### Lists, data integrity and campaigns

**#226 Capped lists.** Solution: merge both branches and convert the remaining lists. Steps: (1) merge backend 19a7f45 first, then admin 72f6c50; (2) convert `GroupsContent`, `useGroupsContent` and `AssignMemberModal` to server search or paging; (3) load-test a 25,000-lead export. Priority: **Medium**. Dependencies: backend merge order. Risks: deploying the admin commit alone breaks FAQ reorder. Owner: admin and backend engineers.

#### Code quality, CI and quality gates

**#125 Coverage.** Solution: ratchet coverage and add mutation testing. Steps: (1) publish the full coverage report from CI; (2) add tests per file in priority order; (3) raise global thresholds step by step; (4) add Stryker on critical modules; (5) move mock code out of production bundles. Priority: **High**, client standard, large effort. Dependencies: time. Owner: admin engineers.

**#145 Hygiene.** Solution: enforce with lint rules. Steps: (1) add ESLint `no-console` as an error; (2) remove or route the 60 calls to a logger; (3) delete commented-out code; (4) exclude `src/mocks` from production builds by alias. Priority: **Low**. Dependencies: none. Owner: admin engineer.

**#176 Playwright journeys.** Solution: merge and prove the e2e job. Steps: (1) merge the branch by PR; (2) confirm a green GitHub run; (3) add the lead export journey; (4) ask Grand Global to approve the journey list. Priority: **Medium**. Dependencies: branch merge. Risks: first run may expose timing differences. Owner: QA engineer.

**#213 CI and release gates.** Solution: enforce at repository level. Steps: (1) protect `main` and require "Lint, Typecheck, Test & Build", "Linked issue and tests with behaviour changes", the secret scan and `pnpm audit`; (2) make the image build workflow fail on `CHANGE_ME`; (3) reach the all-source gate or record an exception. Priority: **High**. Dependencies: GitHub admin rights, backend repo. Owner: repo admin, DevOps.

**#218 Tests-with-change.** Solution: CODEOWNERS and a ruleset. Steps: add a CODEOWNERS file, require the PR check, restrict opt-out approval. Priority: **Medium**. Dependencies: branch protection (#213). Owner: repo admin.

**#236 Coverage gate scope.** Solution: extend the gate. Steps: add tests for `SocketContext.tsx` and `Sidebar.tsx`, add them to the critical list, raise the five modules to 100%, trial Stryker. Priority: **Medium**. Dependencies: #125. Owner: admin engineer.

#### Process, decisions and new features

**#97 VA veteran verification.** Solution: backend-led feature, admin shows a badge. Steps: (1) client registers at developer.va.gov for a sandbox key; (2) legal decides on handling the identifying number (never log it; store only confirmed or not confirmed plus a time); (3) backend calls the API server-side; (4) admin shows the badge; (5) move the issue to the backend repository. Priority: **Medium** (Low if veteran pricing is not live). Dependencies: API key, legal decision. Owner: client, backend engineer.

#### Epics

**#119 Money display epic.** Solution: close children, confirm backend children, link CI. Steps: QA closes #121, #123, #124; confirm backend #23 and #24; link the CI run. Priority: **High**. Dependencies: branch merge, backend. Owner: engineering lead.

**#120 Data integrity epic.** Solution: finish #129 and the permissions journey. Steps: record the role decision, add AB4, confirm backend children. Priority: **High**. Dependencies: #129. Owner: engineering lead.

### 3.3 Decisions needed from management

1. **#129 / #120:** Which roles may use the AI chat pages?
2. **#228:** Accept full page loads for the email editor (cheaper, needs wizard state saved) or fund a separate-origin sandbox?
3. **#223:** Remove the superadmin name bypass in the display layer, or accept and document it?
4. **#97:** Is veteran verification needed now; who registers for the VA API key; how may the identifying number be handled?
5. **#213 / #218:** Approve the GitHub plan needed for branch protection, if it costs money, and name who may approve test opt-outs.
6. **#125 / #236:** Accept a written coverage exception with dates, or fund the effort to reach the standard?
7. **#176:** Which browser journeys count as critical (Grand Global sign-off)?

### 3.4 Merge and deployment notes

- **Merge order: backend first, then admin.** The admin branch sends `expectedUpdatedAt` for lead edits (#217) and calls a single FAQ reorder endpoint (#226); both exist only in the backend branch (commits 52ecaba and 19a7f45). Deploying the admin branch alone breaks FAQ reorder and the stale-edit check. The backend branch also holds 1ef7c88 (refuse an empty schedule, #214).
- **The 8 branch-only admin commits:** 0dc210b (restart to reschedule), 1470740 (stale lead edit), 72f6c50 (FAQ reorder), afff9e3 (e2e CI job), a72f045 (accessibility fixes), cd6fa4b (blocking axe), eba29a7 (device cookie on login, #122) and 0e32340 (line ending restore, housekeeping). Nothing on the branch is on `main`.
- **The e2e CI job and blocking axe have never run on GitHub.** Expect possible first-run failures from timing or runner differences; do not make the job required until it is green.
- **No branch protection on `main`** (verified). Switch it on before the large merge so the merge itself is reviewed.
- **Environment settings to confirm per environment:** `NEXT_PUBLIC_STORAGE_URL` (Vercel, build time), `BFF_SHARED_SECRET` (admin and backend), `CLIENT_APP_URL` (staging backend).
- **Website PR #78** (60 second cache) must be deployed for #194, #195 and #198.

---

## 4. Executive Summary

**Scope.** 34 open admin dashboard issues were reviewed (190 in total, 156 already closed). Each is counted once below.

| Status | Count | Issues |
|---|---|---|
| Fixed - Pending QA / Closure | 11 | #121, #123, #124, #205, #214, #217, #221, #225, #233, #235, #237 |
| Partially fixed | 11 | #119, #120, #122, #125, #145, #176, #213, #218, #223, #226, #236 |
| Needs external input | 12 | #97, #129, #191, #192, #193, #194, #195, #196, #197, #198, #200, #228 |
| **Total** | **34** | |

Unresolved in total: 23 (11 partially fixed plus 12 needing external input). Of the 11 fixed issues, 3 have a branch-only part (#123, #214, #217), 1 exists only on the branch (#237) and 4 more (#121, #225, #233, #235) are fixed on `main` but can only be proven in CI once the branch is merged.

**Overall status: AMBER.** Most engineering work is done and verified in code. What holds things back is mostly not code: 8 commits are unmerged, `main` has no branch protection (verified, GitHub returns 404), the browser-test job has never run on GitHub, six staging bugs wait on one Vercel setting and a redeploy, and a few client decisions are open. Nothing is red, but #122 (sign-in security rollout) should not wait long, and #97 has no implementation at all.

**Top recommended actions**
1. Set the Vercel storage setting and `CLIENT_APP_URL`, then redeploy (clears #191 to #193, #196, #197, #200).
2. Merge the backend branch, then the admin branch.
3. Enable branch protection and required checks on `main`.
4. Watch the first GitHub run of the e2e job, then require it.
5. Deploy with `BFF_SHARED_SECRET` on both sides and verify login (#122).
6. Record the client decisions: AI chat roles (#129), editor security approach (#228), veteran verification (#97).
7. QA closes the 11 fixed issues with evidence.

---

## Appendix

### A. Documentation errors to correct in GitHub comments and commit messages

- Backend commit 1ef7c88 (refuse an empty schedule on a scheduled campaign) says "Refs #214". In the backend repository 214 is a pull request, not a backend issue; the issue it relates to is admin issue #214 (A-23).
- Backend commit 19a7f45 (stable lead-group export order and FAQ reorder) says "Refs #226", an admin issue number, not a backend issue. The work belongs to admin issue #226 (A-34), so the reference is correct in meaning but should say "AdminDashboard-frontend #226".
- The comment on #122 says that origin and CSRF checking is still open (31 Oct). The code on `main` now checks the request origin, so the comment is stale.
- The issue text of #145 cites 61 console calls and about 1,500 commented-out lines. Current counts on `main` are 60 non-test console calls and about 184 commented-out lines.
- Several issue comments cite "merge-issues" commits; all of them are now on `main` through PR #238.

### B. Out of scope

Backend and website issues are referenced only where they block an admin issue (backend #23, #24, #53 and others, website PR #78). Their own status is not assessed here; the backend repository has its own report. No source code, GitHub issue or branch was changed to produce this report.
