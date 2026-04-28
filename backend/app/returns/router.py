import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.database import get_db
from app.models.returns import Rma, RmaLine
from app.returns.schemas import DispositionRequest, RmaCreate, RmaOut
from app.returns.service import ReturnService

router = APIRouter(prefix="/rmas", tags=["returns"])


def _svc(db: AsyncSession = Depends(get_db)) -> ReturnService:
    return ReturnService(db)


@router.post("", response_model=RmaOut, status_code=201)
async def create_rma(
    body: RmaCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: ReturnService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> RmaOut:
    rma = await svc.create_rma(
        tenant_id=current_user.tenant_id,
        rma_number=body.rma_number,
        customer_code=body.customer_code,
        original_order_id=body.original_order_id,
        reason=body.reason,
        lines=[{"sku_id": l.sku_id, "quantity": l.quantity} for l in body.lines],
    )
    await db.commit()
    await db.refresh(rma)
    return RmaOut.model_validate(rma)


@router.get("", response_model=dict)
async def list_rmas(
    status: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    svc: ReturnService = Depends(_svc),
) -> dict:
    items = await svc.list_rmas(current_user.tenant_id, status)
    return {"data": [RmaOut.model_validate(i).model_dump() for i in items]}


@router.get("/{rma_id}", response_model=RmaOut)
async def get_rma(
    rma_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    svc: ReturnService = Depends(_svc),
) -> RmaOut:
    rma = await svc.get_rma(rma_id)
    if rma is None or rma.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    return RmaOut.model_validate(rma)


@router.post("/{rma_id}/receive", response_model=RmaOut)
async def receive_rma(
    rma_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    svc: ReturnService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> RmaOut:
    rma = await db.get(Rma, rma_id)
    if rma is None or rma.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    try:
        rma = await svc.receive_rma(rma_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    await db.commit()
    await db.refresh(rma)
    return RmaOut.model_validate(rma)


@router.post("/{rma_id}/lines/{line_id}/disposition")
async def set_disposition(
    rma_id: uuid.UUID,
    line_id: uuid.UUID,
    body: DispositionRequest,
    current_user: CurrentUser = Depends(get_current_user),
    svc: ReturnService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> dict:
    line = await db.get(RmaLine, line_id)
    if line is None or line.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    try:
        result = await svc.set_disposition(
            rma_line_id=line_id,
            disposition=body.disposition,
            location_id=body.location_id,
            warehouse_id=body.warehouse_id,
            performed_by=current_user.user_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    await db.commit()
    return result
