import { test, expect } from '@playwright/test';
import path from 'path';

test.describe('Unauthenticated redirects', () => {
  test('should redirect /dashboard to /login', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('should redirect /tasks to /login', async ({ page }) => {
    await page.goto('/tasks');
    await expect(page).toHaveURL(/\/login/);
  });

  test('should redirect /inventory to /login', async ({ page }) => {
    await page.goto('/inventory');
    await expect(page).toHaveURL(/\/login/);
  });

  test('should redirect /settings to /login', async ({ page }) => {
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/login/);
  });

  test('should redirect /queue to /worker-login', async ({ page }) => {
    await page.goto('/queue');
    await expect(page).toHaveURL(/\/worker-login/);
  });
});

test.describe('Worker role restrictions', () => {
  test.use({ storageState: path.join(__dirname, '..', '.auth', 'worker.json') });

  test('should redirect worker from /dashboard to /queue', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/queue/);
  });

  test('should redirect worker from /tasks to /queue', async ({ page }) => {
    await page.goto('/tasks');
    await expect(page).toHaveURL(/\/queue/);
  });

  test('should redirect worker from /settings to /queue', async ({ page }) => {
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/queue/);
  });

  test('should redirect worker from /users to /queue', async ({ page }) => {
    await page.goto('/users');
    await expect(page).toHaveURL(/\/queue/);
  });

  test('should allow worker to access /queue', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForTimeout(2000);
    await expect(page).toHaveURL(/\/queue/);
    await expect(page.getByText('Queue').first()).toBeVisible();
  });
});

test.describe('Login error handling', () => {
  test('should show error on invalid credentials', async ({ page }) => {
    await page.goto('/login');
    await page.locator('input[type="email"]').fill('admin@cedarfalls.co');
    await page.locator('input[type="password"]').fill('wrongpassword');
    await page.getByRole('button', { name: /sign in/i }).click();
    // Should show error, NOT redirect
    await page.waitForTimeout(2000);
    await expect(page).toHaveURL(/\/login/);
  });
});
