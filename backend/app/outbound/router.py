import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel as PydanticBaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.database import get_db
from app.outbound.schemas import (
    OrderLineOut,
    SalesOrderCreate,
    SalesOrderOut,
    ShipmentCreate,
    ShipmentOut,
)
from app.outbound.service import OutboundService

router = APIRouter(tags=["outbound"])


def _svc(db: AsyncSession = Depends(get_db)) -> OutboundService:
    return OutboundService(db)


# ── Sales Orders ──────────────────────────────────────────────────────────────

@router.post("/orders", response_model=SalesOrderOut, status_code=201)
async def create_order(
    body: SalesOrderCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: OutboundService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> SalesOrderOut:
    order = await svc.create_order(
        tenant_id=current_user.tenant_id,
        order_number=body.order_number,
        customer_code=body.customer_code,
        customer_name=body.customer_name,
        warehouse_id=body.warehouse_id,
        required_date=body.required_date,
        priority=body.priority,
        lines=[{"sku_id": l.sku_id, "ordered_qty": l.ordered_qty} for l in body.lines],
    )
    await db.commit()
    await db.refresh(order)
    return SalesOrderOut.model_validate(order)


@router.get("/orders", response_model=dict)
async def list_orders(
    status: str | None = None,
    customer: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    svc: OutboundService = Depends(_svc),
) -> dict:
    items = await svc.list_orders(current_user.tenant_id, status, customer)
    return {"data": [SalesOrderOut.model_validate(i).model_dump() for i in items]}


@router.get("/orders/{order_id}", response_model=SalesOrderOut)
async def get_order(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    svc: OutboundService = Depends(_svc),
) -> SalesOrderOut:
    order = await svc.get_order(order_id)
    if order is None or order.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    return SalesOrderOut.model_validate(order)


@router.get("/orders/{order_id}/lines", response_model=dict)
async def get_order_lines(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.master import SkuMaster
    from app.models.outbound import OrderLine, SalesOrder
    order = await db.get(SalesOrder, order_id)
    if order is None or order.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    result = await db.execute(
        select(OrderLine).where(OrderLine.order_id == order_id)
    )
    lines = result.scalars().all()

    # Bulk-fetch SKU codes
    sku_ids = {l.sku_id for l in lines if l.sku_id}
    sku_map: dict = {}
    if sku_ids:
        sku_res = await db.execute(select(SkuMaster).where(SkuMaster.id.in_(sku_ids)))
        sku_map = {s.id: s.sku_code for s in sku_res.scalars()}

    rows = []
    for l in lines:
        d = OrderLineOut.model_validate(l).model_dump()
        d["sku_code"] = sku_map.get(l.sku_id)
        rows.append(d)
    return {"data": rows}


@router.post("/orders/{order_id}/release-wave")
async def release_wave(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.outbound import OrderLine, SalesOrder
    from app.models.tasks import Task, TaskStatus, TaskType

    order = await db.get(SalesOrder, order_id)
    if order is None or order.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")

    from app.models.master import Location

    result = await db.execute(
        select(OrderLine).where(
            OrderLine.order_id == order_id,
            OrderLine.tenant_id == current_user.tenant_id,
        )
    )
    lines = result.scalars().all()

    tasks_created = 0
    task_list: list[Task] = []
    for line in lines:
        if line.ordered_qty > (line.picked_qty or 0):
            remaining = line.ordered_qty - (line.picked_qty or 0)
            task = Task(
                tenant_id=current_user.tenant_id,
                warehouse_id=order.warehouse_id,
                task_type=TaskType.pick,
                status=TaskStatus.created,
                sku_id=line.sku_id,
                quantity=remaining,
                zone=None,
                priority=order.priority or 2,
            )
            db.add(task)
            task_list.append(task)
            tasks_created += 1

    await db.flush()

    # Optimize pick path: sort tasks by location (zone → aisle → rack → bin)
    loc_ids = [t.from_location_id for t in task_list if t.from_location_id]
    if loc_ids:
        loc_result = await db.execute(select(Location).where(Location.id.in_(loc_ids)))
        loc_map = {loc.id: loc for loc in loc_result.scalars().all()}
        task_list.sort(key=lambda t: (
            getattr(loc_map.get(t.from_location_id), 'zone', '') or '',
            getattr(loc_map.get(t.from_location_id), 'aisle', '') or '',
            getattr(loc_map.get(t.from_location_id), 'rack', '') or '',
            getattr(loc_map.get(t.from_location_id), 'bin_code', '') or '',
        ))
        for i, t in enumerate(task_list):
            t.payload = {**(t.payload or {}), "path_sequence": i + 1}

    await db.commit()
    return {"status": "ok", "tasks_created": tasks_created}


# ── Allocation ────────────────────────────────────────────────────────────────

@router.post("/orders/{order_id}/allocate", response_model=dict)
async def allocate_order(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    svc: OutboundService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> dict:
    try:
        result = await svc.allocate_order(order_id, current_user.tenant_id, performed_by=current_user.user_id)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    await db.commit()
    return result


@router.post("/orders/{order_id}/cancel", response_model=dict)
async def cancel_order(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.outbound import SalesOrder
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    order = await db.get(SalesOrder, order_id)
    if order is None or order.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    order.status = "cancelled"
    await db.commit()
    return {"status": "cancelled", "order_id": str(order_id)}


@router.post("/orders/{order_id}/deallocate", response_model=dict)
async def deallocate_order(
    order_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.outbound import Allocation, OrderLine, SalesOrder
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    order = await db.get(SalesOrder, order_id)
    if order is None or order.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    # Delete allocations for this order
    allocs = await db.execute(
        select(Allocation).where(Allocation.order_id == order_id)
    )
    count = 0
    for alloc in allocs.scalars().all():
        await db.delete(alloc)
        count += 1
    # Reset order line allocated_qty
    lines = await db.execute(
        select(OrderLine).where(OrderLine.order_id == order_id)
    )
    for line in lines.scalars().all():
        line.allocated_qty = 0
    order.status = "new"
    await db.commit()
    return {"deallocated": count, "order_id": str(order_id)}


# ── Shipments ─────────────────────────────────────────────────────────────────


@router.get("/shipments", response_model=dict)
async def list_shipments(
    status: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.outbound import Shipment
    q = select(Shipment).where(Shipment.tenant_id == current_user.tenant_id)
    if status:
        q = q.where(Shipment.status == status)
    q = q.order_by(Shipment.shipped_at.desc().nulls_last())
    result = await db.execute(q)
    shipments = result.scalars().all()
    return {"data": [ShipmentOut.model_validate(s).model_dump() for s in shipments]}


@router.post("/orders/{order_id}/dispatch", response_model=dict)
async def dispatch_order(
    order_id: uuid.UUID,
    body: ShipmentCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: OutboundService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    try:
        shipment = await svc.ship_order(
            order_id=order_id,
            tenant_id=current_user.tenant_id,
            carrier=body.carrier,
            tracking_number=body.tracking_number,
            performed_by=current_user.user_id,
        )
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    await db.commit()
    await db.refresh(shipment)
    return {"status": "dispatched", "shipment": ShipmentOut.model_validate(shipment).model_dump()}


@router.post("/shipments", response_model=ShipmentOut, status_code=201)
async def create_shipment(
    body: ShipmentCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: OutboundService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> ShipmentOut:
    try:
        shipment = await svc.ship_order(
            order_id=body.order_id,
            tenant_id=current_user.tenant_id,
            carrier=body.carrier,
            tracking_number=body.tracking_number,
            performed_by=current_user.user_id,
        )
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    await db.commit()
    await db.refresh(shipment)
    return ShipmentOut.model_validate(shipment)


# ── Waves ──────────────────────────────────────────────────────────────────────


class WaveCreate(PydanticBaseModel):
    order_ids: list[uuid.UUID]
    name: str | None = None
    zone: str | None = None


class WaveOut(PydanticBaseModel):
    id: uuid.UUID
    name: str | None
    status: str
    zone: str | None
    created_at: datetime
    model_config = {"from_attributes": True}


@router.post("/waves", response_model=dict, status_code=201)
async def create_wave(
    body: WaveCreate,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    from app.models.outbound import Wave, SalesOrder
    from app.models.master import Warehouse

    wh = await db.execute(
        select(Warehouse).where(Warehouse.tenant_id == current_user.tenant_id).limit(1)
    )
    warehouse = wh.scalars().first()
    if not warehouse:
        raise HTTPException(status_code=422, detail="no_warehouse")

    wave = Wave(
        tenant_id=current_user.tenant_id,
        warehouse_id=warehouse.id,
        name=body.name or f"Wave-{datetime.now().strftime('%H%M')}",
        zone=body.zone,
        status="planned",
    )
    db.add(wave)
    await db.flush()

    for oid in body.order_ids[:50]:
        order = await db.get(SalesOrder, oid)
        if order and order.tenant_id == current_user.tenant_id:
            order.wave_id = wave.id

    await db.commit()
    await db.refresh(wave)
    return {"data": WaveOut.model_validate(wave).model_dump()}


@router.get("/waves", response_model=dict)
async def list_waves(
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.outbound import Wave

    result = await db.execute(
        select(Wave).where(Wave.tenant_id == current_user.tenant_id).order_by(Wave.created_at.desc())
    )
    waves = result.scalars().all()
    return {"data": [WaveOut.model_validate(w).model_dump() for w in waves]}


@router.get("/waves/{wave_id}", response_model=dict)
async def get_wave(
    wave_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.outbound import Wave, SalesOrder

    wave = await db.get(Wave, wave_id)
    if wave is None or wave.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    orders = await db.execute(
        select(SalesOrder).where(SalesOrder.wave_id == wave_id)
    )
    order_list = orders.scalars().all()
    return {
        "wave": WaveOut.model_validate(wave).model_dump(),
        "orders": [
            {"id": str(o.id), "order_number": o.order_number, "customer_code": o.customer_code, "status": o.status}
            for o in order_list
        ],
    }


@router.post("/waves/{wave_id}/release", response_model=dict)
async def release_wave_batch(
    wave_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.outbound import Wave, SalesOrder, OrderLine
    from app.models.tasks import Task, TaskStatus, TaskType

    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    wave = await db.get(Wave, wave_id)
    if wave is None or wave.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")

    from app.models.master import Location

    orders = await db.execute(select(SalesOrder).where(SalesOrder.wave_id == wave_id))
    tasks_created = 0
    task_list: list[Task] = []
    for order in orders.scalars().all():
        lines = await db.execute(select(OrderLine).where(OrderLine.order_id == order.id))
        for line in lines.scalars().all():
            remaining = line.ordered_qty - (line.picked_qty or 0)
            if remaining > 0:
                task = Task(
                    tenant_id=current_user.tenant_id,
                    warehouse_id=wave.warehouse_id,
                    task_type=TaskType.pick,
                    status=TaskStatus.created,
                    sku_id=line.sku_id,
                    quantity=remaining,
                    zone=wave.zone,
                    priority=order.priority or 2,
                    reference_type="wave",
                    reference_id=wave.id,
                )
                db.add(task)
                task_list.append(task)
                tasks_created += 1

    await db.flush()

    # Optimize pick path: sort tasks by location (zone → aisle → rack → bin)
    loc_ids = [t.from_location_id for t in task_list if t.from_location_id]
    if loc_ids:
        loc_result = await db.execute(select(Location).where(Location.id.in_(loc_ids)))
        loc_map = {loc.id: loc for loc in loc_result.scalars().all()}
        task_list.sort(key=lambda t: (
            getattr(loc_map.get(t.from_location_id), 'zone', '') or '',
            getattr(loc_map.get(t.from_location_id), 'aisle', '') or '',
            getattr(loc_map.get(t.from_location_id), 'rack', '') or '',
            getattr(loc_map.get(t.from_location_id), 'bin_code', '') or '',
        ))
        for i, t in enumerate(task_list):
            t.payload = {**(t.payload or {}), "path_sequence": i + 1}

    wave.status = "released"
    await db.commit()
    return {"status": "released", "tasks_created": tasks_created}
