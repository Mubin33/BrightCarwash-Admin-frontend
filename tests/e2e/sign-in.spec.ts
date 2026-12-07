import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import { MOCK, PASSWORD, TOTP, expectNoSeriousA11yViolations, resetMock, tabTo } from './support/helpers';

test.beforeEach(async ({ request }) => resetMock(request));

test.describe('sign-in with password and authenticator (keyboard only)', () => {
  test('first sign-in: enroll an authenticator (QR, key, recovery codes), then land on the dashboard', async ({ page }, testInfo) => {
    await page.goto('/login');
    await expectNoSeriousA11yViolations(page, testInfo, 'login');

    const email = page.getByLabel('Email Address');
    await tabTo(page, email);
    await page.keyboard.type('enroll@example.com');
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
    await page.keyboard.type(PASSWORD);
    await tabTo(page, page.getByRole('button', { name: 'Login' }));
    await page.keyboard.press('Enter');

    // Step 1: QR code and manual key from enroll/start
    await expect(page.getByRole('heading', { name: 'Set Up Authenticator App' })).toBeVisible();
    await expect(page.getByAltText('Scan this QR code in your authenticator app')).toBeVisible();
    await expect(page.getByText('JBSW Y3DP EHPK 3PXP JBSW Y3DP')).toBeVisible();
    await expectNoSeriousA11yViolations(page, testInfo, 'enroll-qr');

    const code = page.getByLabel('Enter the 6-digit code shown in your app');
    await tabTo(page, code);
    await page.keyboard.type('000000');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert').filter({ hasText: 'tries left' })).toHaveText('Invalid code, 4 tries left.');
    await expect(code).toHaveValue('');
    // The form tries to refocus the field after an error, but the field is still disabled at
    // that moment, so focus is lost (see PR notes). The keyboard user tabs back to it.
    await tabTo(page, code);
    await page.keyboard.type(TOTP);
    await page.keyboard.press('Enter');

    // Step 2: ten single-use recovery codes, shown once; focus moves to the heading
    const heading = page.getByRole('heading', { name: 'Save Your Recovery Codes' });
    await expect(heading).toBeFocused();
    await expect(page.getByText(/^3f9a\d-0c2b7-9d4e5-a1b2c$/)).toHaveCount(10);
    await expectNoSeriousA11yViolations(page, testInfo, 'enroll-recovery-codes');

    const proceed = page.getByRole('button', { name: 'Continue to Dashboard' });
    await expect(proceed).toBeDisabled();
    await tabTo(page, page.getByRole('checkbox', { name: /saved these recovery codes/ }));
    await page.keyboard.press('Space');
    await tabTo(page, proceed);
    await page.keyboard.press('Enter');

    await page.waitForURL(/\/dashboard/);
    await expectNoSeriousA11yViolations(page, testInfo, 'dashboard');

    // F-07: the session lives in HttpOnly cookies only; nothing readable by scripts.
    const cookies = await page.context().cookies();
    expect(cookies.find((c) => c.name === 'bs_admin_rt')).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/api/auth/refresh' });
    expect(await page.evaluate(() => document.cookie)).not.toMatch(/bs_admin_rt|access/i);
  });

  test('enrolled user: wrong code reports tries left, the right code signs in', async ({ page }, testInfo) => {
    await page.goto('/login');
    await tabTo(page, page.getByLabel('Email Address'));
    await page.keyboard.type('mfa@example.com');
    await page.keyboard.press('Tab');
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { name: 'Two-Factor Authentication' })).toBeVisible();
    await expectNoSeriousA11yViolations(page, testInfo, 'verify-totp');
    const code = page.getByLabel('Authentication Code');
    await tabTo(page, code);
    await page.keyboard.type('111111');
    await page.keyboard.press('Enter');
    await expect(page.getByText('Invalid code, 4 tries left.')).toBeVisible();

    await code.focus();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(TOTP);
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/dashboard/);
  });

  test('enrolled user can sign in with a recovery code instead', async ({ page }) => {
    await page.goto('/login');
    await tabTo(page, page.getByLabel('Email Address'));
    await page.keyboard.type('mfa@example.com');
    await page.keyboard.press('Tab');
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');

    const toggle = page.getByRole('button', { name: 'Lost access? Use a recovery code' });
    await tabTo(page, toggle);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Enter Recovery Code' })).toBeVisible();
    await tabTo(page, page.getByLabel('Recovery Code'));
    await page.keyboard.type('3f9a0-0c2b7-9d4e5-a1b2c');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/dashboard/);
  });
});

// TD-A6: the MFA cases a sign-in must refuse (expired challenge, reused or foreign recovery code,
// a session that was logged out). The mock backend models the backend rules for these.
const OWN_RECOVERY_CODE = '3f9a0-0c2b7-9d4e5-a1b2c'; // issued to mfa@example.com
const OTHER_RECOVERY_CODE = '7c1d0-5e8a2-4b6f9-c3d0e'; // issued to mfa2@example.com

async function passwordStep(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Login' }).click();
  await expect(page.getByRole('heading', { name: 'Two-Factor Authentication' })).toBeVisible();
}

async function submitRecoveryCode(page: Page, code: string) {
  await page.getByRole('button', { name: 'Lost access? Use a recovery code' }).click();
  await page.getByLabel('Recovery Code').fill(code);
  await page.keyboard.press('Enter');
}

// The sidebar is off screen on the 390 px layout, so the button is activated directly.
const logOut = (page: Page) => page.getByRole('button', { name: 'Log out' }).evaluate((el: HTMLElement) => el.click());

test.describe('sign-in with authenticator: refused cases', () => {
  test('an expired sign-in session returns to the password step and does not accept the code', async ({ page, request }) => {
    await passwordStep(page, 'mfa@example.com');
    await request.post(`${MOCK}/__test/expire-challenges`);

    await page.getByLabel('Authentication Code').fill(TOTP);
    await page.keyboard.press('Enter');

    await expect(page.locator('form').getByRole('alert')).toHaveText('Sign-in session expired. Please enter your password again.');
    await expect(page.getByLabel('Email Address')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    expect((await page.context().cookies()).find((c) => c.name === 'bs_admin_rt')).toBeUndefined();
  });

  test('a recovery code works once: the second sign-in with the same code is refused', async ({ page }) => {
    await passwordStep(page, 'mfa@example.com');
    await submitRecoveryCode(page, OWN_RECOVERY_CODE);
    await page.waitForURL(/\/dashboard/);

    await logOut(page);
    await expect(page).toHaveURL(/\/login/);

    await passwordStep(page, 'mfa@example.com');
    await submitRecoveryCode(page, OWN_RECOVERY_CODE);
    await expect(page.getByText(/Invalid code, \d tries left\./)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("another account's recovery code is refused", async ({ page }) => {
    await passwordStep(page, 'mfa@example.com');
    await submitRecoveryCode(page, OTHER_RECOVERY_CODE);
    await expect(page.getByText('Invalid code, 4 tries left.')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    expect((await page.context().cookies()).find((c) => c.name === 'bs_admin_rt')).toBeUndefined();
  });

  test('after logout the old refresh cookie cannot start a new session', async ({ page, request }) => {
    await passwordStep(page, 'mfa@example.com');
    await page.getByLabel('Authentication Code').fill(TOTP);
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/dashboard/);

    const before = await page.context().cookies();
    const oldRefresh = before.find((c) => c.name === 'bs_admin_rt');
    const csrf = before.find((c) => c.name === 'bs_admin_csrf');
    expect(oldRefresh?.value).toBeTruthy();
    expect(csrf?.value).toBeTruthy();

    await logOut(page);
    await expect(page).toHaveURL(/\/login/);
    expect((await page.context().cookies()).find((c) => c.name === 'bs_admin_rt')).toBeUndefined();

    // Replay the stolen cookie against the refresh route: the backend revoked the session.
    const replay = await request.post('/api/auth/refresh', {
      headers: {
        cookie: `bs_admin_rt=${oldRefresh!.value}; bs_admin_csrf=${csrf!.value}`,
        'x-csrf-token': csrf!.value,
        origin: 'http://localhost:3100',
      },
    });
    expect(replay.status()).toBe(401);
    expect(await replay.text()).not.toMatch(/access_token/);
  });
});
