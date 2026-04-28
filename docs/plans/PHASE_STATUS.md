# Phase Status

Update this file after each phase completes.

| Phase | Name | Status | Notes |
|---|---|---|---|
| 0 | Setup | **done** | smoke test pass, committed c3d17da |
| 1 | Foundation | **done** | 8 pass, 1 skipped (RLS integration — run with INTEGRATION=1 + real PG) |
| 2 | Core ledger + task engine | **done** | 26 pass, 6 skipped (INTEGRATION=1 for SKIP LOCKED + append-only RULE tests) |
| 3 | Inbound | **done** | 34 pass, 7 skipped; E2E gated on INTEGRATION=1 |
| 4 | Outbound | **done** | 41 pass, 8 skipped; E2E gated on INTEGRATION=1 |
| 5 | UI | **done** | All handoff JSX ported to TSX; 15 components + 14 pages; PWA manifest |
| 6 | ERP integration | **done** | 14 pass; HMAC verify, PO/SO/cancel hooks, outbound client retry+DLQ, mock ERP, ARQ drain task |
| 7 | Returns + cycle count | **done** | 11 pass, 1 skipped; RMA CRUD + restock/scrap disposition; cycle count tasks + variance adjustment |
| 8 | Offline PWA | **done** | SW fetch intercept + IndexedDB queue + Background Sync + exponential backoff + conflict UI |
| 9 | Hardening | **done** | 80 pass, 9 skipped; rate limit middleware, admin endpoints, OTEL tracing, Locust load tests, OTEL collector + pg-backup in docker-compose |

## Phase 5 deliverables

### Components
- `components/ui/Icon.tsx` — full SVG icon library
- `components/supervisor/Shell.tsx` — sidebar nav shell
- `components/supervisor/Dashboard.tsx`
- `components/supervisor/Tasks.tsx`
- `components/supervisor/Exceptions.tsx`
- `components/supervisor/Inventory.tsx` (`'use client'` — uses useState)
- `components/supervisor/MasterData.tsx`
- `components/supervisor/TaskDetail.tsx`
- `components/supervisor/OrderDetail.tsx`
- `components/supervisor/ReceivingDetail.tsx`
- `components/supervisor/Login.tsx`
- `components/worker/IOSFrame.tsx` — IOSDevice, IOSStatusBar, IOSGlassPill
- `components/worker/WorkerScreens.tsx` — all 8 worker screens
- `lib/api.ts` — JWT-aware fetcher + SWR helper

### Pages (App Router)
- `app/page.tsx` → redirect to `/login`
- `app/login/page.tsx` — supervisor login
- `app/(supervisor)/page.tsx` — dashboard
- `app/(supervisor)/tasks/page.tsx`
- `app/(supervisor)/tasks/[id]/page.tsx`
- `app/(supervisor)/exceptions/page.tsx`
- `app/(supervisor)/inventory/page.tsx`
- `app/(supervisor)/inbound/[asnId]/page.tsx`
- `app/(supervisor)/outbound/orders/[orderId]/page.tsx`
- `app/(supervisor)/master/page.tsx`
- `app/(worker)/login/page.tsx`
- `app/(worker)/queue/page.tsx`
- `app/(worker)/task/[id]/page.tsx`

### PWA
- `public/manifest.json` — theme #F5A623, standalone portrait

## How to start a phase

Open new Claude Code session in `WMS/warden/`. Paste this prompt (replace N):

```
Read CLAUDE.md and docs/plans/2026-04-24-warden-wms-implementation.md.
Implement PHASE N. Use superpowers:test-driven-development before writing any code.
Use superpowers:dispatching-parallel-agents for independent subtasks.
Stop at the done-when gate and use superpowers:verification-before-completion before declaring done.
Do not start Phase N+1.
```
