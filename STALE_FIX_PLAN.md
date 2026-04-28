# Warden WMS — Stale/Static Fix Plan

> Generated 2026-04-27. Track progress by marking [x] as each item is completed.

---

## BATCH 1 — Shell (global, affects every page)
**Files:** `frontend/components/supervisor/Shell.tsx`, `frontend/lib/api.ts`, `frontend/middleware.ts`

- [x] 1.1 Fetch `/auth/me` on mount → replace hardcoded "Priya Menon", "PM" avatar, "Supervisor · CF-01" (Shell.tsx:211–214)
- [x] 1.2 Fetch `/warehouses` → replace "Cedar Falls DC", "CF-01 · ZONE A/B/C/D" (Shell.tsx:188–193)
- [x] 1.3 Fetch task/exception counts → replace `badge="142"` and `badge="7"` (Shell.tsx:197–198)
- [x] 1.4 Fix subnav: add `href` or `onClick` to `SubnavItem` interface, stop `e.preventDefault()` (Shell.tsx:244–246)
- [x] 1.5 Replace `<a>` with Next.js `<Link>` in `NavItem` (Shell.tsx:33)
- [x] 1.6 Remove fake "LIVE · SSE" badge (no SSE exists) (Shell.tsx:231)
- [x] 1.7 Make search bar a `<button>` or remove ⌘K hint (Shell.tsx:232–236)
- [x] 1.8 Add 401 auto-redirect in `apiFetch` (lib/api.ts:31)
- [x] 1.9 Guard worker routes in middleware — remove unconditional passthrough (middleware.ts:9)

---

## BATCH 2 — Login
**Files:** `frontend/components/supervisor/Login.tsx`

- [x] 2.1 Empty default email: `useState('')` (Login.tsx:10)
- [x] 2.2 Wire warehouse picker with state + onClick (Login.tsx:104–114)
- [x] 2.3 Remove or fetch static stats (1,284 / 97.1% / 4) (Login.tsx:81–84)
- [x] 2.4 Remove dead "Reset password" / "Use SSO" links (Login.tsx:122–123)
- [x] 2.5 Use dynamic version string (Login.tsx:75)

---

## BATCH 3 — Dashboard (heaviest — most fake data)
**Files:** `frontend/components/supervisor/Dashboard.tsx`

- [x] 3.1 Dynamic date/time/shift header (Dashboard.tsx:147, 267)
- [x] 3.2 Derive TaskTypeRow counts from fetched tasks — group by `task_type` × `status` (Dashboard.tsx:295–302)
- [x] 3.3 Derive ZoneCard data from inventory+tasks per zone (Dashboard.tsx:312–315)
- [x] 3.4 Fetch `/tasks?status=exception` → replace hardcoded ApprovalRow data + badge "7" (Dashboard.tsx:351–359)
- [x] 3.5 Fetch inventory alerts from `/inventory` (avail=0 or low) → replace AlertRow (Dashboard.tsx:340–344)
- [x] 3.6 Fetch `/admin/audit-log?limit=10` → replace hardcoded ActivityLine feed (Dashboard.tsx:371–378)
- [x] 3.7 Remove hardcoded shipment-by-hour strip or derive from data (Dashboard.tsx:322–328)
- [x] 3.8 Wire "Resolve" / "Review" / "Approve" buttons (Dashboard.tsx:103, 122–123)
- [x] 3.9 Wire "All zones" and "Export shift" buttons or disable them (Dashboard.tsx:269–270)
- [x] 3.10 Fix "Receipts recorded" KPI — fetch from `/asns` or remove (Dashboard.tsx:278)
- [x] 3.11 Wire "Exception queue →" and "View all →" links to real routes (Dashboard.tsx:337, 352)

---

## BATCH 4 — Tasks list
**Files:** `frontend/components/supervisor/Tasks.tsx`

- [x] 4.1 Compute facet counts from `rows` array — group by type/status/zone/priority (Tasks.tsx:167–207)
- [x] 4.2 Wire facet checkboxes to filter state → filter table (Tasks.tsx:167–207)
- [x] 4.3 Hide selbar when 0 selected; add `selectedIds` state; wire checkboxes (Tasks.tsx:150–159)
- [x] 4.4 Wire selbar buttons (Reassign, Cancel selected) or disable (Tasks.tsx:155–158)
- [x] 4.5 Derive filter pills from state; wire × remove buttons (Tasks.tsx:213–218)
- [x] 4.6 Implement pagination state (page, pageSize), render real counts (Tasks.tsx:273–281)
- [x] 4.7 Fill Ref column (order ref), Assignee column, Age column (from `created_at`) (Tasks.tsx:263–266)
- [x] 4.8 Wire subnav tabs to `statusFilter` state (Tasks.tsx:73–79)
- [x] 4.9 Wire "Export CSV" and "Create task" buttons or disable (Tasks.tsx:145–146)

---

## BATCH 5 — TaskDetail
**Files:** `frontend/components/supervisor/TaskDetail.tsx`

- [x] 5.1 Replace hardcoded exception banner with real data (worker, qty, bin, note from API) (TaskDetail.tsx:130–131)
- [x] 5.2 Replace hardcoded scan log with empty state or stub endpoint note (TaskDetail.tsx:168–173)
- [x] 5.3 Replace hardcoded ledger entries with empty state (TaskDetail.tsx:182–183)
- [x] 5.4 Replace hardcoded lifecycle timeline with minimal derivation from `task.created_at` + `status` (TaskDetail.tsx:193–198)
- [x] 5.5 Replace hardcoded context panel (ORD-23029, Hardware Alley) — fetch linked order if `order_id` exists (TaskDetail.tsx:207–217)
- [x] 5.6 Replace hardcoded worker note/photo with empty state (TaskDetail.tsx:225–227)
- [x] 5.7 Wire "Reassign", "Cancel", "Resolve exception", "Decline", "Accept" buttons (TaskDetail.tsx:121–123, 133–134)

---

## BATCH 6 — Inventory
**Files:** `frontend/components/supervisor/Inventory.tsx`

- [x] 6.1 Join SKU data (fetch `/skus`, build `sku_id→{code,description}` map) for Description column (Inventory.tsx:174–175)
- [x] 6.2 Derive Track column from SKU data (Inventory.tsx:176)
- [x] 6.3 Wire search input with state + onChange (Inventory.tsx:136)
- [x] 6.4 Wire filter/sort buttons or disable them (Inventory.tsx:139–147)
- [x] 6.5 Implement BY LOCATION view — read `mode` state, render location-grouped table (Inventory.tsx:116–118)
- [x] 6.6 Wire "Export" button or disable (Inventory.tsx:119)

---

## BATCH 7 — MasterData + OrderDetail + ReceivingDetail
**Files:** `frontend/components/supervisor/MasterData.tsx`, `OrderDetail.tsx`, `ReceivingDetail.tsx`

- [x] 7.1 MasterData: wire "New SKU" to a create modal or disable (MasterData.tsx:53)
- [x] 7.2 MasterData: disable "Import CSV" / "Sync ERP" with tooltip (MasterData.tsx:51–52)
- [x] 7.3 MasterData: wire subnav tabs or note "SKUs only for now" (MasterData.tsx:39)
- [x] 7.4 OrderDetail: disable "Deallocate", "Cancel order", "Release wave" with tooltip (OrderDetail.tsx:121–123)
- [x] 7.5 OrderDetail: replace placeholder shipment panel with conditional empty state (OrderDetail.tsx:205–208)
- [x] 7.6 ReceivingDetail: disable "Print GRN", "Generate putaway" with tooltip (ReceivingDetail.tsx:111–112)
- [x] 7.7 ReceivingDetail: fix PUTAWAY PENDING badge logic (ReceivingDetail.tsx:100)

---

## BATCH 8 — Worker Pick + Queue (the 2 wired screens)
**Files:** `frontend/components/worker/WorkerScreens.tsx`, `frontend/app/(worker)/*/page.tsx`

- [x] 8.1 Fix double IOSDevice wrap — remove `<IOSDevice>` from 3 page.tsx files
- [x] 8.2 Replace `window.location.pathname` with `useParams()` in WorkerPickScreen (WorkerScreens.tsx:338)
- [x] 8.3 Show `sku_code`/`bin_code` instead of truncated UUIDs in queue cards (WorkerScreens.tsx:204, 209)
- [x] 8.4 Surface `in_progress` tasks first in queue (resume) (WorkerScreens.tsx:180)
- [x] 8.5 Wire hamburger menu → logout (WorkerScreens.tsx:193)
- [x] 8.6 Add error display on handleComplete/handleException (WorkerScreens.tsx:362, 368)
- [x] 8.7 Dynamic StepBar — track scan→qty→submit steps (WorkerScreens.tsx:401)
- [x] 8.8 Remove hardcoded "CEDAR FALLS DC · v1.4" footer (WorkerScreens.tsx:115)
- [x] 8.9 Role-based redirect after login — worker→/queue, supervisor→/dashboard (WorkerScreens.tsx:72)

---

## BATCH 9 — Worker static screens (Pack, Putaway, Ship, Exception, Success)
**Files:** `frontend/components/worker/WorkerScreens.tsx`, `frontend/app/(worker)/task/[id]/page.tsx`

- [x] 9.1 Add task_type dispatch in `/task/[id]/page.tsx` → render correct screen per type
- [x] 9.2 Wire WorkerPutawayScreen: useParams, apiFetch, complete/exception handlers (WorkerScreens.tsx:267–311)
- [x] 9.3 Wire WorkerPackScreen: fetch task lines, track scan state, seal button (WorkerScreens.tsx:460–535)
- [x] 9.4 Wire WorkerShipScreen: fetch shipment data, confirm loaded button (WorkerScreens.tsx:540–582)
- [x] 9.5 Wire WorkerExceptionScreen: selectable codes state, submit handler (WorkerScreens.tsx:608–652)
- [x] 9.6 Wire WorkerSuccessScreen: accept props, "Next task" → /queue (WorkerScreens.tsx:657–684)
- [x] 9.7 Wire all back/cancel buttons with `router.back()` (various)

---

## BATCH 10 — Missing pages + small fixes
**Files:** various

- [x] 10.1 Create `/returns` page — stub with Shell + "Coming soon" (missing route)
- [x] 10.2 Add `React` import in `(supervisor)/layout.tsx` (layout.tsx:1)
- [x] 10.3 Mount `ServiceWorkerRegistrar` in worker layout (worker layout.tsx)
- [x] 10.4 Reports: use status-color chips instead of all gray (Reports.tsx:155)
- [x] 10.5 Reports: show `${audit.length} entries` instead of hardcoded "100" (Reports.tsx:87)
- [x] 10.6 Settings: add loading boolean for warehouses empty state (Settings.tsx:82)

---

## Execution Order

**Phase 1 (foundation):** Batch 1 + Batch 10 — unblocks everything else
**Phase 2 (parallel):** Batches 2, 3, 4, 5, 6, 7 — all independent, run 6 agents
**Phase 3 (parallel):** Batches 8, 9 — worker screens, 2 agents

## Progress

| Batch | Items | Done | Status |
|-------|-------|------|--------|
| 1 — Shell | 9 | 9 | ✅ Complete |
| 2 — Login | 5 | 5 | ✅ Complete |
| 3 — Dashboard | 11 | 11 | ✅ Complete |
| 4 — Tasks | 9 | 9 | ✅ Complete |
| 5 — TaskDetail | 7 | 7 | ✅ Complete |
| 6 — Inventory | 6 | 6 | ✅ Complete |
| 7 — Master+Order+Receiving | 7 | 7 | ✅ Complete |
| 8 — Worker Pick+Queue | 9 | 9 | ✅ Complete |
| 9 — Worker static screens | 7 | 7 | ✅ Complete |
| 10 — Missing+small | 6 | 6 | ✅ Complete |
| **TOTAL** | **76** | **76** | ✅ **ALL DONE** |
