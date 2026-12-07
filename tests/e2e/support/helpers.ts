import { expect, type APIRequestContext, type Locator, type Page, type TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export const MOCK = 'http://127.0.0.1:4010';
export const PASSWORD = 'Passw0rd!Ok1';
export const TOTP = '123456';
export const RESET_OTP = '246810';

export async function resetMock(request: APIRequestContext) {
  await request.post(`${MOCK}/__test/reset`);
}

/** Seeds `count` scheduled campaigns ("Campaign 01" is the oldest, the highest number the newest). */
export async function seedCampaigns(request: APIRequestContext, count: number) {
  const res = await request.post(`${MOCK}/__test/seed-campaigns`, { data: { count } });
  expect(res.ok()).toBe(true);
}

/** Replaces the mock payments. `amount` is in dollars, as the backend sends it. */
export async function seedPayments(request: APIRequestContext, payments: Array<{ transaction_id: string; amount: string; status?: string }>) {
  const res = await request.post(`${MOCK}/__test/seed-payments`, { data: { payments } });
  expect(res.ok()).toBe(true);
}

export async function mockState(request: APIRequestContext): Promise<{
  campaigns: Array<{ id: string; name: string; status: string; scheduledAt: string | null }>;
  mfaResets: string[];
  pwd: Record<string, string>;
}> {
  return (await request.get(`${MOCK}/__test/state`)).json();
}

export async function mockLog(request: APIRequestContext): Promise<Array<{ method: string; path: string; unhandled?: boolean }>> {
  return (await request.get(`${MOCK}/__test/log`)).json();
}

/**
 * axe-core (WCAG 2.0/2.1 A and AA) on the current page. Fails on any serious or critical
 * violation; the full list (with colours for contrast findings) is attached to the report.
 */
export async function expectNoSeriousA11yViolations(page: Page, testInfo: TestInfo, label: string) {
  // A toast is scanned mid fade-in at partial opacity, which axe reads as low contrast. Wait for the
  // entrance animation of each toast (the toast element itself, not its endless progress bar).
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.Toastify__toast')].every((el) => el.getAnimations().every((a) => a.playState !== 'running')),
  );
  // Only the dashboard's own document is scanned, in place (legacy mode: no helper page). The
  // campaign pages embed the third-party Unlayer editor frame, which hangs axe's frame
  // handshake and its helper page; that frame is not our markup to fix.
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .options({ iframes: false })
    .setLegacyMode(true)
    .analyze();
  const summary = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map((n) => {
      const data = n.any[0]?.data as { fgColor?: string; bgColor?: string; contrastRatio?: number } | undefined;
      const colours = data?.fgColor ? ` [${data.fgColor} on ${data.bgColor} = ${data.contrastRatio}]` : '';
      return `${n.target.join(' ')}${colours} ${n.html.slice(0, 120)}`;
    }),
  }));
  await testInfo.attach(`axe-${label}.json`, { body: JSON.stringify(summary, null, 2), contentType: 'application/json' });
  const serious = summary.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious, `axe serious/critical violations on ${label}`).toEqual([]);
}

/** Sign in through the real form (and so through the BFF) and wait for the landing page. */
export async function signIn(page: Page, email: string, landing: RegExp = /\/dashboard/) {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Login' }).click();
  await page.waitForURL(landing);
}

/** Presses Tab until `target` has focus. Fails if it is not reachable within `max` presses. */
export async function tabTo(page: Page, target: Locator, max = 25) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target, 'not reachable with the Tab key').toBeFocused();
}


/** Opens the row actions menu (ActionsDropdown) inside `scope` by its "Actions" button. */
export async function openRowMenu(scope: Locator) {
  await scope.getByRole('button', { name: 'Actions', exact: true }).first().click();
}

/** The innermost element that holds `text` and a row actions menu: a table row or a card. */
export function rowWith(page: Page, text: string): Locator {
  return page
    .locator('tr, [class*="rounded"]')
    .filter({ hasText: text })
    .filter({ has: page.getByRole('button', { name: 'Actions', exact: true }) })
    .last();
}
