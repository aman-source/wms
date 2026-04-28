import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.database import get_db
from app.inbound.schemas import (
    AsnCreate,
    AsnOut,
    PurchaseOrderCreate,
    PurchaseOrderOut,
    ReceiveCreate,
    ReceiveResult,
)
from app.inbound.service import InboundService

router = APIRouter(tags=["inbound"])


def _svc(db: AsyncSession = Depends(get_db)) -> InboundService:
    return InboundService(db)


# ── Purchase Orders ───────────────────────────────────────────────────────────

@router.post("/purchase-orders", response_model=PurchaseOrderOut, status_code=201)
async def create_po(
    body: PurchaseOrderCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: InboundService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> PurchaseOrderOut:
    po = await svc.create_po(
        tenant_id=current_user.tenant_id,
        po_number=body.po_number,
        supplier_code=body.supplier_code,
        expected_date=body.expected_date,
        lines=[{"sku_id": l.sku_id, "ordered_qty": l.ordered_qty} for l in body.lines],
    )
    await db.commit()
    await db.refresh(po)
    return PurchaseOrderOut.model_validate(po)


@router.get("/purchase-orders", response_model=dict)
async def list_pos(
    status: str | None = None,
    supplier: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    svc: InboundService = Depends(_svc),
) -> dict:
    items = await svc.list_pos(current_user.tenant_id, status, supplier)
    return {"data": [PurchaseOrderOut.model_validate(i).model_dump() for i in items]}


@router.get("/purchase-orders/{po_id}", response_model=PurchaseOrderOut)
async def get_po(
    po_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    svc: InboundService = Depends(_svc),
) -> PurchaseOrderOut:
    po = await svc.get_po(po_id)
    if po is None or po.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    return PurchaseOrderOut.model_validate(po)


# ── ASNs ──────────────────────────────────────────────────────────────────────

@router.post("/asns", response_model=AsnOut, status_code=201)
async def create_asn(
    body: AsnCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: InboundService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> AsnOut:
    asn = await svc.create_asn(
        tenant_id=current_user.tenant_id,
        asn_number=body.asn_number,
        supplier_code=body.supplier_code,
        po_id=body.po_id,
        eta=body.eta,
    )
    await db.commit()
    await db.refresh(asn)
    return AsnOut.model_validate(asn)


@router.get("/asns", response_model=dict)
async def list_asns(
    status: str | None = None,
    supplier: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    svc: InboundService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.inbound import PurchaseOrder
    from sqlalchemy import select
    items = await svc.list_asns(current_user.tenant_id, status, supplier)
    # Bulk-load po_number for all ASNs that have a po_id
    po_ids = [i.po_id for i in items if i.po_id]
    po_map: dict = {}
    if po_ids:
        result = await db.execute(select(PurchaseOrder).where(PurchaseOrder.id.in_(po_ids)))
        for po in result.scalars().all():
            po_map[po.id] = po.po_number
    data = []
    for i in items:
        row = AsnOut.model_validate(i).model_dump()
        row["po_number"] = po_map.get(i.po_id) if i.po_id else None
        data.append(row)
    return {"data": data}


@router.get("/asns/{asn_id}", response_model=AsnOut)
async def get_asn(
    asn_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    svc: InboundService = Depends(_svc),
) -> AsnOut:
    from app.models.inbound import Asn
    from sqlalchemy import select
    stmt = select(Asn).where(Asn.id == asn_id, Asn.tenant_id == current_user.tenant_id)
    result = await svc.db.execute(stmt)
    asn = result.scalar_one_or_none()
    if asn is None:
        raise HTTPException(status_code=404, detail="not_found")
    return AsnOut.model_validate(asn)


@router.get("/asns/{asn_id}/receiving", response_model=dict)
async def get_asn_receiving(
    asn_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    svc: InboundService = Depends(_svc),
) -> dict:
    from app.models.inbound import Receiving
    from sqlalchemy import select
    result = await svc.db.execute(
        select(Receiving).where(Receiving.asn_id == asn_id, Receiving.tenant_id == current_user.tenant_id)
    )
    records = result.scalars().all()
    return {"data": [
        {
            "id": str(r.id),
            "sku_id": str(r.sku_id),
            "received_qty": r.received_qty,
            "discrepancy_qty": r.discrepancy_qty,
            "discrepancy_reason": r.discrepancy_reason,
            "dock_id": r.dock_id,
            "received_at": r.received_at.isoformat() if r.received_at else None,
        }
        for r in records
    ]}


@router.post("/asns/{asn_id}/generate-putaway")
async def generate_putaway(
    asn_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.inbound import Asn, Receiving
    from app.models.tasks import Task, TaskStatus, TaskType

    from app.models.master import Warehouse

    asn = await db.get(Asn, asn_id)
    if asn is None or asn.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")

    # Resolve warehouse
    wh_result = await db.execute(
        select(Warehouse).where(Warehouse.tenant_id == current_user.tenant_id).limit(1)
    )
    warehouse = wh_result.scalars().first()
    if warehouse is None:
        raise HTTPException(status_code=422, detail="no_warehouse")

    result = await db.execute(
        select(Receiving).where(Receiving.asn_id == asn_id, Receiving.tenant_id == current_user.tenant_id)
    )
    lines = result.scalars().all()

    tasks_created = 0
    for line in lines:
        if line.received_qty and line.received_qty > 0:
            task = Task(
                tenant_id=current_user.tenant_id,
                warehouse_id=warehouse.id,
                task_type=TaskType.putaway,
                status=TaskStatus.created,
                sku_id=line.sku_id,
                quantity=line.received_qty,
                zone=None,
                priority=2,
            )
            db.add(task)
            tasks_created += 1

    await db.flush()
    await db.commit()
    return {"status": "ok", "tasks_created": tasks_created}


# ── Receiving ─────────────────────────────────────────────────────────────────

@router.post("/receiving", response_model=ReceiveResult, status_code=201)
async def receive_goods(
    body: ReceiveCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: InboundService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> ReceiveResult:
    # Need warehouse_id — get from ASN → PO or from user's primary warehouse
    warehouse_id = await _resolve_warehouse(body, current_user, db)

    result = await svc.receive(
        tenant_id=current_user.tenant_id,
        warehouse_id=warehouse_id,
        asn_id=body.asn_id,
        po_id=body.po_id,
        dock_id=body.dock_id,
        lines=[l.model_dump() for l in body.lines],
        performed_by=current_user.user_id,
    )
    await db.commit()
    return ReceiveResult(**result)


async def _resolve_warehouse(body: ReceiveCreate, current_user: CurrentUser, db: AsyncSession) -> uuid.UUID:
    """Resolve warehouse_id from ASN → PO → user's primary warehouse."""
    from sqlalchemy import select
    from app.models.inbound import Asn, PurchaseOrder
    from app.models.master import User

    if body.asn_id:
        asn = await db.get(Asn, body.asn_id)
        if asn and asn.po_id:
            po = await db.get(PurchaseOrder, asn.po_id)
            if po:
                # PO doesn't have warehouse_id — fall through to user
                pass

    # Fall back to user's primary warehouse
    from app.models.master import User as UserModel
    user = await db.get(UserModel, current_user.user_id)
    if user and user.primary_warehouse_id:
        return user.primary_warehouse_id

    # Last resort: first warehouse for tenant
    from app.models.master import Warehouse
    result = await db.execute(
        select(Warehouse).where(
            Warehouse.tenant_id == current_user.tenant_id,
            Warehouse.active == True,  # noqa: E712
        ).limit(1)
    )
    wh = result.scalar_one_or_none()
    if wh:
        return wh.id

    raise HTTPException(status_code=422, detail="cannot_resolve_warehouse")
