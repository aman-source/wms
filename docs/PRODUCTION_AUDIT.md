# Warden WMS — Production Audit & Bug Tracker

**Audit date:** 2026-04-27
**Auditor:** Claude Opus 4.6
**Test results:** 88 passed, 2 failed, 9 skipped
**Services:** All 6 Docker containers UP (postgres, redis, backend, frontend, worker, mock-erp)
**API routes:** 48 registered, all responding
**Frontend pages:** 14/14 render with auth

---

## LIVE BUGS (confirmed via curl — 500 errors)

### [BUG-01] CRITICAL — Allocate order crashes (outbound broken)
- **Endpoint:** `POST /orders/{id}/allocate`
- **Error:** `NotNullViolationError: null value in column "warehouse_id" of relation "tasks"`
- **Root cause:** `outbound/service.py:150-160` — pick tasks created without `warehouse_id`
- **Also missing:** `from_location_id` (workers don't know where to pick)
- **Impact:** Cannot allocate ANY order. Entire outbound flow broken.
- **Fix:** Pass `warehouse_id=order.warehouse_id` and `from_location_id=inv_row.location_id` to `engine.create_task()`
- [ ] Fixed
- [ ] Tested

### [BUG-02] CRITICAL — Claim next task crashes (worker flow broken)
- **Endpoint:** `GET /tasks/next`
- **Error:** `DataError: can't subtract offset-naive and offset-aware datetimes`
- **Root cause:** `models/tasks.py:76` uses `default=datetime.utcnow` (naive) but `engine.py:82` sets `assigned_at=datetime.now(timezone.utc)` (aware)
- **Impact:** Workers cannot claim tasks. Worker PWA completely broken.
- **Fix:** Change all `datetime.utcnow` to `datetime.now(timezone.utc)` in models, OR strip tzinfo in engine
- [ ] Fixed
- [ ] Tested

### [BUG-03] CRITICAL — Release wave crashes
- **Endpoint:** `POST /orders/{id}/release-wave`
- **Error:** Same as BUG-01 — `warehouse_id=None` on task creation
- **Root cause:** `outbound/router.py:122-131` — Task created without `warehouse_id`
- **Fix:** Pass `warehouse_id=order.warehouse_id`
- [ ] Fixed
- [ ] Tested

### [BUG-04] HIGH — Reassign task crashes
- **Endpoint:** `POST /tasks/{id}/reassign`
- **Error:** `KeyError: 'user_id'`
- **Root cause:** `routers/tasks.py:235` uses raw `dict` body, no Pydantic schema
- **Fix:** Create `ReassignRequest(BaseModel)` with `user_id: uuid.UUID`
- [ ] Fixed
- [ ] Tested

### [BUG-05] MEDIUM — Duplicate location returns 500 instead of 409
- **Endpoint:** `POST /locations`
- **Error:** `IntegrityError: duplicate key value violates unique constraint`
- **Root cause:** No exception handler for `IntegrityError` in master_data router
- **Fix:** Catch `IntegrityError`, return 409 Conflict
- [ ] Fixed
- [ ] Tested

---

## FAILING TESTS (2)

### [TEST-01] test_bug8_auth_me_returns_user_info
- **File:** `tests/test_bug_fixes.py:437`
- **Error:** `TypeError: object MagicMock can't be used in 'await' expression`
- **Root cause:** Rate-limit middleware calls DB before test mock is ready. Mock setup incomplete.
- **Fix:** Add `AsyncMock` for rate-limit middleware's DB dependency or skip middleware in test
- [ ] Fixed

### [TEST-02] test_task_status_values
- **File:** `tests/test_inventory_model.py:34`
- **Error:** `AssertionError: Extra items in left set: 'exception'`
- **Root cause:** Test outdated — doesn't include `exception` in expected `TaskStatus` enum values
- **Fix:** Add `'exception'` to expected set
- [ ] Fixed

---

## SECURITY ISSUES

### [SEC-01] CRITICAL — SQL injection in tenant context
- **File:** `backend/app/core/tenant.py:21`
- **Code:** `await db.execute(text(f"SET LOCAL app.tenant_id = '{tenant_id}'"))`
- **Fix:** Use parameterized query: `text("SET LOCAL app.tenant_id = :tid"), {"tid": str(tenant_id)}`
- [ ] Fixed

### [SEC-02] HIGH — Hardcoded secrets in config.py
- **File:** `backend/app/core/config.py:9,15`
- **Values:** `secret_key = "dev-secret-change-in-prod"`, `erp_hmac_secret = "dev-erp-secret-change-in-prod"`
- **Fix:** Remove defaults, require env vars
- [ ] Fixed

### [SEC-03] HIGH — JWT token stored in localStorage (XSS target)
- **File:** `frontend/lib/api.ts:5`
- **Fix:** Remove localStorage, use HttpOnly cookie only
- [ ] Fixed

### [SEC-04] HIGH — Cookie missing HttpOnly and Secure flags
- **File:** `frontend/lib/api.ts:10`
- **Code:** `document.cookie = 'warden_token=${token}; path=/; SameSite=Strict'`
- **Fix:** Add `HttpOnly; Secure` flags (requires server-side cookie setting)
- [ ] Fixed

### [SEC-05] HIGH — JWT has no audience claim
- **File:** `backend/app/core/security.py:9-21`
- **Fix:** Add `aud` claim to token, validate on decode
- [ ] Fixed

### [SEC-06] HIGH — No rate limiting on /auth/login
- **File:** `backend/app/middleware/rate_limit.py:60`
- **Fix:** Add per-IP rate limiting for unauthenticated endpoints
- [ ] Fixed

### [SEC-07] MEDIUM — CORS hardcoded to localhost
- **File:** `backend/app/main.py:24-28`
- **Fix:** Load CORS origins from env var, restrict methods/headers
- [ ] Fixed

### [SEC-08] MEDIUM — Docker containers run as root
- **Files:** `backend/Dockerfile`, `frontend/Dockerfile`
- **Fix:** Add `USER` directive
- [ ] Fixed

### [SEC-09] MEDIUM — No TLS/HTTPS anywhere
- **File:** `infra/docker-compose.yml`
- **Fix:** Add reverse proxy (nginx/traefik) with TLS
- [ ] Fixed

### [SEC-10] MEDIUM — Cross-tenant data leak on get_po/get_order
- **Files:** `inbound/router.py:64-67`, `outbound/router.py:66-69`
- **Fix:** Add `if po.tenant_id != current_user.tenant_id: raise 404`
- [ ] Fixed

---

## FRONTEND ISSUES

### [FE-01] HIGH — No token refresh logic
- **File:** `frontend/lib/api.ts:52-56`
- **Impact:** 401 = hard redirect, user loses unsaved work
- [ ] Fixed

### [FE-02] HIGH — Silent error swallowing (.catch(() => {})) in 15+ components
- **Files:** Dashboard, Tasks, Inventory, Inbound, Outbound, Exceptions, MasterData, etc.
- **Fix:** Add error state + error UI to each component
- [ ] Fixed

### [FE-03] HIGH — Service worker treats all 4xx as "conflict"
- **File:** `frontend/public/sw.js:236`
- **Fix:** Only treat 409/422 as conflict; handle 401 separately
- [ ] Fixed

### [FE-04] MEDIUM — window.location.href instead of useRouter()
- **Files:** Dashboard.tsx, Tasks.tsx, api.ts
- **Fix:** Use `useRouter().push()` from next/navigation
- [ ] Fixed

### [FE-05] MEDIUM — No error.tsx or not-found.tsx pages
- **Fix:** Create `app/error.tsx` and `app/not-found.tsx`
- [ ] Fixed

### [FE-06] MEDIUM — API_BASE falls back to localhost:8000 silently
- **File:** `frontend/lib/api.ts:1`
- **Fix:** Throw error if env var not set
- [ ] Fixed

### [FE-07] LOW — Skeleton Math.random() flicker
- **File:** `frontend/components/ui/Skeleton.tsx:34`
- [ ] Fixed

### [FE-08] LOW — 15+ "Coming soon" buttons in UI
- **Files:** Dashboard, Inventory, Tasks, Orders
- [ ] Fixed

---

## INFRASTRUCTURE ISSUES

### [INF-01] HIGH — Backend Dockerfile uses --reload (dev mode)
- **File:** `backend/Dockerfile:7`
- **Fix:** Remove `--reload`, add `--workers 4`
- [ ] Fixed

### [INF-02] HIGH — Frontend Dockerfile uses npm run dev
- **File:** `frontend/Dockerfile`
- **Fix:** Multi-stage build: `npm run build` then `npm start`
- [ ] Fixed

### [INF-03] HIGH — No .dockerignore files
- **Fix:** Create for backend and frontend
- [ ] Fixed

### [INF-04] HIGH — Dependencies not version-pinned
- **File:** `backend/pyproject.toml`
- **Fix:** Pin exact versions
- [ ] Fixed

### [INF-05] MEDIUM — No restart policies on Docker services
- **File:** `infra/docker-compose.yml`
- [ ] Fixed

### [INF-06] MEDIUM — No health checks on backend/frontend/worker
- **File:** `infra/docker-compose.yml`
- [ ] Fixed

### [INF-07] MEDIUM — /healthz always returns 200 (no dependency check)
- **File:** `backend/app/main.py:44-46`
- **Fix:** Check DB + Redis connectivity
- [ ] Fixed

### [INF-08] MEDIUM — No graceful shutdown handler
- **File:** `backend/app/main.py`
- **Fix:** Add lifespan context manager to close DB/Redis
- [ ] Fixed

### [INF-09] MEDIUM — No Alembic migrations (raw SQL only)
- **Fix:** Initialize Alembic, create initial migration
- [ ] Fixed

### [INF-10] LOW — In-memory rate limiter (won't scale)
- **File:** `backend/app/middleware/rate_limit.py:42`
- **Fix:** Use Redis-backed rate limiter
- [ ] Fixed

---

## WHAT WORKS (confirmed live)

- [x] Login flow (POST /auth/login -> JWT)
- [x] All 48 API routes registered and responding
- [x] Full inbound: PO -> ASN -> Receive -> Inventory + Putaway task created
- [x] Sales order creation
- [x] All 14 frontend pages render with auth cookie
- [x] Auth middleware redirects unauthenticated users
- [x] RMA CRUD (3 seed RMAs present)
- [x] Task detail/list endpoints
- [x] SKU/Location/Warehouse/User CRUD
- [x] Invariant: SELECT FOR UPDATE SKIP LOCKED in claim_next
- [x] Invariant: Idempotent complete_task via client_uuid
- [x] Invariant: Only InventoryService writes to inventory
- [x] Seed data: 15 locations, 9 SKUs, 3 users, 1 warehouse, 3 RMAs
- [x] 88/90 backend tests pass

---

## FIX PRIORITY ORDER

1. BUG-01 + BUG-03 (outbound allocation — warehouse_id + from_location_id)
2. BUG-02 (datetime naive/aware — worker flow)
3. BUG-04 (reassign schema)
4. SEC-01 (SQL injection)
5. SEC-02 (hardcoded secrets)
6. TEST-01 + TEST-02 (failing tests)
7. BUG-05 (duplicate 500 -> 409)
8. SEC-03 + SEC-04 (token storage)
9. INF-01 + INF-02 (Dockerfiles)
10. Everything else

---

*Check boxes as fixes are applied. Re-run full test suite after each batch.*
