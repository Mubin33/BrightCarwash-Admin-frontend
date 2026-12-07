import { test, expect, type Locator } from '@playwright/test';
import { TOTP, expectNoSeriousA11yViolations, mockState, openRowMenu, resetMock, rowWith, seedCampaigns, signIn } from './support/helpers';

test.beforeEach(async ({ request }) => resetMock(request));

test('campaign: create, launch on a schedule, suspend and restart', async ({ page, request }, testInfo) => {
  // Suspend asks in an in-app dialog (ConfirmProvider), not window.confirm. A native dialog would be a regression.
  const nativeDialogs: string[] = [];
  page.on('dialog', (d) => {
    nativeDialogs.push(d.message());
    return d.dismiss();
  });
  await signIn(page, 'super@example.com');

  await page.goto('/campaigns/create');
  await page.getByLabel('Campaign Name').fill('E2E Spring Promo');
  await expectNoSeriousA11yViolations(page, testInfo, 'campaign-create-details');
  await page.getByRole('button', { name: 'Continue', exact: true }).last().click();

  await page.getByRole('button', { name: 'Add Recipients', exact: true }).last().click();
  await page.getByRole('button', { name: /All Customers/ }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).last().click();

  await page.getByRole('button', { name: 'Add Subject', exact: true }).last().click();
  await page.getByLabel('Subject Text').fill('Spring is here');
  await page.getByRole('button', { name: 'Save', exact: true }).last().click();

  await page.getByRole('button', { name: 'Start designing', exact: true }).last().click();
  await expect(page.getByText('Spring Template').first()).toBeVisible();
  await expectNoSeriousA11yViolations(page, testInfo, 'campaign-create-design');
  await page.getByRole('button', { name: 'View', exact: true }).first().click(); // the only template
  await page.getByRole('button', { name: 'Use Template', exact: true }).last().click();
  await expect(page.getByText('Spring Template').first()).toBeVisible(); // back on the review step
  await expectNoSeriousA11yViolations(page, testInfo, 'campaign-create-review');

  await page.getByRole('button', { name: 'Schedule for later', exact: true }).last().click();
  await page.getByRole('button', { name: 'Schedule', exact: true }).last().click();
  await page.waitForURL(/\/campaigns$/);

  let [created] = (await mockState(request)).campaigns;
  expect(created).toMatchObject({ name: 'E2E Spring Promo', status: 'SCHEDULED' });
  expect(Date.parse(created.scheduledAt!)).toBeGreaterThan(Date.now());

  const row = rowWith(page, 'E2E Spring Promo');
  await expect(row).toContainText('SCHEDULED');
  await expectNoSeriousA11yViolations(page, testInfo, 'campaigns-list');

  await openRowMenu(row);
  await page.getByRole('button', { name: 'Suspend' }).click();
  const confirmDialog = page.getByRole('dialog', { name: 'Suspend campaign' });
  await expect(confirmDialog).toContainText('E2E Spring Promo');

  // Cancel leaves the campaign scheduled and sends nothing.
  await confirmDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(confirmDialog).toBeHidden();
  await expect(rowWith(page, 'E2E Spring Promo')).toContainText('SCHEDULED');
  expect((await mockState(request)).campaigns[0].status).toBe('SCHEDULED');

  // Confirm in the dialog suspends it.
  await openRowMenu(rowWith(page, 'E2E Spring Promo'));
  await page.getByRole('button', { name: 'Suspend' }).click();
  await confirmDialog.getByRole('button', { name: 'Suspend', exact: true }).click();
  await expect(rowWith(page, 'E2E Spring Promo')).toContainText('SUSPENDED');
  expect((await mockState(request)).campaigns[0].status).toBe('SUSPENDED');

  await openRowMenu(rowWith(page, 'E2E Spring Promo'));
  await page.getByRole('button', { name: 'Restart' }).click();
  await page.getByRole('button', { name: 'Schedule', exact: true }).last().click();
  await expect(rowWith(page, 'E2E Spring Promo')).toContainText('SCHEDULED');
  [created] = (await mockState(request)).campaigns;
  expect(created.status).toBe('SCHEDULED');
  expect(nativeDialogs).toEqual([]);
});

test('campaigns: with 11 campaigns the newest 10 are on page 1, the eleventh is reachable and Suspend/Restart still work', async ({ page, request }, testInfo) => {
  await seedCampaigns(request, 11);
  await signIn(page, 'super@example.com');
  await page.goto('/campaigns');

  const names = page.getByText(/^Campaign \d\d$/);
  await expect(rowWith(page, 'Campaign 11')).toBeVisible();
  // Page 1 is the newest 10 (11 down to 02); the oldest is not on it.
  await expect(rowWith(page, 'Campaign 02')).toBeVisible();
  await expect(page.getByText('Campaign 01', { exact: true })).toHaveCount(0);
  await expect(names).toHaveCount(10);
  await expectNoSeriousA11yViolations(page, testInfo, 'campaigns-list-11');

  // Suspend and Restart still work on page 1.
  await openRowMenu(rowWith(page, 'Campaign 11'));
  await page.getByRole('button', { name: 'Suspend' }).click();
  await page.getByRole('dialog', { name: 'Suspend campaign' }).getByRole('button', { name: 'Suspend', exact: true }).click();
  await expect(rowWith(page, 'Campaign 11')).toContainText('SUSPENDED');
  expect((await mockState(request)).campaigns.find((c) => c.name === 'Campaign 11')?.status).toBe('SUSPENDED');
  await openRowMenu(rowWith(page, 'Campaign 11'));
  await page.getByRole('button', { name: 'Restart' }).click();
  await page.getByRole('button', { name: 'Schedule', exact: true }).last().click();
  await expect(rowWith(page, 'Campaign 11')).toContainText('SCHEDULED');
  expect((await mockState(request)).campaigns.find((c) => c.name === 'Campaign 11')?.status).toBe('SCHEDULED');

  // The eleventh is on page 2 ...
  await page.getByRole('button', { name: 'Next page' }).dispatchEvent('click'); // the pager sits in a wide, scrolling table area on 390px
  await expect(rowWith(page, 'Campaign 01')).toBeVisible();
  await expect(names).toHaveCount(1);

  // ... and reachable by search from page 1.
  await page.getByRole('button', { name: 'Previous page' }).dispatchEvent('click');
  await expect(rowWith(page, 'Campaign 11')).toBeVisible();
  await page.getByPlaceholder('Search campaigns...').fill('Campaign 01');
  await expect(rowWith(page, 'Campaign 01')).toBeVisible();
  await expect(names).toHaveCount(1);
  await expect(page.getByText('Campaign 11', { exact: true })).toHaveCount(0);
});

test('team: resetting a member authenticator needs the admin step-up code', async ({ page, request }, testInfo) => {
  await signIn(page, 'super@example.com');
  await page.goto('/teams');
  const row = rowWith(page, 'pat.worker@example.com');
  await expect(row).toBeVisible();
  await expectNoSeriousA11yViolations(page, testInfo, 'teams');

  // The footer buttons are pressed the way each viewport is used: tapped on the 390x844 touch
  // project, clicked on desktop. Both fail if anything covers the button (A-33).
  const press = (target: Locator) => (testInfo.project.use.hasTouch ? target.tap() : target.click());
  const dialog = page.getByRole('dialog');
  const code = dialog.getByLabel('Your authenticator or recovery code');
  const cancel = dialog.getByRole('button', { name: 'Cancel', exact: true });
  const confirm = dialog.getByRole('button', { name: 'Reset 2FA', exact: true });

  await openRowMenu(row);
  await page.getByRole('button', { name: 'Reset 2FA' }).click();
  await expect(dialog.getByText('Reset Two-Factor Authentication')).toBeVisible();
  await expectNoSeriousA11yViolations(page, testInfo, 'teams-reset-2fa-dialog');

  await press(cancel);
  await expect(dialog).toBeHidden();
  expect((await mockState(request)).mfaResets).toEqual([]);

  await openRowMenu(rowWith(page, 'pat.worker@example.com'));
  await page.getByRole('button', { name: 'Reset 2FA' }).click();
  await expect(dialog.getByText('Reset Two-Factor Authentication')).toBeVisible();

  await press(confirm); // no code yet
  await expect(dialog.getByText('Enter your authenticator code or a recovery code.')).toBeVisible();

  await code.fill('999999');
  await press(confirm);
  await expect(dialog.getByText('Invalid code. Check your authenticator app and try again.')).toBeVisible();
  await expect(code).toHaveAttribute('aria-invalid', 'true');
  expect((await mockState(request)).mfaResets).toEqual([]);

  await code.fill(TOTP);
  await press(confirm);
  await expect(page.getByText('Two-factor state has been reset for Pat Worker.')).toBeVisible();
  await expect(code).toBeHidden();
  expect((await mockState(request)).mfaResets).toEqual(['m-2']);
});
