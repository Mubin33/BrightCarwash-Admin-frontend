import { test, expect } from '@playwright/test';
import { expectNoSeriousA11yViolations, resetMock, signIn } from './support/helpers';

test.beforeEach(async ({ request }) => resetMock(request));

const CHAT_PAGES = [
  { path: '/ai-chatbox', needs: 'chatbot-session:read' },
  { path: '/ai-chatbox/knowledge', needs: 'knowledge-base:read' },
  { path: '/ai-chatbox/campaigns', needs: 'chatbot_campaign:read' },
];

test('a role without the chatbot permission cannot open the AI chat pages', async ({ page }, testInfo) => {
  await signIn(page, 'nochat@example.com');
  // The menu does not offer the pages either.
  await expect(page.getByRole('link', { name: /AI Chatbox/i })).toHaveCount(0);

  for (const { path, needs } of CHAT_PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Access Restricted' })).toBeVisible();
    await expect(page.getByText('403 Forbidden')).toBeVisible();
    await expect(page.getByText(needs, { exact: false }).first()).toBeVisible();
    // The chat screen itself is never rendered.
    await expect(page.getByRole('heading', { name: 'Overview of AI Chats' })).toHaveCount(0);
  }
  await expectNoSeriousA11yViolations(page, testInfo, 'permissions-denied');
});

test('a role with the chatbot permissions opens the AI chat pages', async ({ page }, testInfo) => {
  await signIn(page, 'chat@example.com');

  await page.goto('/ai-chatbox');
  await expect(page.getByRole('heading', { name: 'Overview of AI Chats' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Access Restricted' })).toHaveCount(0);
  await expectNoSeriousA11yViolations(page, testInfo, 'permissions-allowed-chats');

  for (const path of ['/ai-chatbox/knowledge', '/ai-chatbox/campaigns']) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('heading', { name: 'Access Restricted' })).toHaveCount(0);
  }
});
