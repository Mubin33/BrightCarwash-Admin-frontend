import { test, expect, type Page, type TestInfo } from '@playwright/test';
import { PASSWORD, RESET_OTP, TOTP, expectNoSeriousA11yViolations, mockState, resetMock } from './support/helpers';

test.beforeEach(async ({ request }) => resetMock(request));

const NEW_PASSWORD = 'Brand-New9pass';

async function startReset(page: Page, testInfo: TestInfo, email: string) {
  await page.goto('/forgot-password');
  await expectNoSeriousA11yViolations(page, testInfo, 'forgot-password');
  await page.getByLabel('Email Address').fill(email);
  await page.getByRole('button', { name: 'Send OTP' }).click();
  await page.waitForURL(/\/verify-otp/);
  await expectNoSeriousA11yViolations(page, testInfo, 'verify-otp');
  await page.getByLabel('OTP Code').fill(RESET_OTP);
  await page.getByRole('button', { name: 'Verify OTP' }).click();
  await page.waitForURL(/\/reset-password/);
  await expectNoSeriousA11yViolations(page, testInfo, 'reset-password');
  await page.getByLabel('New Password').fill(NEW_PASSWORD);
  await page.getByLabel('Confirm Password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Reset Password' }).click();
}

test.describe('reset password by email', () => {
  test('MFA_CODE_REQUIRED: the form asks for an authenticator code, then the new password works', async ({ page, request }, testInfo) => {
    await startReset(page, testInfo, 'mfa@example.com');

    const mfa = page.getByLabel('Authenticator or Recovery Code');
    await expect(mfa).toBeVisible();
    await expect(page.getByText('Authenticator code is required for your account. Please enter it below.')).toBeVisible();
    await expect(page).toHaveURL(/\/reset-password/);
    expect((await mockState(request)).pwd['mfa@example.com']).toBe(PASSWORD);
    await expectNoSeriousA11yViolations(page, testInfo, 'reset-password-mfa');

    await mfa.fill(TOTP);
    await page.getByRole('button', { name: 'Reset Password' }).click();
    await page.waitForURL(/\/login/);
    expect((await mockState(request)).pwd['mfa@example.com']).toBe(NEW_PASSWORD);

    // The new password is accepted (the account then asks for its authenticator code).
    await page.getByLabel('Email Address').fill('mfa@example.com');
    await page.getByLabel('Password', { exact: true }).fill(NEW_PASSWORD);
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByRole('heading', { name: 'Two-Factor Authentication' })).toBeVisible();
  });

  test('MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN: the reset is blocked with a clear message', async ({ page, request }, testInfo) => {
    await startReset(page, testInfo, 'blocked@example.com');

    await expect(page.getByRole('alert').filter({ hasText: 'needs an authenticator app' })).toHaveText(
      'Your account needs an authenticator app before its password can be reset by email. Ask an administrator for help.',
    );
    await expect(page).toHaveURL(/\/reset-password/);
    expect((await mockState(request)).pwd['blocked@example.com']).toBe(PASSWORD);
    // The flow state is cleared, so the code cannot be replayed.
    expect(await page.evaluate(() => [sessionStorage.getItem('resetEmail'), sessionStorage.getItem('verifiedOtp')])).toEqual([null, null]);
    await expectNoSeriousA11yViolations(page, testInfo, 'reset-password-blocked');
  });
});
