# Bug Report — 2026-04-27

## Test Baseline
- Backend pytest: **90 passed, 0 failed, 9 skipped** (post-fix)
- Frontend: No test suite configured

---

## CRITICAL (blocks production)

| # | Location | Description | Repro Steps | Fix Hint |
|---|----------|-------------|-------------|----------|
| 1 | `core/config.py:9,17`, `.env`, `docker-compose.yml` | Hardcoded secrets committed to repo: `secret_key="dev-secret-change-in-prod"` and `erp_hmac_secret="dev-erp-secret-change-in-prod"` appear in code, `.env`, and compose. Anyone cloning repo can forge JWTs. | Clone repo, read `.env`, forge JWT with `secret_key` | Remove defaults from `config.py` (use `...` required sentinel). Add `.env` to `.gitignore`. Rotate secrets. |
| 2 | `core/database.py:17-19`, `core/tenant.py:21` | `SET LOCAL app.tenant_id` scoped to transaction, but `get_db()` yields session without explicit transaction. After commit/rollback, RLS enforcement silently disappears — multi-tenant data leak. | Call endpoint, observe `SET LOCAL` lost after `db.commit()` | Wrap session in `async with session.begin(): yield session` or use `SET` (session-level) instead of `SET LOCAL` |
| 3 | `routers/tasks.py:113` | `start_task` — fetches task by PK, no `tenant_id` check. Any tenant can start another tenant's task. | Auth as Tenant A, POST `/tasks/{tenant_b_task_id}/start` → 200 | Add `if task.tenant_id != current_user.tenant_id: raise 404` |
| 4 | `routers/tasks.py:149` | `raise_exception` — same cross-tenant issue. Engine `raise_exception()` has no tenant filter. | POST `/tasks/{other_tenant_task}/exception` → 200 | Pass `tenant_id` to engine and validate |
| 5 | `routers/tasks.py:232` | `reassign_task` — engine `reassign_task()` fetches by PK only, no tenant check. | POST `/tasks/{other_task}/reassign` → 200 | Add tenant ownership validation |
| 6 | `routers/tasks.py:248` | `cancel_task` — engine `cancel_task()` has no `tenant_id` check. | POST `/tasks/{other_task}/cancel` → 200 | Add tenant ownership validation |
| 7 | `outbound/router.py:72-97` | `get_order_lines` — queries `OrderLine.order_id` without verifying order belongs to caller's tenant. Cross-tenant order line leak. | GET `/orders/{other_tenant_order}/lines` → 200 with data | Fetch order first, check `order.tenant_id` |
| 8 | `returns/router.py:48-57` | `get_rma` — `svc.get_rma(rma_id)` does `db.get(Rma, rma_id)` with no tenant filter. | GET `/rmas/{other_tenant_rma}` → 200 | Add `rma.tenant_id != current_user.tenant_id` check |
| 9 | `returns/router.py:60-73` | `receive_rma` — fetches by PK only, no tenant check. Any tenant can mark another's RMA received. | POST `/rmas/{other_rma}/receive` → 200 | Accept `tenant_id`, validate ownership |
| 10 | `returns/router.py:76-96` | `set_disposition` — fetches `RmaLine` by PK only, no tenant check. Can trigger inventory writes to arbitrary locations. | POST `/rma-lines/{other_line}/disposition` → 200 | Verify `line.tenant_id` after fetch |
| 11 | `erp/router.py:53,83,118` | ERP webhooks trust caller-supplied `tenant_id` in payload. Single compromised HMAC secret grants ability to create POs/SOs for any tenant. | POST `/hooks/erp/purchase-order` with `tenant_id: other_tenant` | Scope each ERP integration to one tenant; validate `payload.tenant_id` matches pre-configured tenant |
| 12 | `core/database.py:17-19` | `get_db()` has no rollback/close guard. On certain ASGI exception paths, session may not be cleanly closed. Several endpoints call `db.commit()` mid-handler then continue — if subsequent code raises, first commit is permanent. | Trigger error after mid-handler `db.commit()` | Wrap in `try/finally: await session.close()`. Move all `db.commit()` to end of handler. |
| 13 | `lib/api.ts:5,9` | JWT stored in `localStorage` — fully accessible to any XSS vector. Token exfiltrable by injected script. | Inject `<script>alert(localStorage.warden_token)</script>` | Remove `localStorage` reads/writes. Use `HttpOnly; Secure` cookie set by backend. |
| 14 | `lib/api.ts:10,15` | Auth cookie missing `Secure` flag. Browser sends cookie over plain HTTP, enabling token interception. | Inspect cookie in DevTools — no `Secure` attribute | Append `; Secure`. Long-term: backend sets `Set-Cookie: HttpOnly; Secure; SameSite=Strict`. |
| 15 | `lib/api.ts`, `lib/AppContext.tsx` | No JWT expiry check or refresh mechanism. When token expires, worker mid-task is silently ejected to `/login` losing all state. No proactive warning. | Wait 8 hours, any request → hard redirect to /login | Decode JWT `exp` on `setToken()`. Warn near-expiry. Implement refresh flow. |
| 16 | `.env.local:1` | `.env.local` with `NEXT_PUBLIC_API_URL=http://localhost:9102` gets baked into Next.js bundle during `npm run build`. Production image will hardcode localhost. | `docker build` → inspect bundle → find localhost URL | Ensure `.dockerignore` excludes `.env.local`. Inject env at runtime. |

---

## HIGH (bad UX, data loss risk)

| # | Location | Description | Repro Steps | Fix Hint |
|---|----------|-------------|-------------|----------|
| 17 | `routers/auth.py:80-82` | Logout is a no-op. No token blacklist. Stolen JWT valid for full 8-hour window. | POST `/auth/logout` → 200, use same token → still works | Redis-backed token blacklist with TTL |
| 18 | `core/config.py:7` | Dangerous `localhost` defaults for `database_url` and `redis_url`. If env vars missing, silently connects to local DB. | Unset `DATABASE_URL`, start app → connects to localhost:5432 | Remove defaults (use `...` required sentinel) |
| 19 | `middleware/rate_limit.py:8-9,43` | In-process rate limiter using `threading.Lock()` + dict. With multiple workers, effective limit = `N × 300 req/min`. | Run 2 workers, send 600 req/min from one tenant → all pass | Replace with Redis sliding window |
| 20 | `master_data/router.py:62` | `update_warehouse` — fetches by PK only, no `tenant_id` check. Supervisor can update another tenant's warehouse. | PATCH `/warehouses/{other_wh}` → 200 | Add tenant check in service |
| 21 | `tasks/engine.py:54` | `claim_next_task` has `tenant_id: uuid.UUID | None` — if `None`, queries across all tenants. Dangerous API contract. | Future caller omits `tenant_id` → claims other tenant's task | Make `tenant_id: uuid.UUID` (required, no None) |
| 22 | `routers/tasks.py:97` | `GET /tasks/next` is a mutating operation (claims/assigns task) on a GET endpoint. Caches/proxies/prefetch can trigger unintended assignment. | Browser prefetches `/tasks/next` → task assigned without user action | Change to `POST /tasks/next/claim` with `client_uuid` |
| 23 | `outbound/service.py:131` | `allocate_order` uses nil UUID `00000000-...` as `performed_by`. Audit trail broken — can't trace who allocated. | Allocate order → check `inventory_transactions.performed_by` → nil UUID | Pass real `performed_by` user UUID through allocation |
| 24 | `tasks/engine.py:196-205` | `_apply_task_inventory_transition` uses `task.assigned_to` as `performed_by`. If `None` (unassigned task), audit trail has no user. | Complete auto-generated putaway task → `performed_by=NULL` | Enforce `assigned_to` is set before `complete_task` |
| 25 | `erp/router.py:31-33` | `_get_db_session()` creates raw session bypassing FastAPI DI. Fragile cleanup, bypasses middleware. | ERP webhook error → potential session leak | Use `async with AsyncSessionLocal() as db:` |
| 26 | `erp/router.py:67,101,139` | Internal exception details leaked in 500 responses: `detail=str(exc)` exposes DB errors, table names. | Trigger DB constraint error via ERP webhook → response shows table name | Log internally, return `detail="internal_error"` |
| 27 | `routers/admin.py:78-106` | Audit log has no offset/cursor pagination. Can only see latest 500 entries ever. | `/admin/audit-log?limit=500` → no way to see older entries | Add `offset: int = 0` parameter |
| 28 | `routers/inventory.py:44-61` | `list_inventory` — no pagination. Large warehouse = unbounded result set = OOM. | GET `/inventory` with 50K rows → memory exhaustion | Add `limit`/`offset` params, default 100 |
| 29 | `routers/inventory.py:96-109` | `list_transactions` — no pagination. Thousands of txns/day. | GET `/inventory/transactions` → massive response | Add `limit`/`offset` params |
| 30 | `routers/tasks.py:201-229` | `list_tasks` — no pagination. Busy warehouse = thousands of tasks. | GET `/tasks` → massive response | Add `limit`/`offset` params |
| 31 | `master_data/router.py:107-115` | `list_skus` — no pagination. Tenant with 50K SKUs returns entire catalogue. | GET `/skus` → massive response | Add `limit`/`offset` params |
| 32 | `docker-compose.yml:50-51` | Backend container bind-mounts source + `--reload`. Exposes source code and `.env` secrets in container. No `docker-compose.prod.yml`. | `docker compose up` in prod → source code accessible | Create `docker-compose.prod.yml` without volume mounts |
| 33 | `next.config.ts`, `lib/api.ts:1` | No env var validation at startup. Missing `NEXT_PUBLIC_API_URL` silently falls back to localhost. | Build without env var → broken production image | Add build-time check: `if (!process.env.NEXT_PUBLIC_API_URL) throw` |
| 34 | `ServiceWorkerRegistrar.tsx:17` | `console.log('[SW] Registered')` runs in production on every page load. | Open browser console on any page → see SW log | Remove or guard with `NODE_ENV === 'development'` |
| 35 | `Dashboard.tsx:69,83`, `Exceptions.tsx:29`, `Inventory.tsx:64`, `Tasks.tsx:100` | `console.error(err)` leaks full API error stack traces to browser DevTools in production. | Open DevTools, trigger fetch error → see internal stack | Remove `console.error` from prod catch blocks |
| 36 | `WorkerScreens.tsx` (multiple) | Silent `.catch(() => {})` on mutation calls (`handleException`, `handleComplete` on Putaway/Pack/Ship). Worker thinks task completed but server state unchanged. | Kill network mid-complete → worker redirected to queue, task still open | Replace with error state + user-facing message |
| 37 | `TaskDetail.tsx:62`, `OrderDetail.tsx:61`, `ReceivingDetail.tsx:63`, `Reports.tsx:52,63`, `Settings.tsx:34`, `MasterData.tsx:64`, `UsersZones.tsx:77,83`, 3 list pages | 13 `.catch(() => {})` calls across supervisor components. Empty tables indistinguishable from "no data" vs "fetch failed". | Disconnect network → all pages show empty with no error | Add `setError(…)` state and error banners |
| 38 | All supervisor components | Hardcoded `'Cedar Falls DC'` in every breadcrumb and worker footer. Wrong on any other deployment. | Deploy for different warehouse → every page says "Cedar Falls DC" | Use `warehouse.name` from `useApp()` context |
| 39 | `Login.tsx:14,106-115` | Warehouse picker is cosmetic only — `selectedWh` never sent to `/auth/login`. Pure decoration. | Select "BR-02", login → still assigned to default warehouse | Either send in payload or remove picker |
| 40 | `api.ts:55`, `Dashboard.tsx:209,228`, `Tasks.tsx:460`, `OrderDetail.tsx:129`, `ReceivingDetail.tsx:117` | `window.location.href` / `window.location.reload()` bypasses Next.js router, destroys React tree, flushes state. | Click action → full page reload, lose scroll position and form state | Use `router.push()` / re-fetch state |
| 41 | `OrderDetail.tsx:128`, `ReceivingDetail.tsx:116`, `WorkerScreens.tsx:372,1007` | `alert()` in production. Blocks main thread, unstyled, leaks URL on iOS PWA. | Trigger success/error → native alert dialog | Replace with toast/snackbar pattern |
| 42 | `lib/AppContext.tsx:30-38` | `apiFetch<any>` for `/auth/me`, `/warehouses`, `/tasks`. All `any` typed — no TypeScript safety. | Backend renames field → silent `undefined` with no TS error | Define proper interfaces |
| 43 | `middleware.ts:9` | `pathname.startsWith('/task')` matches both `/task/{id}` (worker) and `/tasks` (supervisor). Route collision. | Supervisor visits `/task/abc` → enters worker auth branch | Use `/task/` (with trailing slash) |

---

## MEDIUM (functional gaps)

| # | Location | Description | Repro Steps | Fix Hint |
|---|----------|-------------|-------------|----------|
| 44 | `routers/auth.py:42` | `LoginRequest` has no email format validation, no password min length. Empty string accepted for both. | POST `/auth/login` with `email=""` → unnecessary DB query | Use `EmailStr`, `min_length=1` |
| 45 | `routers/auth.py:34-61` | No brute-force protection on `/auth/login`. Rate limiter only applies to JWT-bearing requests. | Script 10K login attempts → all accepted | Add IP/email-based rate limit for login |
| 46 | `master_data/schemas.py:87-88` | `UserCreate.password` has no min length. `UserCreate.role` is raw string — any value accepted (e.g., `"superadmin"`). | POST `/users` with `role="superadmin"` → `KeyError` at runtime | Use `min_length=8`, `Literal["admin","supervisor","user"]` |
| 47 | `master_data/router.py:157-171` | Any authenticated user (including `role="user"`) can create users via `POST /users`. No auth guard. Worker can create admin. | Auth as worker, POST `/users` with `role="admin"` → 201 | Add `RequireAdmin` dependency |
| 48 | `master_data/router.py:40,54,81,118` | All master-data write endpoints (create warehouse, location, SKU) accept any role. No supervisor/admin guard. | Auth as worker, POST `/warehouses` → 201 | Add `RequireSupervisor` guard |
| 49 | `inbound/router.py:172-175` | `generate_putaway` queries `Receiving` without tenant filter. Defense-in-depth gap if RLS fails. | If Issue #2 triggers, receiving records leak | Add `Receiving.tenant_id == current_user.tenant_id` |
| 50 | `outbound/router.py:113-116` | `release_wave` queries `OrderLine` without tenant filter. Same defense-in-depth gap. | If Issue #2 triggers, order lines leak | Add `OrderLine.tenant_id == current_user.tenant_id` |
| 51 | `outbound/router.py:157-164` | `deallocate_order` stub returns `{"status": "not_implemented"}` with HTTP 200. Caller thinks deallocation succeeded. | POST `/orders/{id}/deallocate` → 200 with "not_implemented" | Return HTTP 501 |
| 52 | `routers/tasks.py:165-179` | `resolve_exception` sets `task.status = completed` directly, bypassing `engine.complete_task`. Skips inventory transition. | Resolve exception → task "completed" but no inventory move applied | Call `engine.complete_task()` or move to `in_progress` |
| 53 | `cycle_count/service.py:67-75` | `submit_count` reads `system_qty` without `FOR UPDATE`. Concurrent count can produce stale variance. | Two workers count same location simultaneously → incorrect adjustment | Use `.with_for_update()` on initial select |
| 54 | `cycle_count/service.py:100-108` | Negative variance moves stock from `available` → `damaged`. Semantically wrong — cycle count shrinkage isn't damage. | Count 5, system shows 10 → 5 units moved to `damaged` | Use `TxnType.cycle_count` adjustment that reduces `available` |
| 55 | `routers/tasks.py:149` | `body: dict` — untyped request body. `body.get("type", "unknown")` silently defaults instead of validating. | POST with `{}` → `type="unknown"` silently | Define `RaiseExceptionRequest` Pydantic schema |
| 56 | `routers/tasks.py:248` | `body: dict` — same untyped body for cancel. No `reason` validation. | POST with random JSON → accepted | Define `CancelTaskRequest` schema |
| 57 | `inbound/schemas.py:59-63` | `received_qty: int` has no `ge=1` constraint. Negative/zero quantities accepted by Pydantic. | POST receiving with `received_qty: -5` → accepted | Use `Field(..., ge=1)` on all quantity fields |
| 58 | `outbound/service.py:217-285` | `ship_order` does not validate `order.tenant_id == tenant_id` in service layer. | Internal misuse could ship another tenant's order | Add `if order.tenant_id != tenant_id: raise ValueError` |
| 59 | `master_data/service.py:31-40` | `update_warehouse` service fetches by PK only, no tenant check. | See Issue #20 | Add `tenant_id` param and validate |
| 60 | `core/config.py:11` | `access_token_expire_minutes=480` (8 hours). Combined with no-op logout (#17), 8-hour compromise window. | Steal token → valid for 8 hours | Reduce to 60 min, implement refresh tokens |
| 61 | `core/auth.py:43-45` | `payload["sub"]` / `payload["role"]` direct dict access. Crafted token without these claims → unhandled `KeyError` → 500. | Send JWT without `sub` claim → 500 error | Use `.get()`, raise 401 if absent |
| 62 | `app/layout.tsx:25` | `ServiceWorkerRegistrar` in root layout registers SW for ALL pages including supervisor. Supervisor mutations intercepted by SW. | Supervisor goes offline → mutations silently queued to IndexedDB | Move to `app/(worker)/layout.tsx` only |
| 63 | `public/sw.js:92-94` | `self.skipWaiting()` with no cache/DB versioning. `DB_VERSION=1` hardcoded. No IndexedDB migration on schema change. | Update SW with new schema → old IndexedDB persists | Implement `DB_VERSION` increment + migration in `onupgradeneeded` |
| 64 | `public/sw.js:236-238` | Other 4xx errors (400 Bad Request, 403 Forbidden) treated as `'conflict'`. 400 = malformed payload, not a conflict. | Send malformed body → marked as "Re-pick required" instead of error | Return `'error'` for 400, `'auth_error'` for 403 |
| 65 | `public/sw.js:234,187-212` | `auth_error` return from `sendWithRetry` is never handled in `drainQueue()`. Falls to `else` branch → retried forever. | Token expires offline → queue item retried infinitely | Add explicit `auth_error` handling: remove from queue, post `AUTH_ERROR` message |
| 66 | 3 list pages (`inbound`, `outbound/orders`, `returns`) | Plain "Loading..." text instead of `SkeletonTable` used elsewhere. Visual inconsistency. | Navigate to Inbound → see text "Loading..." vs skeleton on Tasks | Replace with `<SkeletonTable>` |
| 67 | `TaskDetail.tsx:55` | Cancel button silently ignores errors: `catch { /* ignore */ }`. Supervisor thinks cancel worked. | Cancel fails (already cancelled) → silent redirect | Surface error in UI |
| 68 | `Dashboard.tsx:258-262` | Loading skeleton is 600ms timer, not data-driven. Fast connection → unnecessary delay. Slow connection → flash of "0" values. | Throttle to 3G → see "0" counts before real data loads | Gate loading on actual fetch completion |
| 69 | `public/manifest.json:6` | `start_url: "/worker/queue"` but actual route is `/queue`. PWA home screen launch → 404. | Install PWA → launch → not-found page | Change to `"/queue"` |
| 70 | `public/manifest.json:11-22` | References `/icon-192.png` and `/icon-512.png` — neither exists in `public/`. PWA install fails. | Try "Add to Home Screen" → no icon | Create and add icon files |
| 71 | `frontend/Dockerfile:15-20` | Uses `output: "standalone"` but Dockerfile copies `.next` not `.next/standalone`. Runs `npm ci` in runner stage unnecessarily. | Build image → bloated with full `node_modules` | Copy `.next/standalone`, `.next/static`, `public` only. Use `node server.js` |
| 72 | `lib/AppContext.tsx:30` | `apiFetch<any>('/auth/me')` — user object fully untyped. Backend field rename → silent `undefined`. | Rename backend `name` to `display_name` → no TS error, UI shows nothing | Define `MeResponse` interface |
| 73 | `Reports.tsx:49` | `apiFetch<AuditEntry[]>('/admin/audit-log')` expects bare array but API convention returns `{ data: T[] }`. | Render audit log → `audit.map()` may fail on wrapper object | Use `apiFetch<{ data: AuditEntry[] }>` |
| 74 | `Inventory.tsx:37-41` | `alertChip()` destructures `map[a]` — undefined for unknown alert types → runtime TypeError crash. | Backend adds new alert type → page crashes | Add fallback: `map[a] ?? ['gray', a ?? '—']` |
| 75 | `app/error.tsx:6` | Raw `error.message` rendered to users. Can contain internal details, stack fragments, DB constraint text. | Trigger error → see internal message | Show generic message in prod |
| 76 | `app/not-found.tsx:7` | Global 404 links to `/dashboard`. Worker hitting bad URL told to "Go to Dashboard" (supervisor route). | Worker visits `/task/bad-id` → "Go to Dashboard" link | Detect context, link to `/queue` for workers |

---

## LOW (polish, warnings)

| # | Location | Description | Repro Steps | Fix Hint |
|---|----------|-------------|-------------|----------|
| 77 | `main.py:60-66` | Health check swallows exceptions silently. No logging on DB failure. | DB down → 503 returned but no log entry | Add `logger.exception()` in except block |
| 78 | `core/config.py:13` | `cors_origins` defaults to localhost only. Not overridden in compose for prod. | Deploy → frontend blocked by CORS | Add `CORS_ORIGINS` to compose env |
| 79 | `backend/Dockerfile:5` | `uv pip install --system -e ".[dev]"` installs pytest, locust in prod image. Attack surface + bloat. | Inspect prod image → dev deps present | Use `-e .` (no `[dev]`) in prod |
| 80 | `backend/Dockerfile:7` | Worker count hardcoded `--workers 1`. Not configurable. | Want to scale → must edit Dockerfile | Use `${UVICORN_WORKERS:-1}` env var |
| 81 | `backend/Dockerfile` | No `HEALTHCHECK` instruction. Orchestrators can't auto-restart on app failure. | Container hangs → Docker doesn't know | Add `HEALTHCHECK CMD curl -f http://localhost:8000/healthz` |
| 82 | `backend/Dockerfile` | Container runs as root. Security best practice violation. | Inspect running container → UID 0 | Add `USER appuser` |
| 83 | `cycle_count/service.py` | `CycleCountJob` is in-memory only. Not persisted. Lost on restart. | Create cycle count job → restart server → job gone | Create `cycle_count_jobs` DB table |
| 84 | `erp/client.py:55` | Bare `except Exception` in retry loop catches programming errors, retries them 3x before DLQ. | Bug in payload serialization → retried 3 times | Catch specific: `httpx.HTTPError`, `httpx.TimeoutException` |
| 85 | `workers/main.py:23` | DLQ entries have no max-retry counter. Failed events re-queued forever. | ERP down for days → DLQ grows unboundedly | Add `retry_count`, expire after N retries |
| 86 | `pyproject.toml:17-24` | pytest, locust in main `[project] dependencies`, not `[optional-dependencies]`. | `pip install .` in prod → installs test tools | Move to `[project.optional-dependencies] dev = [...]` |
| 87 | `routers/auth.py:64-77` | `/auth/me` returns `name: None, email: None` instead of 404 if user record not found. | Delete user from DB, use their token → 200 with nulls | Raise 404 if `user is None` |
| 88 | `inbound/router.py:222-254` | `_resolve_warehouse` silently falls through to first active warehouse. Wrong warehouse = goods received in wrong place. | Multiple warehouses, no explicit WH in request → wrong one picked | Require explicit `warehouse_id` in request |
| 89 | `docker-compose.yml:1` | `version: "3.9"` — deprecated Compose V2 key. Shows warning on `docker compose up`. | `docker compose up` → deprecation warning | Remove `version:` key |
| 90 | `models/master.py:66` | `password_hash` defaults to `""`. Empty hash + `bcrypt.checkpw("")` could match empty password. | Create user without setting password → empty hash stored | Remove `default=""`, make required |
| 91 | `WorkerScreens.tsx:117` | Hardcoded `v1.4` version string. `package.json` says `0.1.0`. | Look at worker footer → "v1.4" | Use `NEXT_PUBLIC_APP_VERSION ?? package.json version` |
| 92 | `Dashboard.tsx:410-413` | Skeleton shown for 600ms even when error occurred instantly. Masks error. | CORS error → skeleton for 600ms, then error | `{dashLoading && !countsError && <SkeletonDashboard />}` |
| 93 | `Reports.tsx:74-77` | Subnav tab items have no `onClick` handlers. Clicking does nothing. Tab bar below works. | Click "Audit log" subnav → nothing happens | Add `onClick: () => setTab(…)` |
| 94 | `app/layout.tsx` | No `robots.txt`, no `noindex` meta. Misconfigured internet-facing deploy gets indexed by search engines. | Deploy publicly → Google indexes dashboard pages | Add `public/robots.txt` with `Disallow: /` |
| 95 | `MasterData.tsx:159` | Header "select all" checkbox has no `onChange`/`checked`. Non-functional. | Click checkbox → nothing | Implement `toggleAll` or remove checkbox |
| 96 | `frontend/nul` | Stray file named `nul` (Windows artifact) in frontend root. | `ls frontend/` → `nul` file present | Delete it |
| 97 | `app/(worker)/layout.tsx` + `app/layout.tsx` | `ServiceWorkerRegistrar` imported in BOTH layouts. Double SW registration on worker pages. | Worker page → SW registered twice | Remove from root layout |
| 98 | `app/not-found.tsx` | No worker-specific 404. Worker hitting bad URL sees supervisor-styled page linking to `/dashboard`. | Worker visits `/task/bad` → "Go to Dashboard" | Add `app/(worker)/not-found.tsx` linking to `/queue` |

---

## ENV / INFRA ISSUES

| # | Location | Description | Repro Steps | Fix Hint |
|---|----------|-------------|-------------|----------|
| E1 | `backend/.env` | Committed to repo with real connection strings and dev secrets | `cat backend/.env` → secrets visible | `.gitignore` + rotate |
| E2 | `frontend/.env.local` | Contains `NEXT_PUBLIC_API_URL=http://localhost:9102` — baked into build | `npm run build` → localhost in bundle | `.dockerignore` exclude |
| E3 | `docker-compose.yml` | No `docker-compose.prod.yml`. Dev compose used in production = source bind-mounts + reload | `docker compose up` in prod → hot reload on | Create prod compose |
| E4 | `docker-compose.yml` | No `CORS_ORIGINS`, `SECRET_KEY`, `ERP_HMAC_SECRET` in environment block | Deploy → uses hardcoded defaults | Add all required env vars |
| E5 | `backend/Dockerfile` | Port 8000 internal, but backend runs on 9102 per dev config — port mapping confusion | Container exposes 8000, compose maps to 9102 | Document or unify |
| E6 | `frontend/Dockerfile` | Standalone output but Dockerfile doesn't use standalone pattern | Build → bloated image with full node_modules | Use `.next/standalone` copy pattern |
| E7 | Both Dockerfiles | No `.dockerignore` for backend; frontend `.dockerignore` may not exclude `.env.local` | Build context includes secrets and `node_modules` | Create/update `.dockerignore` |

---

## SUMMARY

- **Total bugs: 98** (+ 7 env/infra issues = 105 total findings)
- **CRITICAL: 16** (12 backend + 4 frontend — blocks production)
- **HIGH: 27** (16 backend + 11 frontend — bad UX, data loss)
- **MEDIUM: 33** (18 backend + 15 frontend — functional gaps)
- **LOW: 22** (14 backend + 8 frontend — polish)
- **Blocking: 16** (all CRITICALs must be fixed before any deployment)
- **Estimated fix time: 24-32 hours** (CRITICALs: 8-10h, HIGHs: 8-10h, MEDIUMs: 6-8h, LOWs: 4-6h)
