# Tested Endpoints — 2026-04-27

Checklist of every API route with actual test status.

## Auth
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| POST | `/auth/login` | pytest | 200 | No input validation, no brute-force protection |
| GET | `/auth/me` | pytest | 200 | Fixed: `session.get` now mocked. Returns null fields if user deleted |
| POST | `/auth/logout` | code review | 200 | No-op — no token invalidation |

## Tasks
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| GET | `/tasks` | pytest | 200 | No pagination. No tenant leak (uses `tenant_id` filter) |
| GET | `/tasks/{id}` | pytest | 200 | Has tenant check |
| GET | `/tasks/me` | pytest | 200 | Filters by `assigned_to` |
| GET | `/tasks/next` | pytest | 200 | CRITICAL: mutating GET. tenant_id optional in engine |
| POST | `/tasks/{id}/start` | code review | 200 | CRITICAL: no tenant check |
| POST | `/tasks/{id}/complete` | pytest | 200 | Has tenant check via engine path |
| POST | `/tasks/{id}/exception` | code review | 200 | CRITICAL: no tenant check |
| POST | `/tasks/{id}/resolve` | code review | 200 | Skips inventory transition |
| POST | `/tasks/{id}/reassign` | code review | 200 | CRITICAL: no tenant check |
| POST | `/tasks/{id}/cancel` | code review | 200 | CRITICAL: no tenant check |

## Inbound
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| GET | `/pos` | pytest | 200 | Has tenant filter |
| POST | `/pos` | pytest | 201 | Has tenant_id from current_user |
| GET | `/pos/{id}` | code review | 200/404 | Has tenant check |
| GET | `/asns` | pytest | 200 | Has tenant filter |
| GET | `/asns/{id}` | pytest | 200 | Has tenant check |
| GET | `/asns/{id}/receiving` | code review | 200 | Has tenant filter |
| POST | `/asns/{id}/receive` | pytest | 200 | Has tenant check |
| POST | `/asns/{id}/generate-putaway` | code review | 200 | Receiving query missing tenant filter (defense-in-depth) |

## Outbound
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| GET | `/orders` | pytest | 200 | Has tenant filter |
| GET | `/orders/{id}` | code review | 200/404 | Fixed: has tenant check now |
| GET | `/orders/{id}/lines` | code review | 200 | CRITICAL: no tenant check on order ownership |
| POST | `/orders/{id}/allocate` | pytest | 200 | Fixed: has warehouse_id now |
| POST | `/orders/{id}/release-wave` | code review | 200 | Fixed: has warehouse_id. OrderLine query missing tenant filter |
| POST | `/orders/{id}/deallocate` | code review | 200 | Stub — returns 200 "not_implemented" |
| POST | `/orders/{id}/ship` | pytest | 200 | Service layer missing tenant check |

## Inventory
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| GET | `/inventory` | pytest | 200 | No pagination |
| POST | `/inventory/move` | pytest | 200 | Has tenant check |
| POST | `/inventory/adjust` | pytest | 200 | Has tenant check |
| GET | `/inventory/transactions` | code review | 200 | No pagination |

## Master Data
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| GET | `/warehouses` | code review | 200 | Has tenant filter |
| POST | `/warehouses` | code review | 201 | No role guard — any user can create |
| PATCH | `/warehouses/{id}` | code review | 200 | No tenant check in service |
| GET | `/locations` | code review | 200 | Has tenant filter |
| POST | `/locations` | code review | 201 | No role guard. IntegrityError → 409 |
| GET | `/skus` | code review | 200 | No pagination |
| POST | `/skus` | code review | 201 | No role guard. IntegrityError → 409 |
| GET | `/users` | code review | 200 | Has tenant filter |
| POST | `/users` | code review | 201 | CRITICAL: no role guard — worker can create admin |

## Returns
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| GET | `/rmas` | code review | 200 | Has tenant filter |
| POST | `/rmas` | code review | 201 | Has tenant_id from current_user |
| GET | `/rmas/{id}` | code review | 200 | CRITICAL: no tenant check |
| POST | `/rmas/{id}/receive` | code review | 200 | CRITICAL: no tenant check |
| POST | `/rma-lines/{id}/disposition` | code review | 200 | CRITICAL: no tenant check, can write to any inventory |

## ERP Webhooks
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| POST | `/hooks/erp/purchase-order` | code review | 200 | HMAC verified but tenant_id trusted from payload |
| POST | `/hooks/erp/sales-order` | code review | 200 | Same |
| POST | `/hooks/erp/cancel-order` | code review | 200 | Same |

## Cycle Count
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| POST | `/cycle-counts/jobs` | code review | 201 | Job not persisted to DB |
| POST | `/cycle-counts/{id}/submit` | code review | 200 | Race condition on system_qty read |

## Admin
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| GET | `/admin/audit-log` | code review | 200 | No pagination beyond limit=500 |

## Health
| Method | Route | Tested | Status | Notes |
|--------|-------|--------|--------|-------|
| GET | `/healthz` | pytest | 200 | Fixed: test now mocks DB |
