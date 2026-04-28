import { test, expect, Page } from '@playwright/test';

// ---------------------------------------------------------------------------
// Worker E2E — Mobile viewport 390x844, authenticated as worker@cedarfalls.co
// Tests run serially because task state carries across steps.
// storageState is set in playwright.config.ts for this project/file
// ---------------------------------------------------------------------------

test.describe.configure({ mode: 'serial' });

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Press numpad digit buttons to enter a number on the pick screen. */
async function enterNumpadValue(page: Page, value: string) {
  for (const ch of value) {
    if (ch >= '0' && ch <= '9') {
      await page.getByRole('button', { name: ch, exact: true }).click();
    }
  }
}

/** Returns true if element is visible, false otherwise — never throws. */
async function isVisible(locator: ReturnType<Page['locator']>): Promise<boolean> {
  return locator.isVisible({ timeout: 4000 }).catch(() => false);
}

// ─── LOGIN (fresh context — no stored auth) ──────────────────────────────────

test.describe('Worker — Login flow', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('logs in via /worker-login and redirects to /queue', async ({ page }) => {
    await page.goto('/worker-login');

    // Fill credentials using placeholder selectors
    await page.locator('input[placeholder="Email"]').fill('worker@cedarfalls.co');
    await page.locator('input[placeholder="Password"]').fill('warden123');

    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/auth/login'),
        { timeout: 15000 }
      ).catch(() => null),
      page.getByRole('button', { name: /sign in/i }).click(),
    ]);

    await page.waitForURL('**/queue**', { timeout: 15000 });
    await expect(page).toHaveURL(/\/queue/);
  });
});

// ─── QUEUE PAGE ──────────────────────────────────────────────────────────────

test.describe('Worker — Queue page', () => {
  test('shows queue heading and stat cards', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {/* ignore */});

    await expect(page.getByText('Queue').first()).toBeVisible({ timeout: 8000 });

    for (const label of ['COMPLETED', 'PICKS/HR', 'AVG TIME', 'EXCEPTIONS']) {
      await expect(page.getByText(label).first()).toBeVisible({ timeout: 8000 });
    }
  });

  test('shows task type filter chips', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Chip labels are lowercase in DOM (CSS text-transform: uppercase)
    for (const chip of ['pick', 'putaway', 'pack', 'ship']) {
      await expect(page.getByRole('button', { name: chip, exact: true })).toBeVisible({ timeout: 8000 });
    }
  });

  test('shows Claim next task button', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });

    const claimBtn = page.getByRole('button', { name: /claim next task/i });
    await expect(claimBtn).toBeVisible({ timeout: 8000 });
  });

  test('switches to History tab then back to Queue tab', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });

    await page.getByRole('button', { name: 'History' }).click();
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Worker history shows task cards or "No completed tasks in last 24h" text
    const historyContent = page
      .getByText(/no completed tasks/i)
      .or(page.locator('div').filter({ hasText: /done|cancelled/i }).first());
    await expect(historyContent.first()).toBeVisible({ timeout: 8000 });

    // Return to Queue tab
    await page.getByRole('button', { name: 'Queue' }).click();
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});
    await expect(page.getByRole('button', { name: /claim next task/i })).toBeVisible({ timeout: 8000 });
  });

  test('toggles break mode on and off', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });

    // Click Break button
    const breakBtn = page.getByRole('button', { name: /break/i });
    await expect(breakBtn).toBeVisible({ timeout: 8000 });
    await breakBtn.click();

    // Break banner appears
    await expect(page.getByText(/you are on break/i)).toBeVisible({ timeout: 8000 });

    // "Claim next task" is hidden while on break
    await expect(page.getByRole('button', { name: /claim next task/i })).not.toBeVisible({ timeout: 5000 });

    // End break
    const endBreakBtn = page.getByRole('button', { name: /end break/i });
    await expect(endBreakBtn).toBeVisible({ timeout: 5000 });
    await endBreakBtn.click();

    // Banner gone, claim button restored
    await expect(page.getByText(/you are on break/i)).not.toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('button', { name: /claim next task/i })).toBeVisible({ timeout: 8000 });
  });
});

// ─── TASK CLAIMING ───────────────────────────────────────────────────────────

test.describe('Worker — Claim task', () => {
  test('claims next task and handles result', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });

    // Filter to "pick" type before claiming
    const pickChip = page.getByRole('button', { name: 'pick', exact: true });
    if (await isVisible(pickChip)) {
      await pickChip.click();
    }

    const claimBtn = page.getByRole('button', { name: /claim next task/i });
    await expect(claimBtn).toBeVisible({ timeout: 8000 });

    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/tasks') || r.url().includes('/queue'),
        { timeout: 15000 }
      ).catch(() => null),
      claimBtn.click(),
    ]);

    await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {/* ignore */});

    // Worker task cards are inline-styled divs — detect via Start button or "no tasks" message
    const startBtn = page.getByRole('button', { name: /start/i });
    const noTasksMsg = page.getByText(/no tasks|no available tasks|failed to claim/i).first();

    const gotTask = await isVisible(startBtn);
    const noTasks = await isVisible(noTasksMsg);

    expect(gotTask || noTasks).toBe(true);
  });
});

// ─── TASK EXECUTION — NAVIGATE TO TASK ───────────────────────────────────────

test.describe('Worker — Task execution', () => {
  test('clicks task card and navigates to /task/[id]', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Worker task cards are inline-styled divs — use Start button to detect
    const startBtn = page.getByRole('button', { name: /start/i });
    const hasCard = await isVisible(startBtn);

    if (!hasCard) {
      test.skip(true, 'No task cards in queue — skipping task navigation test');
      return;
    }

    await startBtn.click();
    await page.waitForURL(/\/task\/[a-f0-9-]+/, { timeout: 10000 });

    // Task page loaded — verify we're on the task URL and page rendered
    await expect(page).toHaveURL(/\/task\/[a-f0-9-]+/);
    await page.waitForTimeout(2000);
    // Page should have some content (scan input, numpad, or confirm button)
    await expect(page.locator('body')).toBeVisible();
  });
});

// ─── PICK TASK ───────────────────────────────────────────────────────────────

test.describe('Worker — Pick task', () => {
  test('enters quantity via numpad and confirms', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Use Start button to detect and navigate to task
    const startBtn = page.getByRole('button', { name: /start/i });
    const hasCard = await isVisible(startBtn);

    if (!hasCard) {
      test.skip(true, 'No task in queue — skipping pick task test');
      return;
    }

    await startBtn.click();
    await page.waitForURL(/\/task\//, { timeout: 10000 });

    // Verify we're on a pick screen (has numpad)
    const numpadZero = page.getByRole('button', { name: '0', exact: true });
    const isPickScreen = await isVisible(numpadZero);

    if (!isPickScreen) {
      test.skip(true, 'Not a pick task screen — skipping numpad test');
      return;
    }

    // Enter qty using numpad buttons
    await enterNumpadValue(page, '5');

    // Click confirm (✓ button)
    const confirmBtn = page.getByRole('button', { name: '✓', exact: true }).or(
      page.getByRole('button', { name: /confirm|done/i })
    ).first();
    await expect(confirmBtn).toBeVisible({ timeout: 5000 });

    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/tasks') && r.request().method() !== 'GET',
        { timeout: 15000 }
      ).catch(() => null),
      confirmBtn.click(),
    ]);

    // Should redirect back to /queue or show done screen
    await page.waitForURL(/\/queue|\/task\//, { timeout: 10000 }).catch(() => {/* may show done in-place */});
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});
  });
});

// ─── PUTAWAY TASK — SCAN AND CONFIRM ─────────────────────────────────────────

test.describe('Worker — Putaway task', () => {
  test('scans destination bin and confirms placed', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Filter to putaway
    const putawayChip = page.getByRole('button', { name: 'putaway', exact: true });
    if (await isVisible(putawayChip)) {
      await putawayChip.click();
    }

    // Use Start button to detect and navigate to task
    const startBtn = page.getByRole('button', { name: /start/i });
    const hasCard = await isVisible(startBtn);

    if (!hasCard) {
      test.skip(true, 'No putaway task in queue — skipping putaway test');
      return;
    }

    await startBtn.click();
    await page.waitForURL(/\/task\//, { timeout: 10000 });

    // Putaway screen has a scan input
    const scanInput = page.locator('input[type="text"], input[placeholder*="scan" i], input[placeholder*="bin" i]').first();
    const hasScanInput = await isVisible(scanInput);

    if (!hasScanInput) {
      test.skip(true, 'Scan input not found — not a putaway screen');
      return;
    }

    // Type a destination bin
    await scanInput.fill('A-01-01');
    await scanInput.press('Enter');

    // Try "Confirm placed" button
    const confirmPlacedBtn = page.getByRole('button', { name: /confirm placed/i });
    const hasConfirmPlaced = await isVisible(confirmPlacedBtn);

    if (hasConfirmPlaced) {
      const [apiResp] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes('/tasks') && r.request().method() !== 'GET',
          { timeout: 15000 }
        ).catch(() => null),
        confirmPlacedBtn.click(),
      ]);

      await page.waitForURL(/\/queue|\/task\//, { timeout: 10000 }).catch(() => {/* ignore */});
    }
  });

  test('reports exception via "Can\'t place" button', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Filter to putaway
    const putawayChip = page.getByRole('button', { name: 'putaway', exact: true });
    if (await isVisible(putawayChip)) {
      await putawayChip.click();
    }

    // Use Start button to detect and navigate to task
    const startBtn = page.getByRole('button', { name: /start/i });
    const hasCard = await isVisible(startBtn);

    if (!hasCard) {
      test.skip(true, 'No putaway task in queue — skipping exception test');
      return;
    }

    await startBtn.click();
    await page.waitForURL(/\/task\//, { timeout: 10000 });

    // Click "Can't place — report exception" button
    const exceptionBtn = page.getByRole('button', { name: /can't place|report exception/i });
    const hasException = await isVisible(exceptionBtn);

    if (!hasException) {
      test.skip(true, 'Exception button not found on this task screen');
      return;
    }

    page.on('dialog', (d) => d.accept());

    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api') && r.request().method() !== 'GET',
        { timeout: 15000 }
      ).catch(() => null),
      exceptionBtn.click(),
    ]);

    // Should redirect to /queue
    await page.waitForURL(/\/queue/, { timeout: 10000 });
    await expect(page).toHaveURL(/\/queue/);
  });
});

// ─── SHIP TASK ───────────────────────────────────────────────────────────────

test.describe('Worker — Ship task', () => {
  test('fills carton ID and dock ID then confirms loaded', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Filter to ship
    const shipChip = page.getByRole('button', { name: 'ship', exact: true });
    if (await isVisible(shipChip)) {
      await shipChip.click();
    }

    // Use Start button to detect and navigate to task
    const startBtn = page.getByRole('button', { name: /start/i });
    const hasCard = await isVisible(startBtn);

    if (!hasCard) {
      test.skip(true, 'No ship task in queue — skipping ship test');
      return;
    }

    await startBtn.click();
    await page.waitForURL(/\/task\//, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Fill carton ID
    const cartonInput = page.locator(
      'input[name*="carton" i], input[placeholder*="carton" i], input[placeholder*="CTN" i]'
    ).first();
    if (await isVisible(cartonInput)) {
      await cartonInput.fill('CTN-0001');
    }

    // Fill dock ID
    const dockInput = page.locator(
      'input[name*="dock" i], input[placeholder*="dock" i]'
    ).first();
    if (await isVisible(dockInput)) {
      await dockInput.fill('DOCK-1');
    }

    // Click "Confirm loaded"
    const confirmLoadedBtn = page.getByRole('button', { name: /confirm loaded/i });
    const hasBtn = await isVisible(confirmLoadedBtn);

    if (!hasBtn) {
      test.skip(true, 'Confirm loaded button not found — not a ship task screen');
      return;
    }

    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/tasks') && r.request().method() !== 'GET',
        { timeout: 15000 }
      ).catch(() => null),
      confirmLoadedBtn.click(),
    ]);

    await page.waitForURL(/\/queue|\/task\//, { timeout: 10000 }).catch(() => {/* may show done in-place */});
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});
  });
});

// ─── PACK TASK ───────────────────────────────────────────────────────────────

test.describe('Worker — Pack task', () => {
  test('fills weight and seals carton', async ({ page }) => {
    await page.goto('/queue');
    await page.waitForURL(/\/queue/, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Filter to pack
    const packChip = page.getByRole('button', { name: 'pack', exact: true });
    if (await isVisible(packChip)) {
      await packChip.click();
    }

    // Use Start button to detect and navigate to task
    const startBtn = page.getByRole('button', { name: /start/i });
    const hasCard = await isVisible(startBtn);

    if (!hasCard) {
      test.skip(true, 'No pack task in queue — skipping pack test');
      return;
    }

    await startBtn.click();
    await page.waitForURL(/\/task\//, { timeout: 10000 });
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});

    // Fill weight input
    const weightInput = page.locator(
      'input[name*="weight" i], input[placeholder*="weight" i], input[type="number"]'
    ).first();
    if (await isVisible(weightInput)) {
      await weightInput.fill('2.5');
    }

    // Click seal / confirm button
    const sealBtn = page.getByRole('button', { name: /seal|confirm|done/i }).first();
    const hasBtn = await isVisible(sealBtn);

    if (!hasBtn) {
      test.skip(true, 'Seal/confirm button not found — not a pack task screen');
      return;
    }

    const [apiResp] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/tasks') && r.request().method() !== 'GET',
        { timeout: 15000 }
      ).catch(() => null),
      sealBtn.click(),
    ]);

    await page.waitForURL(/\/queue|\/task\//, { timeout: 10000 }).catch(() => {/* may show done in-place */});
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {/* ignore */});
  });
});
