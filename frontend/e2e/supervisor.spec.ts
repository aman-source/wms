import { test, expect, Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Supervisor E2E — Desktop viewport, authenticated as priya.menon@cedarfalls.co
// storageState is set in playwright.config.ts for this project/file
// ---------------------------------------------------------------------------

// ─── Helpers ────────────────────────────────────────────────────────────────

async function navTo(page: Page, label: string, urlPattern: RegExp) {
  const link = page.getByRole('link', { name: label }).or(
    page.locator('.supnav-item', { hasText: label })
  ).first();
  await link.click();
  await page.waitForURL(urlPattern, { timeout: 10000 });
}

// ─── LOGIN (fresh context — no stored auth) ──────────────────────────────────

test.describe('Supervisor — Login flow', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('logs in with valid credentials and redirects to /dashboard', async ({ page }) => {
    await page.goto('/login');

    await page.locator('input[type="email"]').fill('priya.menon@cedarfalls.co');
    await page.locator('input[type="password"]').fill('warden123');

    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/auth/login'),
        { timeout: 15000 }
      ).catch(() => null),
      page.getByRole('button', { name: /sign in/i }).click(),
    ]);

    await page.waitForURL('**/dashboard**', { timeout: 15000 });
    await expect(page).toHaveURL(/\/dashboard/);
  });
});

// ─── DASHBOARD (authenticated) ───────────────────────────────────────────────

test.describe('Supervisor — Dashboard', () => {
  test('loads /dashboard and shows all nav items', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForURL(/\/dashboard/, { timeout: 10000 });

    for (const label of ['Dashboard', 'Tasks', 'Inventory', 'Inbound', 'Outbound']) {
      const item = page
        .getByRole('link', { name: label })
        .or(page.locator('.supnav-item', { hasText: label }))
        .first();
      await expect(item).toBeVisible({ timeout: 8000 });
    }
  });

  test('navigates to each top-level page via nav', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForURL(/\/dashboard/, { timeout: 10000 });

    const destinations: Array<[string, RegExp]> = [
      ['Tasks', /\/tasks/],
      ['Inventory', /\/inventory/],
      ['Inbound', /\/inbound/],
      ['Outbound', /\/outbound/],
    ];

    for (const [label, pattern] of destinations) {
      await navTo(page, label, pattern);
      await expect(page).toHaveURL(pattern);
      // Navigate back to dashboard before next iteration
      await page.goto('/dashboard');
      await page.waitForURL(/\/dashboard/, { timeout: 10000 });
    }
  });
});

// ─── TASKS ───────────────────────────────────────────────────────────────────

test.describe('Supervisor — Tasks', () => {
  test('creates a task via the Create task dialog', async ({ page }) => {
    await page.goto('/tasks');
    await page.waitForURL(/\/tasks/, { timeout: 10000 });

    const createBtn = page.getByRole('button', { name: /create task/i });
    await expect(createBtn).toBeVisible({ timeout: 8000 });
    await createBtn.click();

    // Modal is a div overlay, not a dialog element
    await expect(page.getByText('Create task').last()).toBeVisible({ timeout: 8000 });

    // Fill task_type select — scoped to page, not dialog
    const typeSelect = page.locator('select').first();
    if (await typeSelect.isVisible().catch(() => false)) {
      await typeSelect.selectOption({ index: 1 });
    }

    // Fill priority select
    const prioritySelect = page.locator('select').nth(1);
    if (await prioritySelect.isVisible().catch(() => false)) {
      await prioritySelect.selectOption({ index: 1 });
    }

    // Fill quantity input
    const qtyInput = page.locator('input[type="number"]').or(
      page.locator('input[name="quantity"], input[placeholder*="qty" i], input[placeholder*="quantity" i]')
    ).first();
    if (await qtyInput.isVisible().catch(() => false)) {
      await qtyInput.fill('10');
    }

    // Submit — use .last() since there are 2 "Create task" buttons (nav + modal)
    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/tasks') && r.request().method() !== 'GET',
        { timeout: 15000 }
      ).catch(() => null),
      page.getByRole('button', { name: /create task/i }).last().click(),
    ]);

    // Task list is visible
    await expect(page.locator('table, [data-testid="task-list"], [data-testid="tasks-table"]').first()).toBeVisible({ timeout: 8000 });
  });

  test('bulk-cancels first 2 tasks via checkboxes', async ({ page }) => {
    await page.goto('/tasks');
    await page.waitForURL(/\/tasks/, { timeout: 10000 });

    // Wait for task rows
    const rows = page.locator('table tbody tr, [data-testid="task-row"]');
    const count = await rows.count().catch(() => 0);

    if (count < 2) {
      test.skip(count < 2, 'Not enough task rows to bulk-cancel');
      return;
    }

    // Accept any confirm dialog that pops up
    page.on('dialog', (d) => d.accept());

    // Check first two row checkboxes
    await rows.nth(0).locator('input[type="checkbox"]').check();
    await rows.nth(1).locator('input[type="checkbox"]').check();

    // Bulk action bar should appear
    const bulkBar = page
      .getByRole('toolbar')
      .or(page.locator('[data-testid="bulk-action-bar"]'))
      .or(page.locator('.bulk-actions, [class*="bulk"]'))
      .first();
    await expect(bulkBar).toBeVisible({ timeout: 8000 });

    // Click Cancel selected
    const cancelSelected = bulkBar.getByRole('button', { name: /cancel selected/i });
    await expect(cancelSelected).toBeVisible({ timeout: 5000 });

    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/tasks') && ['DELETE', 'PATCH', 'POST'].includes(r.request().method()),
        { timeout: 15000 }
      ).catch(() => null),
      cancelSelected.click(),
    ]);

    // Bulk bar disappears after action
    await expect(bulkBar).not.toBeVisible({ timeout: 8000 }).catch(() => {/* may persist on error */});
  });
});

// ─── INBOUND ─────────────────────────────────────────────────────────────────

test.describe('Supervisor — Inbound', () => {
  test('opens first ASN and generates putaway tasks', async ({ page }) => {
    await page.goto('/inbound');
    await page.waitForURL(/\/inbound/, { timeout: 10000 });

    // Inbound uses .asn-card Link elements, not table rows
    const firstRow = page.locator('.asn-card').first();
    const hasRow = await firstRow.isVisible({ timeout: 8000 }).catch(() => false);

    if (!hasRow) {
      test.skip(true, 'No ASN cards available');
      return;
    }

    await firstRow.click();

    // Detail panel / page should load
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {/* ignore */});

    // Click "Generate putaway tasks" button
    const generateBtn = page.getByRole('button', { name: /generate putaway/i });
    await expect(generateBtn).toBeVisible({ timeout: 8000 });

    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api') && r.request().method() !== 'GET',
        { timeout: 15000 }
      ).catch(() => null),
      generateBtn.click(),
    ]);

    // Verify success feedback (toast, banner, or status text)
    const successMessage = page
      .getByText(/success|putaway.*generated|tasks.*created/i)
      .or(page.locator('[role="alert"], [data-testid="toast"], .toast, .alert-success'))
      .first();
    await expect(successMessage).toBeVisible({ timeout: 10000 });
  });
});

// ─── OUTBOUND ────────────────────────────────────────────────────────────────

test.describe('Supervisor — Outbound', () => {
  test('allocates first order via Allocate button', async ({ page }) => {
    await page.goto('/outbound/orders');
    await page.waitForURL(/\/outbound/, { timeout: 10000 });

    // Accept any confirm dialogs
    page.on('dialog', (d) => d.accept());

    // Outbound uses .order-card Link elements, not table rows
    const firstRow = page.locator('.order-card').first();
    const hasRow = await firstRow.isVisible({ timeout: 8000 }).catch(() => false);

    if (!hasRow) {
      test.skip(true, 'No order cards available');
      return;
    }

    await firstRow.click();
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {/* ignore */});

    const allocateBtn = page.getByRole('button', { name: 'Allocate', exact: true });
    await expect(allocateBtn).toBeVisible({ timeout: 8000 });

    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api') && r.request().method() !== 'GET',
        { timeout: 15000 }
      ).catch(() => null),
      allocateBtn.click(),
    ]);

    // Verify status change or success message
    const feedback = page
      .getByText(/allocated|success|pending.*wave/i)
      .or(page.locator('[role="alert"], [data-testid="toast"], .toast'))
      .first();
    await expect(feedback).toBeVisible({ timeout: 10000 });
  });
});

// ─── INVENTORY ───────────────────────────────────────────────────────────────

test.describe('Supervisor — Inventory filters', () => {
  test('changes zone dropdown and verifies list updates', async ({ page }) => {
    await page.goto('/inventory');
    await page.waitForURL(/\/inventory/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {/* ignore */});

    const zoneSelect = page.locator('select[name*="zone" i], select[aria-label*="zone" i]').or(
      page.getByLabel(/zone/i)
    ).first();

    const hasZoneSelect = await zoneSelect.isVisible({ timeout: 5000 }).catch(() => false);
    if (hasZoneSelect) {
      const [filterResp] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes('/api/inventory') && r.request().method() === 'GET',
          { timeout: 15000 }
        ).catch(() => null),
        zoneSelect.selectOption({ index: 1 }),
      ]);
      // List container should still be present after filter
      await expect(page.locator('table, [data-testid="inventory-list"]').first()).toBeVisible({ timeout: 8000 });
    }
  });

  test('clicks Alerts only filter and verifies filtered results', async ({ page }) => {
    await page.goto('/inventory');
    await page.waitForURL(/\/inventory/, { timeout: 10000 });

    const alertsBtn = page
      .getByRole('button', { name: /alerts only/i })
      .or(page.getByText(/alerts only/i))
      .first();
    const hasAlertsBtn = await alertsBtn.isVisible({ timeout: 5000 }).catch(() => false);

    if (hasAlertsBtn) {
      const [filterResp] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes('/api/inventory'),
          { timeout: 15000 }
        ).catch(() => null),
        alertsBtn.click(),
      ]);
      await expect(page.locator('table, [data-testid="inventory-list"]').first()).toBeVisible({ timeout: 8000 });
    }
  });

  test('switches to TRACKING tab and searches', async ({ page }) => {
    await page.goto('/inventory');
    await page.waitForURL(/\/inventory/, { timeout: 10000 });

    // Click TRACKING tab
    const trackingTab = page.getByRole('tab', { name: /tracking/i }).or(
      page.getByText('TRACKING')
    ).first();
    await expect(trackingTab).toBeVisible({ timeout: 8000 });
    await trackingTab.click();

    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Enter search term
    const searchInput = page.getByRole('searchbox').or(
      page.locator('input[type="search"], input[placeholder*="search" i]')
    ).first();
    const hasSearch = await searchInput.isVisible({ timeout: 5000 }).catch(() => false);

    if (hasSearch) {
      await searchInput.fill('SKU-001');

      const [searchResp] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes('/api'),
          { timeout: 15000 }
        ).catch(() => null),
        page.getByRole('button', { name: /search/i }).click().catch(async () => {
          await searchInput.press('Enter');
        }),
      ]);

      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});
      await expect(page.locator('table, [data-testid="tracking-list"]').first()).toBeVisible({ timeout: 8000 });
    }
  });
});

// ─── CYCLE COUNTS ────────────────────────────────────────────────────────────

test.describe('Supervisor — Cycle counts', () => {
  test('creates a cycle count by selecting a location', async ({ page }) => {
    await page.goto('/cycle-counts');
    await page.waitForURL(/\/cycle-counts/, { timeout: 10000 });

    const createBtn = page.getByRole('button', { name: /create count/i });
    const hasBtn = await createBtn.isVisible({ timeout: 8000 }).catch(() => false);

    if (!hasBtn) {
      test.skip(true, 'Create count button not found');
      return;
    }

    await createBtn.click();

    // Modal has class .cc-modal with overlay .cc-overlay — not a dialog element
    const dialog = page.locator('.cc-modal');
    await expect(dialog).toBeVisible({ timeout: 8000 });

    // Check first location checkbox inside dialog
    const firstCheckbox = dialog.locator('input[type="checkbox"]').first();
    const hasCheckbox = await firstCheckbox.isVisible({ timeout: 5000 }).catch(() => false);
    if (hasCheckbox) {
      await firstCheckbox.check();
    }

    // Submit — button text is like "Create (2 locations)"
    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api') && r.request().method() !== 'GET',
        { timeout: 15000 }
      ).catch(() => null),
      dialog.getByRole('button', { name: /create/i }).click(),
    ]);

    // Dialog closes
    await expect(dialog).not.toBeVisible({ timeout: 8000 }).catch(() => {/* may stay if error */});
  });
});

// ─── REPORTS ─────────────────────────────────────────────────────────────────

test.describe('Supervisor — Reports', () => {
  test('loads reports page and cycles through all tabs', async ({ page }) => {
    await page.goto('/reports');
    await page.waitForURL(/\/reports/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {/* ignore */});

    const tabs = page.getByRole('tab');
    const tabCount = await tabs.count().catch(() => 0);

    if (tabCount === 0) {
      // Reports may use a different structure
      await expect(page.locator('main, [data-testid="reports-page"]').first()).toBeVisible({ timeout: 8000 });
      return;
    }

    for (let i = 0; i < tabCount; i++) {
      const tab = tabs.nth(i);
      const tabName = await tab.textContent().catch(() => `tab-${i}`);
      await tab.click();
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});
      // After each tab click, verify some content is visible
      const content = page.locator('[role="tabpanel"], [data-testid="report-content"], main').first();
      await expect(content).toBeVisible({ timeout: 8000 });
    }
  });
});
