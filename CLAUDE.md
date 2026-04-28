# Warden WMS — Claude Context

## What this is
Multi-tenant Warehouse Management System. FastAPI backend + Next.js frontend + PostgreSQL + Redis.
Product name: Warden. Two user types: supervisor (desktop) and worker (responsive PWA).

## Always read first
- `../00_README.md` — invariants, known gaps
- `../01_ARCHITECTURE.md` — stack, layers, task engine
- `../02_SCHEMA.sql` — full PostgreSQL DDL
- `../03_API.md` — all endpoint signatures
- `../04_BUILD_ORDER.md` — phase done-when criteria

## Stack
- **Backend**: Python 3.12 / FastAPI / SQLAlchemy 2.0 / Pydantic v2 / PostgreSQL 16 / Redis 7
- **Frontend**: Next.js 15 App Router / TypeScript / inline styles (design tokens in globals.css)
- **Auth**: JWT HS256, cookie `warden_token`, middleware route guards
- **Infra**: Docker Compose (postgres + redis at `infra/docker-compose.yml`)
- **E2E Tests**: Playwright (Chromium)

## Running locally
```bash
# 1. Start DB + Redis
cd infra && docker compose up -d postgres redis

# 2. Start backend (port 9102)
cd backend && python -m uvicorn app.main:app --host 0.0.0.0 --port 9102 --reload

# 3. Build + start frontend (port 3100)
cd frontend && npx next build && npx next start -p 3100

# 4. Run E2E tests
cd frontend && npm run test:e2e          # headless
cd frontend && npx playwright test --headed --workers=1  # watch live
```

## Test credentials
| Email | Password | Role |
|-------|----------|------|
| `admin@cedarfalls.co` | `warden123` | admin |
| `priya.menon@cedarfalls.co` | `warden123` | supervisor |
| `worker@cedarfalls.co` | `warden123` | user (worker) |

## Key file paths
### Backend (`backend/app/`)
- `main.py` — FastAPI app, middleware, router mounts
- `core/auth.py` — JWT decode, `get_current_user`, `require_role`
- `core/database.py` — async SQLAlchemy engine + session
- `routers/auth.py` — login, /me, account lockout
- `routers/tasks.py` — task CRUD, bulk ops, claim, complete, exception
- `routers/inventory.py` — inventory queries, tracking search, reservations
- `routers/admin.py` — audit log, business rules
- `outbound/router.py` — orders, shipments, waves, allocation, dispatch
- `inbound/router.py` — ASNs, receiving, putaway generation
- `cycle_count/router.py` — cycle count jobs, submit, approve
- `master_data/router.py` — warehouses, locations, SKUs, users CRUD
- `inventory/service.py` — ONLY place that writes inventory/transactions
- `models/` — SQLAlchemy models (master, inbound, outbound, tasks)

### Frontend (`frontend/`)
- `app/(supervisor)/` — 17 supervisor route pages
- `app/(worker)/` — 3 worker route pages (queue, task/[id], worker-login)
- `components/supervisor/` — Shell, Dashboard, Tasks, TaskDetail, Inventory, OrderDetail, WavePlanning, CycleCount, UsersZones, Settings, etc.
- `components/worker/WorkerScreens.tsx` — all worker screens (login, queue, pick, putaway, ship, pack)
- `lib/api.ts` — `apiFetch()`, token management, SWR fetcher
- `lib/AppContext.tsx` — user/warehouse context provider
- `middleware.ts` — JWT route guards, role-based redirects
- `e2e/` — Playwright E2E tests (admin, supervisor, worker, security, flows)
- `playwright.config.ts` — 6 projects: setup, admin, supervisor, worker, security, flows

## Non-negotiable invariants
1. Every state-changing endpoint accepts `client_uuid` — idempotent
2. Only `InventoryService` writes to `inventory` or `inventory_transactions`
3. Tenant queries rely on Postgres RLS — `SET LOCAL app.tenant_id`
4. `inventory_transactions` append-only — DB RULE blocks UPDATE/DELETE
5. `claim_next_task` uses `SELECT FOR UPDATE SKIP LOCKED`

## Worker screens — responsive webapp (NOT mobile-only)
- No iOS frame — removed. Uses `WPage` component (full-width, max-width 640px centered)
- Works on desktop browser AND mobile browser
- `html, body` overflow:hidden scoped to `.wms` (supervisor) only — worker pages scroll freely
- Task cards are clickable divs with `onClick` (no data-testid)
- Task type chips are buttons with lowercase text + CSS `text-transform: uppercase`

## E2E test notes
- 86 tests total: 66 pass, 7 fail (parallel DB race), 13 skip (no data)
- Auth: `e2e/auth.setup.ts` logs in via real browser, saves `.auth/*.json` storageState
- Tests DO real actions: fill forms, click buttons, submit, verify results
- Inbound list uses `.asn-card` (Link), NOT table rows
- Outbound orders list uses `.order-card` (Link), NOT table rows
- Tasks table uses `.tl-tbl`, Users table uses `.tbl`
- Settings/Shell subnav renders as `<a>` tags in `.subnav`, NOT buttons
- DO NOT change user roles in tests — corrupts auth state for parallel tests

## DB migrations (manual)
New columns/tables added after initial schema need manual ALTER:
```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ;
ALTER TABLE sales_orders ADD COLUMN IF NOT EXISTS wave_id UUID REFERENCES waves(id);
CREATE TABLE IF NOT EXISTS waves (...);
```
