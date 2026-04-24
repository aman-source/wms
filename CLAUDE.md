# Warden WMS — Claude Context

## What this is
Multi-tenant Warehouse Management System. FastAPI backend + Next.js frontend + PostgreSQL + Redis.
Product name: Warden. Two users: supervisor (desktop) and worker (mobile PWA).

## Always read first
- `../00_README.md` — invariants, known gaps
- `../01_ARCHITECTURE.md` — stack, layers, task engine
- `../02_SCHEMA.sql` — full PostgreSQL DDL
- `../03_API.md` — all endpoint signatures
- `../04_BUILD_ORDER.md` — phase done-when criteria
- `docs/plans/2026-04-24-warden-wms-implementation.md` — full implementation plan

## UI source (DO NOT redesign)
- `../handoff/tokens.css` — design tokens, port to globals.css
- `../handoff/supervisor/*.jsx` — supervisor screens, port to frontend/components/supervisor/
- `../handoff/worker/worker-screens.jsx` — worker screens, port to frontend/components/worker/
- `../handoff/ios-frame.jsx` — iOS device frame for worker screens
- Inline styles preserved exactly. Zero redesign.

## Non-negotiable invariants
1. Every state-changing endpoint accepts `client_uuid` — idempotent from day one
2. Only `app/inventory/service.py::InventoryService` writes to `inventory` or `inventory_transactions`
3. All tenant queries rely on Postgres RLS — `SET LOCAL app.tenant_id` at request start
4. `inventory_transactions` append-only — DB RULE blocks UPDATE/DELETE
5. `claim_next_task` uses `SELECT FOR UPDATE SKIP LOCKED`

## Phase 2 rule
NO parallel agents in Phase 2. Sequential only. Do not proceed to Phase 3 until all done-when tests pass.

## Skills to use every phase
- `superpowers:test-driven-development` — FIRST, before any code
- `superpowers:dispatching-parallel-agents` — for independent subtasks (not Phase 2)
- `superpowers:verification-before-completion` — LAST, before declaring phase done
- `superpowers:requesting-code-review` — after implementation complete
- `superpowers:systematic-debugging` — on any test failure

## Stack
Python 3.12 / FastAPI / SQLAlchemy 2.0 / Alembic / Pydantic v2 / PostgreSQL 16 / Redis 7 / ARQ
Next.js 15 App Router / TypeScript / Tailwind / shadcn/ui / Docker Compose
Auth: roll-own JWT HS256 — no Clerk, no Auth0

## Current phase
Check `docs/plans/PHASE_STATUS.md` to see which phase is active.
