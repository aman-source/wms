import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.database import get_db
from app.cycle_count.schemas import ApproveResult, CountResult, CountSubmit, CycleCountJobCreate, CycleCountJobOut
from app.cycle_count.service import CycleCountService, get_all_jobs, get_job

router = APIRouter(prefix="/cycle-counts", tags=["cycle-count"])


def _svc(db: AsyncSession = Depends(get_db)) -> CycleCountService:
    return CycleCountService(db)


@router.post("", response_model=CycleCountJobOut, status_code=201)
async def create_count_job(
    body: CycleCountJobCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: CycleCountService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> CycleCountJobOut:
    wh_id = body.warehouse_id
    if wh_id is None:
        from app.models.master import Warehouse
        from sqlalchemy import select as sel
        r = await db.execute(sel(Warehouse).where(Warehouse.tenant_id == current_user.tenant_id).limit(1))
        wh = r.scalars().first()
        wh_id = wh.id if wh else None
    job = await svc.create_count_job(
        tenant_id=current_user.tenant_id,
        warehouse_id=wh_id,
        location_ids=body.location_ids,
        zone=body.zone,
    )
    await db.commit()
    return CycleCountJobOut(
        id=job.id,
        status=job.status,
        location_ids=job.location_ids,
        task_ids=job.task_ids,
        zone=job.zone,
        created_at=job.created_at,
    )


@router.get("", response_model=dict)
async def list_count_jobs(
    current_user: CurrentUser = Depends(get_current_user),
) -> dict:
    jobs = get_all_jobs(current_user.tenant_id)
    data = []
    for j in jobs:
        variance_count = sum(1 for ln in j.lines if ln.variance is not None and ln.variance != 0)
        data.append(CycleCountJobOut(
            id=j.id,
            status=j.status,
            location_ids=j.location_ids,
            task_ids=j.task_ids,
            zone=j.zone,
            created_at=j.created_at,
            variance_count=variance_count,
            lines=[{
                "location_id": str(ln.location_id),
                "sku_id": str(ln.sku_id),
                "system_qty": ln.system_qty,
                "counted_qty": ln.counted_qty,
                "variance": ln.variance,
            } for ln in j.lines],
        ).model_dump())
    return {"data": data}


@router.get("/{job_id}", response_model=CycleCountJobOut)
async def get_count_job(
    job_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
) -> CycleCountJobOut:
    job = get_job(job_id)
    if not job or job.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    variance_count = sum(1 for ln in job.lines if ln.variance is not None and ln.variance != 0)
    return CycleCountJobOut(
        id=job.id,
        status=job.status,
        location_ids=job.location_ids,
        task_ids=job.task_ids,
        zone=job.zone,
        created_at=job.created_at,
        variance_count=variance_count,
        lines=[{
            "location_id": str(ln.location_id),
            "sku_id": str(ln.sku_id),
            "system_qty": ln.system_qty,
            "counted_qty": ln.counted_qty,
            "variance": ln.variance,
        } for ln in job.lines],
    )


@router.post("/{job_id}/submit", response_model=CountResult)
async def submit_count(
    job_id: uuid.UUID,
    body: CountSubmit,
    current_user: CurrentUser = Depends(get_current_user),
    svc: CycleCountService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> CountResult:
    result = await svc.submit_count(
        tenant_id=current_user.tenant_id,
        job_id=job_id,
        location_id=body.location_id,
        sku_id=body.sku_id,
        counted_qty=body.counted_qty,
        performed_by=current_user.user_id,
    )
    await db.commit()
    return CountResult(
        location_id=body.location_id,
        sku_id=body.sku_id,
        system_qty=result["system_qty"],
        counted_qty=result["counted_qty"],
        variance=result["variance"],
        adjusted=result["adjusted"],
    )


@router.post("/{job_id}/approve", response_model=ApproveResult)
async def approve_count(
    job_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    svc: CycleCountService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> ApproveResult:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    try:
        result = await svc.approve_count(
            tenant_id=current_user.tenant_id,
            job_id=job_id,
            approved_by=current_user.user_id,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    await db.commit()
    return ApproveResult(
        adjustment_count=result["adjustment_count"],
        adjustment_task_ids=result["adjustment_task_ids"],
    )
