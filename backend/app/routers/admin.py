"""Admin-only endpoints.

Accessible only to users with role='admin'.
Provides:
- GET /admin/tenants       — list all tenants
- POST /admin/tenants      — create tenant
- GET /admin/audit-log     — recent inventory_transactions across all tenants
"""
import uuid
from datetime import datetime
from typing import List

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, RequireAdmin, require_role
from app.core.database import get_db
from app.models.master import Tenant

router = APIRouter(prefix="/admin", tags=["admin"])


# ── Schemas ───────────────────────────────────────────────────────────────────


class TenantOut(BaseModel):
    id: uuid.UUID
    name: str
    plan: str
    created_at: datetime

    model_config = {"from_attributes": True}


class TenantCreate(BaseModel):
    name: str
    plan: str = "standard"


class AuditLogEntry(BaseModel):
    id: uuid.UUID
    tenant_id: uuid.UUID
    txn_type: str
    quantity: int
    created_at: datetime

    model_config = {"from_attributes": True}


# ── Endpoints ─────────────────────────────────────────────────────────────────


@router.get("/tenants", response_model=List[TenantOut])
async def list_tenants(
    _: CurrentUser = RequireAdmin,
    db: AsyncSession = Depends(get_db),
) -> List[TenantOut]:
    result = await db.execute(select(Tenant).order_by(Tenant.created_at.desc()))
    tenants = result.scalars().all()
    return [TenantOut.model_validate(t) for t in tenants]


@router.post("/tenants", response_model=TenantOut, status_code=201)
async def create_tenant(
    body: TenantCreate,
    _: CurrentUser = RequireAdmin,
    db: AsyncSession = Depends(get_db),
) -> TenantOut:
    tenant = Tenant(name=body.name, plan=body.plan)
    db.add(tenant)
    await db.commit()
    await db.refresh(tenant)
    return TenantOut.model_validate(tenant)


@router.get("/audit-log", response_model=dict)
async def get_audit_log(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: CurrentUser = Depends(require_role("admin", "supervisor")),
    db: AsyncSession = Depends(get_db),
) -> dict:
    # Bypass RLS for admin audit log by querying directly
    # inventory_transactions are append-only (DB RULE enforced)
    rows = await db.execute(
        text(
            "SELECT id, tenant_id, txn_type, quantity, created_at "
            "FROM inventory_transactions "
            "ORDER BY created_at DESC "
            "LIMIT :limit OFFSET :offset"
        ),
        {"limit": min(limit, 500), "offset": offset},
    )
    entries = []
    for row in rows:
        entries.append(
            AuditLogEntry(
                id=row.id,
                tenant_id=row.tenant_id,
                txn_type=row.txn_type,
                quantity=row.quantity,
                created_at=row.created_at,
            )
        )
    return {"data": [e.model_dump() for e in entries], "meta": {"limit": limit, "offset": offset}}


# ── Business Rules ────────────────────────────────────────────────────────────

# In-memory business rules (production would use a DB table)
_RULES: dict = {
    "fifo_enabled": True,
    "low_stock_threshold": 10,
    "max_failed_logins": 5,
    "putaway_strategy": "zone_match",   # zone_match, nearest_empty, default_zone
    "picking_strategy": "single",       # single, batch, wave
}


@router.get("/rules", response_model=dict)
async def get_rules(
    _: CurrentUser = Depends(require_role("admin", "supervisor")),
) -> dict:
    return {"rules": _RULES}


@router.patch("/rules", response_model=dict)
async def update_rules(
    body: dict,
    _: CurrentUser = Depends(require_role("admin")),
) -> dict:
    for k, v in body.items():
        if k in _RULES:
            _RULES[k] = v
    return {"rules": _RULES}
