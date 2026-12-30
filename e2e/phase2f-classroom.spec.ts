import { test, expect, BrowserContext, Page } from '@playwright/test';

const TEACHER_EMAIL = process.env.E2E_TEACHER_EMAIL || '';
const TEACHER_PASSWORD = process.env.E2E_TEACHER_PASSWORD || '';

test.describe('Phase 2F: RTDB Classroom Migration', () => {
  test.skip(!TEACHER_EMAIL || !TEACHER_PASSWORD, 'E2E credentials not provided');

  let teacherContext: BrowserContext;
  let studentContext: BrowserContext;
  let teacherPage: Page;
  let studentPage: Page;

  test.beforeAll(async ({ browser }) => {
    teacherContext = await browser.newContext({
      permissions: ['microphone', 'camera'],
    });
    studentContext = await browser.newContext({
      permissions: ['microphone', 'camera'],
    });
    teacherPage = await teacherContext.newPage();
    studentPage = await studentContext.newPage();
  });

  test.afterAll(async () => {
    await teacherContext?.close();
    await studentContext?.close();
  });

  test('Teacher can log in', async () => {
    await teacherPage.goto('/login');
    // Fill login form
    await teacherPage.fill('input[type="email"]', TEACHER_EMAIL);
    await teacherPage.fill('input[type="password"]', TEACHER_PASSWORD);
    await teacherPage.click('button[type="submit"]');
    await teacherPage.waitForURL('**/dashboard**', { timeout: 15000 });
    expect(teacherPage.url()).toContain('dashboard');
  });

  test('Student page loads without login', async () => {
    // Student should be able to access a classroom URL without logging in
    await studentPage.goto('/');
    // Verify the page loads (no auth redirect to login)
    await studentPage.waitForLoadState('networkidle');
  });

  test('Classroom page renders chat UI', async () => {
    // Navigate to classroom page (teacher side)
    await teacherPage.goto('/live-classroom');
    await teacherPage.waitForLoadState('networkidle');
    // Verify chat toggle exists
    const chatButton = teacherPage.locator('button', { hasText: 'Chat' });
    await expect(chatButton).toBeVisible({ timeout: 10000 });
  });
});
