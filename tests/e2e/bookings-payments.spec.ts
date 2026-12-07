import { test, expect } from '@playwright/test';
import { expectNoSeriousA11yViolations, mockLog, openRowMenu, resetMock, rowWith, seedPayments, signIn } from './support/helpers';

test.beforeEach(async ({ request }) => resetMock(request));

test('bookings: the list shows the bookings and a booking opens its detail page', async ({ page }, testInfo) => {
  await signIn(page, 'super@example.com');
  await page.goto('/leads');
  await expect(page.getByText('Casey Morgan').first()).toBeVisible();
  await expect(page.getByText('Drew Patel').first()).toBeVisible();
  await expectNoSeriousA11yViolations(page, testInfo, 'bookings-list');

  await openRowMenu(rowWith(page, 'Casey Morgan'));
  await page.getByRole('button', { name: 'View Lead' }).click();
  await page.waitForURL(/\/leads\/lead-1$/);
  await expect(page.getByText('customer1@example.com').first()).toBeVisible();
  await expect(page.getByText('Casey Morgan').first()).toBeVisible();
  await expectNoSeriousA11yViolations(page, testInfo, 'booking-detail');
});

test('payments: amounts are shown in dollars, not divided as cents', async ({ page }, testInfo) => {
  await signIn(page, 'super@example.com');
  await page.goto('/payments');
  await expect(page.getByText('Payments Overview')).toBeVisible();

  const first = page.locator('tr, [class*="rounded"]').filter({ hasText: 'TXN-1000' }).last();
  await expect(first).toContainText('$1,234.50');
  await expect(page.locator('tr, [class*="rounded"]').filter({ hasText: 'TXN-1001' }).last()).toContainText('$30.00');
  await expect(page.getByText('$12.35')).toHaveCount(0);
  await expect(page.getByText('$12,345.50').first()).toBeVisible(); // total revenue card
  await expectNoSeriousA11yViolations(page, testInfo, 'payments');
});

test('payments: 45.00 and 120.50 are shown in dollars and exported as a CSV with the same dollars', async ({ page, request }, testInfo) => {
  await seedPayments(request, [
    { transaction_id: 'TXN-A45', amount: '45.00', status: 'PAID' },
    { transaction_id: 'TXN-B120', amount: '120.50', status: 'PAID' },
  ]);
  await signIn(page, 'super@example.com');
  await page.goto('/payments');
  await expect(page.getByText('Payments Overview')).toBeVisible();

  const rowOf = (id: string) => page.locator('tr, [class*="rounded"]').filter({ hasText: id }).last();
  await expect(rowOf('TXN-A45')).toContainText('$45.00');
  await expect(rowOf('TXN-B120')).toContainText('$120.50');
  // Not read as cents: no $0.45, $1.20 or $1.21.
  for (const wrong of ['$0.45', '$1.20', '$1.21']) await expect(page.getByText(wrong)).toHaveCount(0);
  await expectNoSeriousA11yViolations(page, testInfo, 'payments-seeded');

  await page.getByRole('button', { name: /Export$/ }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Export as CSV/ }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('payments-export.csv');
  const path = await download.path();
  const { readFileSync } = await import('node:fs');
  const lines = readFileSync(path, 'utf8').trim().split('\n');
  expect(lines[0]).toBe('Transaction ID,Customer,Amount,Currency,Status');
  expect(lines).toContain('TXN-A45,Seed Customer,45.00,USD,PAID');
  expect(lines).toContain('TXN-B120,Seed Customer,120.50,USD,PAID');
  expect(lines).toHaveLength(3);
  // The file comes from the server export endpoint, not from the rows on screen.
  expect((await mockLog(request)).some((e) => e.path.startsWith('/payment-transaction/export/csv'))).toBe(true);
});
