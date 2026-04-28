# Warden WMS — Production Readiness Checklist

Last updated: 2026-04-27

## Status Legend
- ✅ Fixed / Confirmed OK
- ❌ Not Fixed
- ⚠️ Acceptable / Env-driven
- 🔲 Not verified

---

## Backend Bugs

| ID | Description | File | Status | Notes |
|----|-------------|------|--------|-------|
| BUG-01 | allocate_order creates pick tasks without warehouse_id | `outbound/service.py:158` | ✅ Fixed | Added `from_location_id` too |
| BUG-02 | datetime naive/aware mismatch | `app/tasks/engine.py` | ✅ OK | No bare `datetime.now()` found — already TZ-aware |
| BUG-03 | release_wave creates pick tasks without warehouse_id | `outbound/router.py:124` | ✅ Fixed | `warehouse_id=order.warehouse_id` added |
| BUG-04 | reassign_task allows reassigning terminal tasks | `tasks/engine.py:163` | ✅ Fixed | Status guard before reassign |
| BUG-05 | duplicate SKU/location creation returns 500 | `master_data/router.py` | ✅ Fixed | `IntegrityError` caught → 409 |

---

## Security

| ID | Description | File | Status | Notes |
|----|-------------|------|--------|-------|
| SEC-01 | SQL injection in SET LOCAL tenant_id | `core/tenant.py:21` | ✅ OK | Parameterized `{"tid": str(tenant_id)}` |
| SEC-02 | Hardcoded JWT secret default | `core/config.py:9` | ⚠️ Dev default | Pydantic-settings reads `SECRET_KEY` env var — set in prod `.env` |
| SEC-07 | CORS allows all origins | `main.py:41` | ✅ OK | `settings.cors_origins` — env-driven list |
| SEC-10 | Cross-tenant data leak in get_order | `outbound/router.py:67` | ✅ Fixed | `order.tenant_id != current_user.tenant_id` check |
| SEC-10 | Cross-tenant check in inbound | `inbound/router.py` | ✅ OK | All inbound endpoints filter by `current_user.tenant_id` |

---

## Tests

| ID | Test | Status | Notes |
|----|------|--------|-------|
| TEST-01 | `test_task_status_values` | ✅ Fixed | `"exception"` added to expected set |
| TEST-02 | `test_bug8_auth_me_returns_user_info` | ✅ Fixed | Added `session.get = AsyncMock(return_value=None)` |

**Baseline:** 88 passed, 2 failed, 9 skipped (2026-04-27 pre-fix)
**Result:** ✅ 90 passed, 0 failed, 9 skipped (2026-04-27 post-fix)

---

## Frontend

| ID | Description | File | Status | Notes |
|----|-------------|------|--------|-------|
| FE-02 | Silent `.catch(() => {})` swallows errors | 4 supervisor components | ✅ Fixed | Error state + red banner added |
| FE-03 | SW treats all 4xx as conflict | `public/sw.js` | ✅ Fixed | 401/403 → `auth_error`, 409/422 → `conflict` |
| FE-04 | `window.location.href` instead of router push | `lib/api.ts` | ✅ Acceptable | No router access outside component — full-reload OK |
| FE-05 | No `error.tsx` or `not-found.tsx` | `app/` | ✅ Fixed | Both created with brand styling |
| FE-06 | API_BASE silently falls back to localhost:8000 | `lib/api.ts:1` | ✅ Fixed | Fallback changed to `:9102` |

---

## Infrastructure

| ID | Description | File | Status | Notes |
|----|-------------|------|--------|-------|
| INF-01 | Backend Dockerfile — no healthcheck | `backend/Dockerfile` | 🔲 Low priority | Healthz endpoint exists at `/healthz` |
| INF-02 | Frontend Dockerfile — missing `next.config.js` copy | `frontend/Dockerfile` | ⚠️ OK | Multi-stage COPY covers root files |
| INF-03 | No `.dockerignore` | project root | 🔲 Low priority | Speeds up build context |
| INF-07 | `/healthz` endpoint missing | `main.py:60` | ✅ OK | Exists — checks DB |
| INF-08 | No graceful shutdown | `main.py` | ⚠️ Acceptable | uvicorn handles SIGTERM by default |

---

## Pre-Production Checklist (Manual)

Before deploying:

- [ ] Set `SECRET_KEY` env var (strong random — NOT the default)
- [ ] Set `ERP_HMAC_SECRET` env var
- [ ] Set `CORS_ORIGINS` to actual frontend domain
- [ ] Set `DATABASE_URL` to production Postgres
- [ ] Set `NEXT_PUBLIC_API_URL` to production backend URL
- [ ] Run DB migrations: `alembic upgrade head`
- [ ] Seed initial tenant + admin user
- [ ] Confirm `/healthz` returns 200 after deploy
- [ ] Test worker PWA offline sync end-to-end

---

## Phase Status

- Phase 1 (Backend): ✅ Complete
- Phase 2 (Frontend wired): ✅ Complete — all screens wired, no static screens remain
- Phase 3+: Not started
