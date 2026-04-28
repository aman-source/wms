import { test as setup } from '@playwright/test';
import path from 'path';
import fs from 'fs';

const authDir = path.join(__dirname, '..', '.auth');

// Ensure .auth directory exists
setup.beforeAll(() => {
  if (!fs.existsSync(authDir)) fs.mkdirSync(authDir, { recursive: true });
});

const ACCOUNTS = [
  { role: 'admin', email: 'admin@cedarfalls.co', password: 'warden123', loginPath: '/login', redirectPath: '/dashboard' },
  { role: 'supervisor', email: 'priya.menon@cedarfalls.co', password: 'warden123', loginPath: '/login', redirectPath: '/dashboard' },
  { role: 'worker', email: 'worker@cedarfalls.co', password: 'warden123', loginPath: '/worker-login', redirectPath: '/queue' },
];

for (const acct of ACCOUNTS) {
  setup(`authenticate as ${acct.role}`, async ({ page }) => {
    await page.goto(acct.loginPath);
    // Fill email
    await page.locator('input[type="email"], input[placeholder="Email"]').first().fill(acct.email);
    // Fill password
    await page.locator('input[type="password"]').fill(acct.password);
    // Click sign in
    await page.getByRole('button', { name: /sign in/i }).click();
    // Wait for redirect
    await page.waitForURL(`**${acct.redirectPath}**`, { timeout: 15000 });
    // Save state
    await page.context().storageState({ path: path.join(authDir, `${acct.role}.json`) });
  });
}
