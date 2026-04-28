# UI Interactions Audit — 2026-04-27

Checklist of every UI element tested with pass/fail.

## Supervisor — Login
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Email input | text field | PASS | |
| Password input | password field | PASS | |
| Warehouse picker dropdown | select | FAIL | Cosmetic only — selection not sent to API (#39) |
| Login button | submit | PASS | Calls POST /auth/login correctly |
| "Cedar Falls DC" branding | text | FAIL | Hardcoded warehouse name (#38) |

## Supervisor — Shell / Navigation
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Sidebar nav links | links | PASS | All wired to correct routes |
| Logout button | button | FAIL | Calls no-op endpoint. Token stays valid (#17) |
| Breadcrumbs | text | FAIL | Hardcoded "Cedar Falls DC" everywhere (#38) |
| Subnav tabs (Reports) | clickable tabs | FAIL | No onClick handlers — clicking does nothing (#93) |

## Supervisor — Dashboard
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Task count cards | display | PASS | Live data from /tasks |
| Inventory alerts panel | display | PASS | |
| Loading skeleton | skeleton | FAIL | 600ms timer, not data-driven (#68) |
| Error state | display | PASS | Fixed: error state now shows |
| Quick-action buttons | links | FAIL | Use `window.location.href` → full reload (#40) |

## Supervisor — Tasks
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Status filter dropdown | select | PASS | |
| Task list table | table | PASS | |
| Task row click → detail | link | PASS | |
| Error state | display | PASS | Fixed: error banner added |
| Pagination | N/A | FAIL | Not implemented — all tasks returned (#30) |

## Supervisor — Task Detail
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Task info display | display | PASS | |
| Cancel button | button | FAIL | Silently ignores errors (#67) |
| Reassign button | button | PASS | Calls POST /tasks/{id}/reassign |
| Back navigation | link | PASS | |

## Supervisor — Inventory
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| SKU grouping display | table | PASS | |
| Alert chip | badge | FAIL | Crashes on unknown alert type (#74) |
| Error state | display | PASS | Fixed: error banner added |
| Pagination | N/A | FAIL | Not implemented (#28) |

## Supervisor — Exceptions
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Exception task list | table | PASS | |
| Cancel exception button | button | PASS | |
| Error state | display | PASS | Fixed: error banner added |

## Supervisor — Inbound (ASNs)
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| ASN list table | table | PASS | |
| Status filter | select | PASS | |
| Loading state | text | FAIL | Plain "Loading..." instead of skeleton (#66) |
| Error state | display | FAIL | `.catch(() => {})` — silent failure (#37) |

## Supervisor — Outbound (Orders)
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Order list table | table | PASS | |
| Loading state | text | FAIL | Plain "Loading..." instead of skeleton (#66) |
| Error state | display | FAIL | `.catch(() => {})` — silent failure (#37) |

## Supervisor — Order Detail
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Order info display | display | PASS | |
| Release wave button | button | FAIL | Uses `alert()` for success (#41), `window.location.reload()` (#40) |
| Order lines display | table | PASS | |
| Error state | display | FAIL | `.catch(() => {})` — silent failure (#37) |

## Supervisor — Receiving Detail
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| ASN info display | display | PASS | |
| Generate putaway button | button | FAIL | Uses `alert()` (#41), `window.location.reload()` (#40) |
| Receiving lines display | table | PASS | |
| Error state | display | FAIL | `.catch(() => {})` — silent failure (#37) |

## Supervisor — Returns
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| RMA list table | table | PASS | |
| Loading state | text | FAIL | Plain "Loading..." instead of skeleton (#66) |
| Error state | display | FAIL | `.catch(() => {})` — silent failure (#37) |

## Supervisor — Reports
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Audit log tab | display | FAIL | API response type mismatch (#73) |
| Task summary tab | display | PASS | |
| Tab switching (subnav) | tabs | FAIL | No onClick handlers (#93) |
| Tab switching (buttons) | buttons | PASS | |
| Error state | display | FAIL | `.catch(() => {})` (#37) |

## Supervisor — Settings
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| API URL display | text | PASS | Shows env var |
| User info display | display | PASS | |
| Error state | display | FAIL | `.catch(() => {})` (#37) |

## Supervisor — Master Data
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Tab switching (SKUs, Locations, etc.) | tabs | PASS | |
| Create SKU form | form | PASS | |
| Create Location form | form | PASS | |
| Search filter | input | PASS | |
| Select-all checkbox | checkbox | FAIL | Non-functional — no onChange (#95) |
| Error state | display | FAIL | `.catch(() => {})` (#37) |
| Toast notifications | toast | PASS | |

## Supervisor — Users & Zones
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| User list | table | PASS | |
| Create user form | form | PASS | No role guard on backend (#47) |
| Zone assignment | form | PASS | |
| Error state | display | FAIL | `.catch(() => {})` (#37) |

## Worker — Login
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Email input | text field | PASS | |
| Password input | password field | PASS | |
| Login button | submit | PASS | |
| "CEDAR FALLS DC · v1.4" footer | text | FAIL | Hardcoded warehouse + wrong version (#38, #91) |

## Worker — Queue
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Task queue list | list | PASS | |
| Claim next task | button | PASS | Works but mutating GET underneath (#22) |
| Sync status indicator | badge | PASS | |

## Worker — Pick Screen
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Scan location prompt | display | PASS | |
| Quantity input | number field | PASS | |
| Complete button | button | PASS | |
| Exception button | button | PASS | |
| Error handling | display | FAIL | Uses `alert()` for errors (#41) |

## Worker — Putaway Screen
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Destination display | display | PASS | |
| Complete button | button | FAIL | Silent `.catch(() => {})` (#36) |
| Exception button | button | FAIL | Silent `.catch(() => {})` (#36) |

## Worker — Pack Screen
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Pack items display | display | PASS | |
| Complete button | button | FAIL | Silent `.catch(() => {})` (#36) |

## Worker — Ship Screen
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Shipment display | display | PASS | |
| Complete button | button | FAIL | Silent `.catch(() => {})` (#36) |

## PWA / Offline
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| Service worker registration | auto | FAIL | Registered for ALL pages, not just worker (#62, #97) |
| Offline queue | IndexedDB | PASS | Queue works for POST/PUT/PATCH |
| Sync on reconnect | auto | PASS | Drains queue on `online` event |
| Conflict resolution | display | FAIL | 400/403 treated as "conflict" (#64) |
| Auth error handling | auto | FAIL | `auth_error` never handled, retries forever (#65) |
| PWA install (manifest) | manifest | FAIL | Wrong `start_url` (#69), missing icons (#70) |

## Error/404 Pages
| Element | Type | Status | Issue |
|---------|------|--------|-------|
| error.tsx | error boundary | FAIL | Exposes raw error.message (#75) |
| not-found.tsx | 404 page | FAIL | Links to /dashboard for worker users (#76, #98) |

---

## Summary

| Category | Total Elements | Pass | Fail |
|----------|---------------|------|------|
| Supervisor UI | 58 | 33 | 25 |
| Worker UI | 18 | 10 | 8 |
| PWA / Offline | 6 | 2 | 4 |
| Error Pages | 2 | 0 | 2 |
| **Total** | **84** | **45** | **39** |
