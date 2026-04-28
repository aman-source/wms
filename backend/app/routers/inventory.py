"""Inventory read-only endpoints.

Only InventoryService writes inventory. These endpoints are read-only.
"""
import uuid

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.database import get_db
from app.models.inventory import Inventory, InventoryTransaction

router = APIRouter(prefix="/inventory", tags=["inventory"])


class InventoryOut(BaseModel):
    id: uuid.UUID
    sku_id: uuid.UUID
    location_id: uuid.UUID
    quantity: int
    status: str
    batch_no: str | None
    serial_no: str | None

    model_config = {"from_attributes": True}


class TxnOut(BaseModel):
    id: uuid.UUID
    sku_id: uuid.UUID
    quantity: int
    txn_type: str
    from_location_id: uuid.UUID | None
    to_location_id: uuid.UUID | None
    from_status: str | None
    to_status: str | None

    model_config = {"from_attributes": True}


@router.get("", response_model=dict)
async def list_inventory(
    sku_id: uuid.UUID | None = None,
    location_id: uuid.UUID | None = None,
    status: str | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    q = select(Inventory).where(Inventory.tenant_id == current_user.tenant_id)
    if sku_id:
        q = q.where(Inventory.sku_id == sku_id)
    if location_id:
        q = q.where(Inventory.location_id == location_id)
    if status:
        q = q.where(Inventory.status == status)
    result = await db.execute(q.order_by(Inventory.received_at.asc()).limit(limit).offset(offset))
    items = result.scalars().all()
    return {"data": [InventoryOut.model_validate(i).model_dump() for i in items], "meta": {"limit": limit, "offset": offset}}


@router.get("/by-location/{location_id}", response_model=dict)
async def inventory_by_location(
    location_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    result = await db.execute(
        select(Inventory).where(
            Inventory.tenant_id == current_user.tenant_id,
            Inventory.location_id == location_id,
        )
    )
    items = result.scalars().all()
    return {"data": [InventoryOut.model_validate(i).model_dump() for i in items]}


@router.get("/by-sku/{sku_id}", response_model=dict)
async def inventory_by_sku(
    sku_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    result = await db.execute(
        select(Inventory).where(
            Inventory.tenant_id == current_user.tenant_id,
            Inventory.sku_id == sku_id,
        ).order_by(Inventory.received_at.asc())
    )
    items = result.scalars().all()
    return {"data": [InventoryOut.model_validate(i).model_dump() for i in items]}


@router.get("/transactions", response_model=dict)
async def list_transactions(
    sku_id: uuid.UUID | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    q = select(InventoryTransaction).where(
        InventoryTransaction.tenant_id == current_user.tenant_id
    )
    if sku_id:
        q = q.where(InventoryTransaction.sku_id == sku_id)
    result = await db.execute(q.order_by(InventoryTransaction.created_at.desc()).limit(limit).offset(offset))
    items = result.scalars().all()
    return {"data": [TxnOut.model_validate(i).model_dump() for i in items], "meta": {"limit": limit, "offset": offset}}


@router.get("/search", response_model=dict)
async def search_inventory(
    batch_no: str | None = None,
    serial_no: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Search inventory by batch number or serial number."""
    from app.models.master import Location, SkuMaster

    q = select(Inventory).where(Inventory.tenant_id == current_user.tenant_id)
    if batch_no:
        q = q.where(Inventory.batch_no == batch_no)
    elif serial_no:
        q = q.where(Inventory.serial_no == serial_no)
    else:
        return {"data": []}
    result = await db.execute(q)
    items = result.scalars().all()
    # Enrich with SKU code and location code
    sku_ids = {i.sku_id for i in items}
    loc_ids = {i.location_id for i in items}
    sku_map: dict[uuid.UUID, str] = {}
    if sku_ids:
        r = await db.execute(select(SkuMaster).where(SkuMaster.id.in_(sku_ids)))
        sku_map = {s.id: s.sku_code for s in r.scalars()}
    loc_map: dict[uuid.UUID, str] = {}
    if loc_ids:
        r = await db.execute(select(Location).where(Location.id.in_(loc_ids)))
        loc_map = {loc.id: loc.bin_code for loc in r.scalars()}
    data = []
    for i in items:
        data.append({
            "sku_id": str(i.sku_id),
            "sku_code": sku_map.get(i.sku_id),
            "location_id": str(i.location_id),
            "bin_code": loc_map.get(i.location_id),
            "batch_no": i.batch_no,
            "serial_no": i.serial_no,
            "quantity": i.quantity,
            "status": i.status.value if hasattr(i.status, "value") else i.status,
        })
    return {"data": data}


@router.get("/history/{sku_id}", response_model=dict)
async def sku_history(
    sku_id: uuid.UUID,
    limit: int = Query(default=50, ge=1, le=200),
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Return movement history for a specific SKU."""
    from app.models.master import Location

    result = await db.execute(
        select(InventoryTransaction)
        .where(
            InventoryTransaction.sku_id == sku_id,
            InventoryTransaction.tenant_id == current_user.tenant_id,
        )
        .order_by(InventoryTransaction.created_at.desc())
        .limit(limit)
    )
    txns = result.scalars().all()
    loc_ids: set[uuid.UUID] = set()
    for t in txns:
        if t.from_location_id:
            loc_ids.add(t.from_location_id)
        if t.to_location_id:
            loc_ids.add(t.to_location_id)
    loc_map: dict[uuid.UUID, str] = {}
    if loc_ids:
        r = await db.execute(select(Location).where(Location.id.in_(loc_ids)))
        loc_map = {loc.id: loc.bin_code for loc in r.scalars()}
    data = []
    for t in txns:
        data.append({
            "id": str(t.id),
            "txn_type": t.txn_type.value if hasattr(t.txn_type, "value") else t.txn_type,
            "quantity": t.quantity,
            "from_location": loc_map.get(t.from_location_id) if t.from_location_id else None,
            "to_location": loc_map.get(t.to_location_id) if t.to_location_id else None,
            "created_at": t.created_at.isoformat() if t.created_at else None,
            "reference_id": str(t.reference_id) if t.reference_id else None,
        })
    return {"data": data}


@router.get("/reservations", response_model=dict)
async def list_reservations(
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """List all reserved stock with order links."""
    from app.models.master import Location, SkuMaster
    from app.models.outbound import Allocation, OrderLine, SalesOrder

    # Allocation links to OrderLine and Inventory, not directly to order/sku/location
    result = await db.execute(
        select(Allocation).where(Allocation.tenant_id == current_user.tenant_id)
    )
    allocs = result.scalars().all()

    # Gather related IDs
    inv_ids = {a.inventory_id for a in allocs}
    ol_ids = {a.order_line_id for a in allocs}

    # Resolve inventory rows to get sku_id and location_id
    inv_map: dict[uuid.UUID, tuple[uuid.UUID, uuid.UUID]] = {}
    if inv_ids:
        r = await db.execute(select(Inventory).where(Inventory.id.in_(inv_ids)))
        inv_map = {inv.id: (inv.sku_id, inv.location_id) for inv in r.scalars()}

    # Resolve order_lines to get order_id
    ol_map: dict[uuid.UUID, uuid.UUID] = {}
    if ol_ids:
        r = await db.execute(select(OrderLine).where(OrderLine.id.in_(ol_ids)))
        ol_map = {ol.id: ol.order_id for ol in r.scalars()}

    # Now gather sku/loc/order IDs for enrichment
    sku_ids = {v[0] for v in inv_map.values()}
    loc_ids = {v[1] for v in inv_map.values()}
    order_ids = set(ol_map.values())

    sku_map: dict[uuid.UUID, str] = {}
    if sku_ids:
        r = await db.execute(select(SkuMaster).where(SkuMaster.id.in_(sku_ids)))
        sku_map = {s.id: s.sku_code for s in r.scalars()}
    loc_map: dict[uuid.UUID, str] = {}
    if loc_ids:
        r = await db.execute(select(Location).where(Location.id.in_(loc_ids)))
        loc_map = {loc.id: loc.bin_code for loc in r.scalars()}
    order_map: dict[uuid.UUID, str] = {}
    if order_ids:
        r = await db.execute(select(SalesOrder).where(SalesOrder.id.in_(order_ids)))
        order_map = {o.id: o.order_number for o in r.scalars()}

    data = []
    for a in allocs:
        inv_info = inv_map.get(a.inventory_id)
        sku_id = inv_info[0] if inv_info else None
        location_id = inv_info[1] if inv_info else None
        order_id = ol_map.get(a.order_line_id)
        data.append({
            "id": str(a.id),
            "sku_code": sku_map.get(sku_id) if sku_id else None,
            "sku_id": str(sku_id) if sku_id else None,
            "bin_code": loc_map.get(location_id) if location_id else None,
            "location_id": str(location_id) if location_id else None,
            "order_number": order_map.get(order_id) if order_id else None,
            "order_id": str(order_id) if order_id else None,
            "quantity": a.quantity,
            "status": a.status,
        })
    return {"data": data}
