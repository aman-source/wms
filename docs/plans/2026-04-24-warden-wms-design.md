# Warden WMS — Build Design
Date: 2026-04-24

## Decisions

| Item | Choice |
|---|---|
| Code root | `WMS/warden/` |
| Auth | Roll-own JWT (HS256), `tenant_id` + `role` claims |
| Deployment | Local Docker Compose only (Phase 0–9) |
| Workflow | Plan doc + TodoWrite per phase, phase-gated |
| UI source | `WMS/handoff/` JSX files — port directly, zero redesign |
| Phases | All 9, planned upfront, one session per phase |

## Non-negotiable invariants (from spec)

1. Every state-changing endpoint accepts `client_uuid` — idempotent from day one.
2. Only `inventory` service writes to `inventory` and `inventory_transactions`. No exceptions.
3. All tenant-scoped queries rely on Postgres RLS (`current_setting('app.tenant_id')`), not app-level WHERE.
4. `inventory_transactions` is append-only. DB rules prevent UPDATE and DELETE.
5. `claim_next_task` uses `SELECT FOR UPDATE SKIP LOCKED` — two workers never get same task.

## Repo layout

```
WMS/warden/
├── backend/
│   ├── app/
│   │   ├── core/             # config, DB session, auth, tenant middleware
│   │   ├── master_data/      # tenants, users, warehouses, locations, SKUs
│   │   ├── inventory/        # ONLY writer to inventory tables
│   │   ├── tasks/            # task engine: create, claim, complete, exception
│   │   ├── inbound/          # POs, ASNs, receiving, putaway
│   │   ├── outbound/         # orders, allocation worker, pick/pack/ship
│   │   ├── returns/          # RMAs, inspection
│   │   ├── integration/      # ERP webhooks in, ERP client out
│   │   ├── reports/          # read-only aggregations
│   │   └── realtime/         # SSE endpoints
│   ├── alembic/
│   ├── tests/
│   └── pyproject.toml
├── frontend/
│   ├── app/
│   │   ├── (supervisor)/     # desktop layout — from handoff/supervisor/*.jsx
│   │   └── (worker)/         # mobile PWA — from handoff/worker/worker-screens.jsx
│   ├── components/
│   │   ├── ui/               # tokens.css primitives as React components
│   │   ├── supervisor/       # ported from handoff/supervisor/
│   │   └── worker/           # ported from handoff/worker/
│   ├── lib/
│   └── package.json
├── infra/
│   └── docker-compose.yml    # postgres, redis, backend, frontend, arq-worker
└── docs/plans/               # this file + phase plans
```

## Frontend porting rules

- `handoff/tokens.css` → `frontend/app/globals.css` (merged with Tailwind base)
- `handoff/supervisor/shell.jsx` → `frontend/components/supervisor/Shell.tsx` (SupervisorShell)
- `handoff/supervisor/*.jsx` → `frontend/components/supervisor/*.tsx` (one file per screen)
- `handoff/worker/worker-screens.jsx` → `frontend/components/worker/*.tsx` (split by screen)
- `handoff/ios-frame.jsx` → `frontend/components/worker/IOSFrame.tsx`
- `handoff/design-canvas.jsx` → not ported (design tool only)
- All inline styles preserved exactly — no Tailwind conversion, no redesign
- Wire to real API endpoints, replace mock data with hooks/fetchers

## Execution model

### Per-phase loop
```
Session open
  → TodoWrite: mark phase in_progress
  → Skill: superpowers:test-driven-development
  → Skill: superpowers:dispatching-parallel-agents (where subtasks independent)
  → Implement
  → Skill: superpowers:verification-before-completion (done-when gate MUST pass)
  → Skill: superpowers:requesting-code-review
  → TodoWrite: mark phase completed
Session close — human reviews before next phase
```

### Phase 2 exception
No parallel agents. Ledger invariant + concurrent claim = single-agent sequential.
Must pass: 100 concurrent task completions test + ledger-map consistency check.

### Skills used

| Skill | When |
|---|---|
| `superpowers:test-driven-development` | Every phase, before code |
| `superpowers:dispatching-parallel-agents` | Phases 0,1,3,4,5,6,7,8 |
| `superpowers:verification-before-completion` | Every phase gate |
| `superpowers:requesting-code-review` | Every phase |
| `superpowers:systematic-debugging` | Any test failure |
| `superpowers:subagent-driven-development` | In-session parallel execution |

### Custom skill
`wms:phase-gate` — written before Phase 0 execution. Enforces:
- Done-when criteria checklist per phase
- Phase 2: runs concurrent-completion test + ledger consistency assertion
- Blocks phase close if any criterion fails

## Stack (exact, per spec)

- Backend: Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic, Pydantic v2
- DB: PostgreSQL 16 + RLS
- Cache/Queue: Redis 7 + ARQ
- Frontend: Next.js 15 App Router, TypeScript, Tailwind, shadcn/ui
- Auth: Roll-own JWT (HS256), Clerk/Auth0 skipped
- Real-time: SSE (supervisor), polling 5s (worker)
- Worker PWA: IndexedDB offline queue, background sync

## Phase plan (all 9)

### Phase 0 — Setup (1 day)
Scaffold repo, Docker Compose (postgres + redis + backend + frontend + arq-worker),
CI (ruff + eslint + mypy + tsc + pytest), pydantic-settings, Alembic initialized.
**Done when:** `docker compose up` green, smoke endpoint 200.
**Parallel:** backend-scaffold ‖ frontend-scaffold ‖ docker-infra

### Phase 1 — Foundation (2–3 days)
JWT auth (roll-own HS256), tenant middleware (`SET LOCAL app.tenant_id`),
master data CRUD (tenants/users/warehouses/locations/SKUs), RLS policies from schema,
minimal admin UI seed screen.
**Done when:** login works, master data CRUD works, cross-tenant read blocked by RLS.
**Parallel:** auth+middleware ‖ master-data-CRUD ‖ RLS-tests

### Phase 2 — Core ledger + task engine (3–4 days) — LOAD-BEARING
inventory + inventory_transactions tables, inventory service (only writer),
full task lifecycle (created→assigned→in_progress→completed→closed+cancelled),
`claim_next_task` (SELECT FOR UPDATE SKIP LOCKED), `complete_task` idempotent via client_uuid.
**Done when:** ALL pass — state transitions, idempotent completion, concurrent claim no-duplicate,
UPDATE on inventory_transactions fails, 100-concurrent-completion ledger-consistency test.
**Sequential only — no parallel agents.**

### Phase 3 — Inbound (2–3 days)
PO + PO-line endpoints, ASN endpoints, receiving endpoint (scan payload → receiving rows → putaway tasks),
putaway suggestion logic (capacity + SKU type + FIFO), putaway completion (staging → final bin).
**Done when:** PO→ASN→receive→putaway E2E via API, stock visible at correct bin.
**Parallel:** inbound-api ‖ putaway-logic ‖ inbound-tests

### Phase 4 — Outbound (4–5 days)
Sales order endpoints, allocation ARQ worker (FIFO, available→reserved, generate pick tasks, SSE),
pick completion (reserved→picked), pack screen (items→carton, weight, picked→packed),
ship endpoint (packed→shipped, shipments row), exception flows (short pick, damaged, wrong scan).
**Done when:** order→allocate→pick→pack→ship E2E, mock ERP gets confirmation, ledger correct.
**Parallel:** allocation-worker ‖ pick-pack-ship ‖ exception-flows

### Phase 5 — UI (3–4 days)
Port all handoff JSX to Next.js components. Wire to real API.
Supervisor: dashboard (SSE live), tasks, inventory, order-detail, receiving-detail, exceptions, master-data, login.
Worker PWA: login, queue, putaway, pick, pack, ship, exception, success screens.
**Done when:** Priya sees live task updates while Ravi completes pick in <10s E2E.
**Parallel:** supervisor-screens ‖ worker-pwa ‖ sse-wiring

### Phase 6 — ERP integration (2–3 days)
Inbound webhooks (PO/sales-order/cancel-order, HMAC verify), outbound ARQ client
(inventory-update/shipment-confirmation/receipt-confirmation, exponential backoff, dead-letter queue),
mock ERP (FastAPI app, logs received requests).
**Done when:** ERP sends PO + sales order, system processes, mock ERP gets confirmation.
**Parallel:** inbound-webhooks ‖ outbound-client ‖ mock-erp

### Phase 7 — Returns + cycle count (2 days)
RMA endpoints (create/list/detail/receive), inspection flow (restock/scrap dispositions),
restock→putaway task, scrap→adjustment transaction, cycle count (ad-hoc, count tasks per bin, variance→adjustment).
**Parallel:** rma-flow ‖ cycle-count

### Phase 8 — Offline PWA (2–3 days)
IndexedDB queue with client UUIDs, Background Sync API, service worker retry (exponential backoff),
conflict UI ("re-pick required"), manual sync trigger.
**Done when:** two workers offline pick same bin, first sync wins, second gets re-pick task.

### Phase 9 — Hardening (ongoing)
Load test (200 concurrent workers, 10k orders/day), OpenTelemetry tracing + metrics,
Postgres WAL archiving to S3, restore drill, security review
(SQL injection, auth bypass, tenant leakage, idempotency replay, webhook forgery), rate limiting per tenant.
