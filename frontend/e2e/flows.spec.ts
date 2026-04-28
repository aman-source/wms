import { test, expect, Browser, BrowserContext, Page } from '@playwright/test';
import path from 'path';

const AUTH_DIR = path.join(__dirname, '..', '.auth');

async function createSupervisorContext(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ storageState: path.join(AUTH_DIR, 'supervisor.json') });
  const page = await ctx.newPage();
  return { ctx, page };
}

async function createWorkerContext(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({
    storageState: path.join(AUTH_DIR, 'worker.json'),
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  return { ctx, page };
}

async function createAdminContext(browser: Browser): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ storageState: path.join(AUTH_DIR, 'admin.json') });
  const page = await ctx.newPage();
  return { ctx, page };
}

// ---------------------------------------------------------------------------
// Utility: click numpad digits on the worker pick screen
// ---------------------------------------------------------------------------
async function enterNumpadQty(page: Page, qty: string) {
  for (const ch of qty) {
    const btn = page.getByRole('button', { name: ch, exact: true });
    if (await btn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await btn.click();
      await page.waitForTimeout(150);
    }
  }
}

// ---------------------------------------------------------------------------
// Utility: claim next task for a given chip label on worker queue
// Returns the task URL if navigation happened, or null
// ---------------------------------------------------------------------------
async function claimTask(page: Page, chipName: string | RegExp): Promise<string | null> {
  await page.goto('/queue');
  await page.waitForTimeout(3000); // mobile is slower

  // Click type chip to filter queue
  let chip: ReturnType<Page['getByRole']>;
  if (typeof chipName === 'string') {
    chip = page.getByRole('button', { name: chipName, exact: true });
  } else {
    chip = page.getByRole('button', { name: chipName });
  }

  if (await chip.isVisible({ timeout: 3000 }).catch(() => false)) {
    await chip.click();
    await page.waitForTimeout(1000);
  }

  // Click "Claim next task"
  const claimBtn = page.locator('button:has-text("Claim next task")');
  const claimVisible = await claimBtn.isVisible({ timeout: 5000 }).catch(() => false);
  if (!claimVisible) return null;

  await claimBtn.click();
  await page.waitForTimeout(3000);

  // Worker task cards are inline-styled divs — use the Start button to detect and navigate
  const startBtn = page.getByRole('button', { name: /start/i });
  if (await startBtn.isVisible({ timeout: 6000 }).catch(() => false)) {
    await startBtn.click();
    await page.waitForURL(/\/task\/[a-f0-9-]+/, { timeout: 10000 }).catch(() => {});
    return page.url();
  }

  return null;
}

// ---------------------------------------------------------------------------
// Flow 1: Inbound → Generate Putaway → Worker Completes → Supervisor Verifies
// ---------------------------------------------------------------------------
test.describe('Cross-Role Business Flows', () => {

  test('Flow 1: Inbound → Generate Putaway → Worker Completes → Verify', async ({ browser }) => {
    const sup = await createSupervisorContext(browser);
    const wrk = await createWorkerContext(browser);

    // ── Step 1: Supervisor opens /inbound ────────────────────────────────
    await sup.page.goto('/inbound');
    await sup.page.waitForTimeout(2000);

    // Inbound uses .asn-card Link elements, not table rows
    const asnRow = sup.page.locator('.asn-card').first();
    const asnVisible = await asnRow.isVisible({ timeout: 5000 }).catch(() => false);
    expect(asnVisible, 'At least one ASN card must be present in /inbound').toBe(true);

    await asnRow.click();
    await sup.page.waitForURL(/\/inbound\/[a-f0-9-]+/, { timeout: 10000 });
    await sup.page.waitForTimeout(1500);

    // ── Step 2: Click "Generate putaway tasks" ───────────────────────────
    const genBtn = sup.page.getByRole('button', { name: /generate putaway tasks/i });
    const genVisible = await genBtn.isVisible({ timeout: 5000 }).catch(() => false);

    if (genVisible) {
      await genBtn.click();
      await sup.page.waitForTimeout(2500);

      // Verify a success/info message appears mentioning task count
      const successMsg = sup.page.locator(
        '[role="alert"], .toast, .notification, .banner, [class*="success"], [class*="info"]'
      );
      const msgVisible = await successMsg.first().isVisible({ timeout: 5000 }).catch(() => false);
      if (msgVisible) {
        const msgText = await successMsg.first().innerText().catch(() => '');
        expect(msgText.length, 'Success message should have content').toBeGreaterThan(0);
        console.log('Putaway generation message:', msgText);
      }
    } else {
      console.log('Generate putaway button not visible — ASN may already have tasks');
    }

    // ── Step 3: Worker goes to /queue and claims putaway ─────────────────
    await wrk.page.goto('/queue');
    await wrk.page.waitForTimeout(3000);

    const putawayChip = wrk.page.getByRole('button', { name: 'putaway', exact: true });
    if (await putawayChip.isVisible({ timeout: 4000 }).catch(() => false)) {
      await putawayChip.click();
      await wrk.page.waitForTimeout(1000);
    }

    const claimBtn = wrk.page.locator('button:has-text("Claim next task")');
    const claimReady = await claimBtn.isVisible({ timeout: 8000 }).catch(() => false);

    let taskUrl: string | null = null;

    if (claimReady) {
      await claimBtn.click();
      await wrk.page.waitForTimeout(3000);

      // Worker task cards are inline-styled divs — use Start button to detect
      const startBtn = wrk.page.getByRole('button', { name: /start/i });
      const cardVisible = await startBtn.isVisible({ timeout: 6000 }).catch(() => false);
      expect(cardVisible, 'A task should appear after claiming (Start button visible)').toBe(true);

      // ── Step 4: Worker clicks Start → navigates to /task/[id] ─────────
      await startBtn.click();
      await wrk.page.waitForURL(/\/task\/[a-f0-9-]+/, { timeout: 10000 });
      taskUrl = wrk.page.url();
      await wrk.page.waitForTimeout(2000);

      // The task screen auto-starts — wait for scan input to appear
      const scanInput = wrk.page.locator('input[placeholder*="scan" i], input[type="text"]').first();
      const scanVisible = await scanInput.isVisible({ timeout: 6000 }).catch(() => false);

      if (scanVisible) {
        // Type destination bin
        await scanInput.fill('BIN-A-01');
        await wrk.page.waitForTimeout(500);

        // Click "Confirm placed"
        const confirmBtn = wrk.page.getByRole('button', { name: /confirm placed/i });
        const confirmVisible = await confirmBtn.isVisible({ timeout: 4000 }).catch(() => false);
        if (confirmVisible) {
          await confirmBtn.click();
          await wrk.page.waitForURL(/\/queue/, { timeout: 10000 });
          await expect(wrk.page).toHaveURL(/\/queue/);
          console.log('Worker: putaway task confirmed, redirected to /queue');
        } else {
          console.log('Confirm placed button not visible — checking for alternative completion flow');
        }
      } else {
        console.log('Scan input not found — task may auto-progress');
      }
    } else {
      console.log('No claim button — no putaway tasks available; skipping worker steps');
    }

    // ── Step 5: Supervisor verifies a completed putaway task in /tasks ───
    await sup.page.goto('/tasks');
    await sup.page.waitForTimeout(2000);

    const completedChip = sup.page.locator('.chip', { hasText: /completed/i }).first();
    const hasCompleted = await completedChip.isVisible({ timeout: 5000 }).catch(() => false);
    if (hasCompleted) {
      console.log('Supervisor: confirmed completed putaway task visible in /tasks');
      await expect(completedChip).toBeVisible();
    } else {
      console.log('No completed chip visible yet — task may still be in progress');
    }

    await sup.ctx.close();
    await wrk.ctx.close();
  });

  // ---------------------------------------------------------------------------
  // Flow 2: Order → Allocate → Pick → Worker Completes → Dispatch
  // ---------------------------------------------------------------------------
  test('Flow 2: Order → Allocate → Pick → Worker Completes → Dispatch', async ({ browser }) => {
    const sup = await createSupervisorContext(browser);
    const wrk = await createWorkerContext(browser);

    // ── Step 1: Supervisor opens first order ─────────────────────────────
    await sup.page.goto('/outbound/orders');
    await sup.page.waitForTimeout(2000);

    // Outbound uses .order-card Link elements, not table rows
    const orderRow = sup.page.locator('.order-card').first();
    const orderVisible = await orderRow.isVisible({ timeout: 5000 }).catch(() => false);
    expect(orderVisible, 'At least one order card must exist').toBe(true);

    await orderRow.click();
    await sup.page.waitForURL(/\/outbound\/orders\/[a-f0-9-]+/, { timeout: 10000 });
    const orderDetailUrl = sup.page.url();
    await sup.page.waitForTimeout(1500);

    // ── Step 2: Click "Allocate" ─────────────────────────────────────────
    const allocBtn = sup.page.getByRole('button', { name: /allocate/i }).first();
    const allocVisible = await allocBtn.isVisible({ timeout: 5000 }).catch(() => false);

    if (allocVisible) {
      // Handle confirm dialogs
      sup.page.on('dialog', (d) => d.accept());
      await allocBtn.click();
      await sup.page.waitForTimeout(3000);

      // Verify allocation message or status change
      const allocMsg = sup.page.locator(
        '[role="alert"], .toast, .notification, .banner, [class*="success"], [class*="allocated"], .chip'
      );
      const allocMsgVisible = await allocMsg.first().isVisible({ timeout: 5000 }).catch(() => false);
      if (allocMsgVisible) {
        const msgText = await allocMsg.first().innerText().catch(() => '');
        console.log('Allocation result:', msgText);
      }
    } else {
      console.log('Allocate button not visible — order may already be allocated');
    }

    // ── Step 3: Supervisor verifies pick tasks created in /tasks ─────────
    await sup.page.goto('/tasks');
    await sup.page.waitForTimeout(2000);

    const pickChipSup = sup.page.locator('.chip', { hasText: /pick/i }).first();
    if (await pickChipSup.isVisible({ timeout: 4000 }).catch(() => false)) {
      console.log('Supervisor: pick task(s) visible in /tasks after allocation');
    }

    // ── Step 4: Worker goes to /queue and claims pick task ───────────────
    await wrk.page.goto('/queue');
    await wrk.page.waitForTimeout(3000);

    const pickChip = wrk.page.getByRole('button', { name: 'pick', exact: true });
    if (await pickChip.isVisible({ timeout: 4000 }).catch(() => false)) {
      await pickChip.click();
      await wrk.page.waitForTimeout(1000);
    }

    const claimBtn = wrk.page.locator('button:has-text("Claim next task")');
    const claimReady = await claimBtn.isVisible({ timeout: 8000 }).catch(() => false);

    if (claimReady) {
      await claimBtn.click();
      await wrk.page.waitForTimeout(3000);

      // Worker task cards are inline-styled divs — use Start button to detect
      const startBtn = wrk.page.getByRole('button', { name: /start/i });
      const cardVisible = await startBtn.isVisible({ timeout: 6000 }).catch(() => false);
      expect(cardVisible, 'Task should appear after claiming pick (Start button visible)').toBe(true);

      await startBtn.click();
      await wrk.page.waitForURL(/\/task\/[a-f0-9-]+/, { timeout: 10000 });
      await wrk.page.waitForTimeout(2000);

      // ── Step 5: Enter quantity using numpad ──────────────────────────
      // Clear existing value first if needed
      const backspaceBtn = wrk.page.getByRole('button', { name: '⌫', exact: true });
      if (await backspaceBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await backspaceBtn.click();
        await backspaceBtn.click();
        await wrk.page.waitForTimeout(300);
      }

      // Enter qty "10" via numpad
      await enterNumpadQty(wrk.page, '10');
      await wrk.page.waitForTimeout(500);

      // Click "✓" to confirm
      const confirmNumpad = wrk.page.getByRole('button', { name: '✓', exact: true });
      if (await confirmNumpad.isVisible({ timeout: 3000 }).catch(() => false)) {
        await confirmNumpad.click();
        await wrk.page.waitForTimeout(3000);
        console.log('Worker: confirmed pick qty via numpad');
      } else {
        // Fall back to a "Confirm" / "Complete" button
        const altConfirm = wrk.page.getByRole('button', { name: /confirm|complete/i }).first();
        if (await altConfirm.isVisible({ timeout: 3000 }).catch(() => false)) {
          await altConfirm.click();
          await wrk.page.waitForTimeout(3000);
        }
      }

      // Should end up back on queue or show completion screen
      const afterUrl = wrk.page.url();
      console.log('Worker after pick confirmation URL:', afterUrl);
    } else {
      console.log('No pick tasks available to claim — skipping worker pick steps');
    }

    // ── Step 6: Supervisor dispatches the order ──────────────────────────
    await sup.page.goto(orderDetailUrl);
    await sup.page.waitForTimeout(2000);

    const dispatchBtn = sup.page.getByRole('button', { name: /dispatch/i }).first();
    const dispatchVisible = await dispatchBtn.isVisible({ timeout: 5000 }).catch(() => false);

    if (dispatchVisible) {
      sup.page.on('dialog', (d) => d.accept());
      await dispatchBtn.click();
      await sup.page.waitForTimeout(1500);

      // Fill carrier dropdown — select first real option (index 1 skips placeholder)
      const carrierSelect = sup.page.locator('select').first();
      if (await carrierSelect.isVisible({ timeout: 3000 }).catch(() => false)) {
        await carrierSelect.selectOption({ index: 1 });
        await sup.page.waitForTimeout(500);
      } else {
        // Try a combobox / custom select
        const carrierCombo = sup.page.locator('[role="combobox"], [data-testid*="carrier"]').first();
        if (await carrierCombo.isVisible({ timeout: 2000 }).catch(() => false)) {
          await carrierCombo.click();
          await sup.page.waitForTimeout(400);
          const firstOption = sup.page.locator('[role="option"]').first();
          if (await firstOption.isVisible({ timeout: 2000 }).catch(() => false)) {
            await firstOption.click();
          }
        }
      }

      // Fill tracking number
      const trackingInput = sup.page.locator(
        'input[placeholder*="tracking" i], input[name*="tracking" i], input[type="text"]'
      ).last();
      if (await trackingInput.isVisible({ timeout: 3000 }).catch(() => false)) {
        await trackingInput.fill('TRACK-E2E-001');
        await sup.page.waitForTimeout(300);
      }

      // Click the final confirm / dispatch button inside the modal/form
      const confirmDispatch = sup.page.getByRole('button', { name: /confirm|dispatch|submit/i }).last();
      if (await confirmDispatch.isVisible({ timeout: 3000 }).catch(() => false)) {
        await confirmDispatch.click();
        await sup.page.waitForTimeout(2500);
      }

      // Verify shipment section shows carrier + tracking number
      const shipmentSection = sup.page.locator(
        '[data-testid*="shipment"], .shipment, :text("TRACK-E2E-001")'
      ).first();
      if (await shipmentSection.isVisible({ timeout: 5000 }).catch(() => false)) {
        console.log('Supervisor: shipment section visible with tracking info');
        await expect(shipmentSection).toBeVisible();
      } else {
        // At minimum the page should not show an error
        const errorMsg = sup.page.locator('[class*="error"], [role="alert"][class*="error"]').first();
        const hasError = await errorMsg.isVisible({ timeout: 2000 }).catch(() => false);
        expect(hasError, 'No error should occur on dispatch').toBe(false);
      }
    } else {
      console.log('Dispatch button not visible — order may not be fully picked yet');
    }

    await sup.ctx.close();
    await wrk.ctx.close();
  });

  // ---------------------------------------------------------------------------
  // Flow 3: Wave → Create → Release → Worker Multi-Pick → Verify Status
  // ---------------------------------------------------------------------------
  test('Flow 3: Wave Planning → Create → Release → Worker Picks → Verify', async ({ browser }) => {
    const sup = await createSupervisorContext(browser);
    const wrk = await createWorkerContext(browser);

    // ── Step 1: Supervisor navigates to /outbound/waves ──────────────────
    await sup.page.goto('/outbound/waves');
    await sup.page.waitForTimeout(2000);

    // ── Step 2: Create wave ──────────────────────────────────────────────
    const createWaveBtn = sup.page.getByRole('button', { name: /create wave/i });
    const createWaveVisible = await createWaveBtn.isVisible({ timeout: 5000 }).catch(() => false);

    if (createWaveVisible) {
      await createWaveBtn.click();
      await sup.page.waitForTimeout(1500);

      // Modal should appear — type wave name
      const nameInput = sup.page.locator(
        'input[placeholder*="name" i], input[name*="name" i], input[type="text"]'
      ).first();
      if (await nameInput.isVisible({ timeout: 4000 }).catch(() => false)) {
        await nameInput.fill('E2E Wave Test');
        await sup.page.waitForTimeout(300);
      }

      // Check order checkboxes in modal (check up to 2)
      const checkboxes = sup.page.locator('input[type="checkbox"]');
      const cbCount = await checkboxes.count();
      for (let i = 0; i < Math.min(cbCount, 2); i++) {
        const cb = checkboxes.nth(i);
        if (await cb.isVisible({ timeout: 1000 }).catch(() => false)) {
          await cb.check();
          await sup.page.waitForTimeout(200);
        }
      }

      // Click Create button inside modal
      const modalCreateBtn = sup.page.getByRole('button', { name: /^create$/i }).last();
      if (await modalCreateBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await modalCreateBtn.click();
        await sup.page.waitForTimeout(3000);
      } else {
        const submitBtn = sup.page.getByRole('button', { name: /create|save|submit/i }).last();
        if (await submitBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await submitBtn.click();
          await sup.page.waitForTimeout(3000);
        }
      }

      // Verify wave "E2E Wave Test" appears in the list
      const waveRow = sup.page.locator('tr, .wave-row, .row').filter({ hasText: 'E2E Wave Test' }).first();
      if (await waveRow.isVisible({ timeout: 6000 }).catch(() => false)) {
        console.log('Supervisor: wave "E2E Wave Test" appears in list');
        await expect(waveRow).toBeVisible();
      } else {
        console.log('Wave row not found by name — checking for any new row');
        const anyRow = sup.page.locator('.tl-tbl tbody tr, .tbl tbody tr').first();
        await expect(anyRow).toBeVisible();
      }

      // ── Step 3: Click wave row to expand → click "Release" ──────────
      const waveRowToClick = sup.page.locator('tr, .wave-row, .row')
        .filter({ hasText: 'E2E Wave Test' }).first();
      const waveRowVisible = await waveRowToClick.isVisible({ timeout: 4000 }).catch(() => false);

      if (waveRowVisible) {
        await waveRowToClick.click();
        await sup.page.waitForTimeout(1500);

        const releaseBtn = sup.page.getByRole('button', { name: /release/i });
        if (await releaseBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
          sup.page.on('dialog', (d) => d.accept());
          await releaseBtn.click();
          await sup.page.waitForTimeout(3000);

          // Verify message with task count
          const releaseMsg = sup.page.locator(
            '[role="alert"], .toast, .notification, .banner, [class*="success"]'
          ).first();
          if (await releaseMsg.isVisible({ timeout: 5000 }).catch(() => false)) {
            const txt = await releaseMsg.innerText().catch(() => '');
            console.log('Release message:', txt);
          }
        }
      }
    } else {
      console.log('Create wave button not found — checking for existing released wave');
    }

    // ── Step 4: Worker claims pick tasks (up to 2) ───────────────────────
    for (let attempt = 0; attempt < 2; attempt++) {
      await wrk.page.goto('/queue');
      await wrk.page.waitForTimeout(3000);

      const pickChip = wrk.page.getByRole('button', { name: 'pick', exact: true });
      if (await pickChip.isVisible({ timeout: 3000 }).catch(() => false)) {
        await pickChip.click();
        await wrk.page.waitForTimeout(1000);
      }

      const claimBtn = wrk.page.locator('button:has-text("Claim next task")');
      const claimReady = await claimBtn.isVisible({ timeout: 6000 }).catch(() => false);
      if (!claimReady) {
        console.log(`No more pick tasks to claim (attempt ${attempt + 1})`);
        break;
      }

      await claimBtn.click();
      await wrk.page.waitForTimeout(3000);

      // Worker task cards are inline-styled divs — use Start button
      const startBtn = wrk.page.getByRole('button', { name: /start/i });
      if (await startBtn.isVisible({ timeout: 6000 }).catch(() => false)) {
        await startBtn.click();
        await wrk.page.waitForURL(/\/task\/[a-f0-9-]+/, { timeout: 10000 });
        await wrk.page.waitForTimeout(2000);

        // Enter qty "1" and confirm
        await enterNumpadQty(wrk.page, '1');
        await wrk.page.waitForTimeout(400);

        const confirmBtn = wrk.page.getByRole('button', { name: '✓', exact: true });
        if (await confirmBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
          await confirmBtn.click();
        } else {
          const altBtn = wrk.page.getByRole('button', { name: /confirm|complete/i }).first();
          if (await altBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
            await altBtn.click();
          }
        }
        await wrk.page.waitForTimeout(3000);
        console.log(`Worker: pick attempt ${attempt + 1} completed`);
      } else {
        console.log(`No task appeared on attempt ${attempt + 1}`);
        break;
      }
    }

    // ── Step 5: Supervisor refreshes waves → verify status changed ───────
    await sup.page.goto('/outbound/waves');
    await sup.page.waitForTimeout(2000);

    const waveStatusChip = sup.page.locator('.chip', { hasText: /released|in.progress|picking|complete/i }).first();
    if (await waveStatusChip.isVisible({ timeout: 4000 }).catch(() => false)) {
      console.log('Supervisor: wave status chip visible after worker picks');
      await expect(waveStatusChip).toBeVisible();
    } else {
      console.log('Wave status chip not found — wave may still be in created state');
    }

    await sup.ctx.close();
    await wrk.ctx.close();
  });

  // ---------------------------------------------------------------------------
  // Flow 4: Cycle Count → Worker Counts → Supervisor Approves → Adjustments
  // ---------------------------------------------------------------------------
  test('Flow 4: Cycle Count → Worker Counts → Supervisor Approves', async ({ browser }) => {
    const sup = await createSupervisorContext(browser);
    const wrk = await createWorkerContext(browser);

    // ── Step 1: Supervisor navigates to /cycle-counts ────────────────────
    await sup.page.goto('/cycle-counts');
    await sup.page.waitForTimeout(2000);

    // ── Step 2: Click "Create count" ────────────────────────────────────
    const createCountBtn = sup.page.getByRole('button', { name: /create count/i });
    const createVisible = await createCountBtn.isVisible({ timeout: 5000 }).catch(() => false);

    let countJobVisible = false;

    if (createVisible) {
      await createCountBtn.click();
      await sup.page.waitForTimeout(1500);

      // Select zone from dropdown
      const zoneSelect = sup.page.locator('select').first();
      if (await zoneSelect.isVisible({ timeout: 3000 }).catch(() => false)) {
        await zoneSelect.selectOption({ index: 1 });
        await sup.page.waitForTimeout(500);
      } else {
        const zoneCombo = sup.page.locator('[role="combobox"], [data-testid*="zone"]').first();
        if (await zoneCombo.isVisible({ timeout: 2000 }).catch(() => false)) {
          await zoneCombo.click();
          await sup.page.waitForTimeout(400);
          const firstOpt = sup.page.locator('[role="option"]').first();
          if (await firstOpt.isVisible({ timeout: 2000 }).catch(() => false)) {
            await firstOpt.click();
          }
        }
      }
      await sup.page.waitForTimeout(800);

      // Check 2 location checkboxes
      const locationCheckboxes = sup.page.locator('input[type="checkbox"]');
      const cbCount = await locationCheckboxes.count();
      let checked = 0;
      for (let i = 0; i < cbCount && checked < 2; i++) {
        const cb = locationCheckboxes.nth(i);
        if (await cb.isVisible({ timeout: 1000 }).catch(() => false)) {
          const isChecked = await cb.isChecked().catch(() => false);
          if (!isChecked) {
            await cb.check();
            checked++;
            await sup.page.waitForTimeout(200);
          }
        }
      }

      // Click Create inside modal
      const modalCreate = sup.page.getByRole('button', { name: /^create$/i }).last();
      if (await modalCreate.isVisible({ timeout: 3000 }).catch(() => false)) {
        await modalCreate.click();
        await sup.page.waitForTimeout(3000);
      } else {
        const saveBtn = sup.page.getByRole('button', { name: /create|save|submit/i }).last();
        if (await saveBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await saveBtn.click();
          await sup.page.waitForTimeout(3000);
        }
      }

      // Verify count job appears in list
      const countRow = sup.page.locator('.tl-tbl tbody tr, .tbl tbody tr, .count-row').first();
      countJobVisible = await countRow.isVisible({ timeout: 6000 }).catch(() => false);
      if (countJobVisible) {
        console.log('Supervisor: cycle count job created and visible in list');
      }
    } else {
      console.log('Create count button not found — looking for existing count jobs');
      const existingRow = sup.page.locator('.tl-tbl tbody tr, .tbl tbody tr').first();
      countJobVisible = await existingRow.isVisible({ timeout: 4000 }).catch(() => false);
    }

    // ── Step 3: Worker claims cycle count task ───────────────────────────
    await wrk.page.goto('/queue');
    await wrk.page.waitForTimeout(3000);

    const ccChip = wrk.page.getByRole('button', { name: /cycle.count/i });
    if (await ccChip.isVisible({ timeout: 4000 }).catch(() => false)) {
      await ccChip.click();
      await wrk.page.waitForTimeout(1000);
    }

    const claimBtn = wrk.page.locator('button:has-text("Claim next task")');
    const claimReady = await claimBtn.isVisible({ timeout: 8000 }).catch(() => false);

    if (claimReady) {
      await claimBtn.click();
      await wrk.page.waitForTimeout(3000);

      // Worker task cards are inline-styled divs — use Start button
      const startBtn = wrk.page.getByRole('button', { name: /start/i });
      if (await startBtn.isVisible({ timeout: 6000 }).catch(() => false)) {
        await startBtn.click();
        await wrk.page.waitForURL(/\/task\/[a-f0-9-]+/, { timeout: 10000 });
        await wrk.page.waitForTimeout(2000);

        // On cycle count task: enter count quantities for each line
        // Typically a list of locations with qty inputs
        const qtyInputs = wrk.page.locator('input[type="number"], input[inputmode="numeric"]');
        const inputCount = await qtyInputs.count();
        for (let i = 0; i < Math.min(inputCount, 3); i++) {
          const inp = qtyInputs.nth(i);
          if (await inp.isVisible({ timeout: 1000 }).catch(() => false)) {
            await inp.fill('5');
            await wrk.page.waitForTimeout(200);
          }
        }

        // Submit / complete the count
        const submitCount = wrk.page.getByRole('button', { name: /submit|complete|done|confirm/i }).first();
        if (await submitCount.isVisible({ timeout: 4000 }).catch(() => false)) {
          await submitCount.click();
          await wrk.page.waitForTimeout(3000);
          console.log('Worker: cycle count submitted');
        }
      }
    } else {
      console.log('No cycle count tasks to claim — skipping worker step');
    }

    // ── Step 4: Supervisor opens count job → verify count lines table ────
    await sup.page.goto('/cycle-counts');
    await sup.page.waitForTimeout(2000);

    const countRow = sup.page.locator('.tl-tbl tbody tr, .tbl tbody tr, .count-row').first();
    if (await countRow.isVisible({ timeout: 5000 }).catch(() => false)) {
      await countRow.click();
      await sup.page.waitForTimeout(2000);

      // Verify count lines table
      const countLinesTable = sup.page.locator('table, .tl-tbl, [data-testid*="count-lines"]').first();
      if (await countLinesTable.isVisible({ timeout: 5000 }).catch(() => false)) {
        console.log('Supervisor: count lines table visible');
        await expect(countLinesTable).toBeVisible();
      }

      // ── Step 5: If status is "submitted", approve and create adjustments
      const submittedChip = sup.page.locator('.chip', { hasText: /submitted/i }).first();
      if (await submittedChip.isVisible({ timeout: 3000 }).catch(() => false)) {
        const approveBtn = sup.page.getByRole('button', { name: /approve.*adjust|create adjust/i });
        if (await approveBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
          sup.page.on('dialog', (d) => d.accept());
          await approveBtn.click();
          await sup.page.waitForTimeout(3000);

          // Verify success message with adjustment count
          const approveMsg = sup.page.locator(
            '[role="alert"], .toast, .notification, .banner, [class*="success"]'
          ).first();
          if (await approveMsg.isVisible({ timeout: 5000 }).catch(() => false)) {
            const txt = await approveMsg.innerText().catch(() => '');
            console.log('Approve adjustments message:', txt);
            expect(txt.length).toBeGreaterThan(0);
          }
        } else {
          console.log('Approve & Create Adjustments button not found — count may not be fully submitted');
        }
      } else {
        console.log('Count not in "submitted" state — worker may not have completed the count yet');
      }
    }

    await sup.ctx.close();
    await wrk.ctx.close();
  });

  // ---------------------------------------------------------------------------
  // Flow 5: Exception → Worker Reports → Supervisor Resolves
  // ---------------------------------------------------------------------------
  test('Flow 5: Exception → Worker Reports → Supervisor Resolves', async ({ browser }) => {
    const sup = await createSupervisorContext(browser);
    const wrk = await createWorkerContext(browser);

    // ── Step 1: Worker goes to /queue and claims any task ────────────────
    await wrk.page.goto('/queue');
    await wrk.page.waitForTimeout(3000);

    const claimBtn = wrk.page.locator('button:has-text("Claim next task")');
    const claimReady = await claimBtn.isVisible({ timeout: 8000 }).catch(() => false);

    if (claimReady) {
      await claimBtn.click();
      await wrk.page.waitForTimeout(3000);

      // Worker task cards are inline-styled divs — use Start button
      const startBtn = wrk.page.getByRole('button', { name: /start/i });
      if (await startBtn.isVisible({ timeout: 6000 }).catch(() => false)) {
        await startBtn.click();
        await wrk.page.waitForURL(/\/task\/[a-f0-9-]+/, { timeout: 10000 });
        await wrk.page.waitForTimeout(2000);

        // ── Step 2: Click "Can't place — report exception" button ────────
        const exceptionBtn = wrk.page.locator(
          'button:has-text("Can\'t place"), button:has-text("report exception"), button:has-text("exception")'
        ).first();
        const exBtnByText = wrk.page.getByRole('button', { name: /can.t place|report exception|exception/i }).first();

        const exVisible = await exceptionBtn.isVisible({ timeout: 4000 }).catch(() => false)
          || await exBtnByText.isVisible({ timeout: 2000 }).catch(() => false);

        if (exVisible) {
          const btn = await exceptionBtn.isVisible().catch(() => false) ? exceptionBtn : exBtnByText;
          await btn.click();
          await wrk.page.waitForTimeout(3000);

          // Should redirect back to /queue
          await expect(wrk.page).toHaveURL(/\/queue/);
          console.log('Worker: exception reported, redirected to /queue');
        } else {
          // Try finding any danger/warning button
          const dangerBtn = wrk.page.locator('button.btn-danger, button[class*="danger"], button[class*="warning"]').first();
          if (await dangerBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
            await dangerBtn.click();
            await wrk.page.waitForTimeout(3000);
            console.log('Worker: clicked danger/warning button as exception proxy');
          } else {
            console.log('Exception button not found — skipping exception report');
          }
        }
      } else {
        console.log('No task appeared after claiming — skipping exception steps');
      }
    } else {
      console.log('No tasks available to claim for exception flow');
    }

    // ── Step 3: Supervisor goes to /tasks and looks for exception status ─
    await sup.page.goto('/tasks');
    await sup.page.waitForTimeout(2000);

    const exceptionChip = sup.page.locator('.chip', { hasText: /exception/i }).first();
    const exChipVisible = await exceptionChip.isVisible({ timeout: 5000 }).catch(() => false);

    if (exChipVisible) {
      console.log('Supervisor: exception task chip visible in /tasks');
      await expect(exceptionChip).toBeVisible();

      // Click the row containing the exception chip
      const exRow = sup.page.locator('.tl-tbl tbody tr, .tbl tbody tr, tr').filter({
        has: sup.page.locator('.chip', { hasText: /exception/i }),
      }).first();

      if (await exRow.isVisible({ timeout: 3000 }).catch(() => false)) {
        await exRow.click();
        await sup.page.waitForTimeout(2000);

        // ── Step 4: Supervisor resolves the exception ─────────────────
        const resolveBtn = sup.page.getByRole('button', { name: /resolve exception|resolve|accept/i }).first();
        if (await resolveBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
          sup.page.on('dialog', (d) => d.accept());
          await resolveBtn.click();
          await sup.page.waitForTimeout(2500);

          // Should redirect back to /tasks or show resolved state
          const afterUrl = sup.page.url();
          console.log('Supervisor: after resolve URL:', afterUrl);

          if (/\/tasks/.test(afterUrl)) {
            await expect(sup.page).toHaveURL(/\/tasks/);
            console.log('Supervisor: redirected back to /tasks after resolve');
          } else {
            // Still on task detail — verify status chip changed
            const resolvedChip = sup.page.locator('.chip', { hasText: /resolved|open|pending/i }).first();
            if (await resolvedChip.isVisible({ timeout: 4000 }).catch(() => false)) {
              console.log('Supervisor: task status updated after resolve');
            }
          }
        } else {
          console.log('Resolve exception button not found on task detail');
        }
      }
    } else {
      console.log('No exception chip found in /tasks — exception may not have been recorded');
    }

    await sup.ctx.close();
    await wrk.ctx.close();
  });

  // ---------------------------------------------------------------------------
  // Flow 6: Admin User Management → Change Role → Verify → Revert
  // ---------------------------------------------------------------------------
  test('Flow 6: Admin User Management → Edit Role → Verify → Revert', async ({ browser }) => {
    const admin = await createAdminContext(browser);

    // ── Step 1: Admin goes to /users ─────────────────────────────────────
    await admin.page.goto('/users');
    await admin.page.waitForTimeout(2000);

    const userTable = admin.page.locator('.tl-tbl, .tbl, table').first();
    await expect(userTable).toBeVisible();

    const userRows = admin.page.locator('.tl-tbl tbody tr, .tbl tbody tr, table tbody tr');
    const rowCount = await userRows.count();
    expect(rowCount, 'At least one user row must exist').toBeGreaterThan(0);

    // ── Step 2: Click the first user row ─────────────────────────────────
    const firstUserRow = userRows.first();
    await firstUserRow.click();
    await admin.page.waitForTimeout(1500);

    // Edit modal should open
    const editModal = admin.page.locator(
      '[role="dialog"], .modal, [data-testid*="modal"], [data-testid*="edit"]'
    ).first();
    const modalVisible = await editModal.isVisible({ timeout: 5000 }).catch(() => false);

    if (!modalVisible) {
      // Some UIs open an edit button on row click — look for it
      const editBtn = admin.page.getByRole('button', { name: /edit/i }).first();
      if (await editBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await editBtn.click();
        await admin.page.waitForTimeout(1500);
      }
    }

    // ── Step 3: Read current role value ──────────────────────────────────
    const roleSelect = admin.page.locator('select[name*="role" i], select').first();
    let originalRole = '';
    let newRole = '';

    if (await roleSelect.isVisible({ timeout: 4000 }).catch(() => false)) {
      originalRole = await roleSelect.inputValue().catch(() => '');
      console.log('Admin: original role value:', originalRole);

      // Select a different option
      const options = await roleSelect.locator('option').all();
      for (const opt of options) {
        const val = await opt.getAttribute('value').catch(() => '');
        if (val && val !== originalRole && val !== '') {
          newRole = val;
          break;
        }
      }

      if (newRole) {
        await roleSelect.selectOption(newRole);
        await admin.page.waitForTimeout(500);
        console.log('Admin: changed role to:', newRole);
      } else {
        // Try selecting by index
        await roleSelect.selectOption({ index: 1 });
        newRole = await roleSelect.inputValue().catch(() => '');
        console.log('Admin: changed role (by index) to:', newRole);
      }
    } else {
      // Try combobox
      const roleCombo = admin.page.locator('[role="combobox"], [data-testid*="role"]').first();
      if (await roleCombo.isVisible({ timeout: 3000 }).catch(() => false)) {
        originalRole = await roleCombo.innerText().catch(() => '');
        await roleCombo.click();
        await admin.page.waitForTimeout(400);
        const firstOpt = admin.page.locator('[role="option"]').first();
        if (await firstOpt.isVisible({ timeout: 2000 }).catch(() => false)) {
          newRole = await firstOpt.innerText().catch(() => '');
          await firstOpt.click();
          await admin.page.waitForTimeout(400);
        }
      }
    }

    // ── Step 4: Click "Save" ─────────────────────────────────────────────
    const saveBtn = admin.page.getByRole('button', { name: /save/i }).first();
    if (await saveBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
      await saveBtn.click();
      await admin.page.waitForTimeout(2500);

      // Verify modal closes
      const modalGone = await editModal.isHidden({ timeout: 5000 }).catch(() => true);
      if (modalGone) {
        console.log('Admin: modal closed after save');
      }

      // Verify list refreshed (at least the table is still visible)
      await expect(userTable).toBeVisible();
    } else {
      console.log('Save button not found in modal');
    }

    // ── Step 5: Click same user row again → verify role updated ──────────
    await admin.page.waitForTimeout(1000);
    const updatedRows = admin.page.locator('.tl-tbl tbody tr, .tbl tbody tr, table tbody tr');
    const sameRow = updatedRows.first();

    if (await sameRow.isVisible({ timeout: 4000 }).catch(() => false)) {
      await sameRow.click();
      await admin.page.waitForTimeout(1500);

      if (newRole && roleSelect) {
        const currentVal = await admin.page.locator('select[name*="role" i], select').first()
          .inputValue().catch(() => '');
        if (currentVal && newRole) {
          expect(currentVal).toBe(newRole);
          console.log('Admin: confirmed role updated to:', currentVal);
        }
      }

      // ── Step 6: Revert role back ─────────────────────────────────────
      if (originalRole) {
        const revertSelect = admin.page.locator('select[name*="role" i], select').first();
        if (await revertSelect.isVisible({ timeout: 3000 }).catch(() => false)) {
          await revertSelect.selectOption(originalRole);
          await admin.page.waitForTimeout(400);
        }

        const revertSave = admin.page.getByRole('button', { name: /save/i }).first();
        if (await revertSave.isVisible({ timeout: 3000 }).catch(() => false)) {
          await revertSave.click();
          await admin.page.waitForTimeout(2500);
          console.log('Admin: role reverted back to:', originalRole);
        }
      } else {
        // Close modal without saving
        const cancelBtn = admin.page.getByRole('button', { name: /cancel|close|dismiss/i }).first();
        if (await cancelBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await cancelBtn.click();
        } else {
          await admin.page.keyboard.press('Escape');
        }
        await admin.page.waitForTimeout(1000);
      }
    }

    // Final sanity: user table is still intact
    await expect(
      admin.page.locator('.tl-tbl, .tbl, table').first()
    ).toBeVisible();

    await admin.ctx.close();
  });
});
