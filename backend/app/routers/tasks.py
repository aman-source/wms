"""Task endpoints — worker and supervisor."""
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.database import get_db
from app.models.tasks import Task, TaskStatus, TaskType
from app.tasks.engine import TaskEngine

router = APIRouter(prefix="/tasks", tags=["tasks"])


class CompleteTaskRequest(BaseModel):
    client_uuid: uuid.UUID
    scanned_location: str | None = None
    scanned_sku: str | None = None
    quantity: int | None = None
    batch_no: str | None = None
    serial_no: str | None = None


class ReassignRequest(BaseModel):
    user_id: uuid.UUID
    client_uuid: uuid.UUID | None = None


class RaiseExceptionRequest(BaseModel):
    type: str = "unknown"
    note: str = ""


class CancelTaskRequest(BaseModel):
    reason: str = ""


class CreateTaskRequest(BaseModel):
    task_type: str
    client_uuid: uuid.UUID
    zone: str | None = None
    sku_id: uuid.UUID | None = None
    from_location_id: uuid.UUID | None = None
    to_location_id: uuid.UUID | None = None
    quantity: int | None = None
    priority: int = 5


class BulkCancelRequest(BaseModel):
    task_ids: list[uuid.UUID]
    reason: str = ""


class BulkReassignRequest(BaseModel):
    task_ids: list[uuid.UUID]
    user_id: uuid.UUID


class TaskOut(BaseModel):
    id: uuid.UUID
    task_type: str
    status: str
    zone: str | None
    sku_id: uuid.UUID | None
    from_location_id: uuid.UUID | None
    to_location_id: uuid.UUID | None
    quantity: int | None
    priority: int

    model_config = {"from_attributes": True}


def _engine(db: AsyncSession = Depends(get_db)) -> TaskEngine:
    return TaskEngine(db)


async def _enrich_maps(db: AsyncSession, tasks: list) -> tuple[dict, dict]:
    """Return (sku_id -> sku_code, location_id -> bin_code) maps for a task list."""
    from app.models.master import Location, SkuMaster

    sku_ids = {t.sku_id for t in tasks if t.sku_id}
    loc_ids = {t.from_location_id for t in tasks if t.from_location_id} | \
              {t.to_location_id for t in tasks if t.to_location_id}

    sku_map: dict = {}
    if sku_ids:
        res = await db.execute(select(SkuMaster).where(SkuMaster.id.in_(sku_ids)))
        sku_map = {s.id: s.sku_code for s in res.scalars()}

    loc_map: dict = {}
    if loc_ids:
        res = await db.execute(select(Location).where(Location.id.in_(loc_ids)))
        loc_map = {l.id: l.bin_code for l in res.scalars()}

    return sku_map, loc_map


# ── Worker endpoints ──────────────────────────────────────────────────────────

@router.get("/me", response_model=dict)
async def my_tasks(
    status: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    q = select(Task).where(
        Task.tenant_id == current_user.tenant_id,
        Task.assigned_to == current_user.user_id,
    )
    if status:
        q = q.where(Task.status == status)
    result = await db.execute(q.order_by(Task.priority.desc(), Task.created_at.asc()))
    tasks = result.scalars().all()
    sku_map, loc_map = await _enrich_maps(db, tasks)
    rows = []
    for t in tasks:
        d = TaskOut.model_validate(t).model_dump()
        d["sku_code"] = sku_map.get(t.sku_id)
        d["from_bin_code"] = loc_map.get(t.from_location_id)
        d["to_bin_code"] = loc_map.get(t.to_location_id)
        rows.append(d)
    return {"data": rows}


@router.get("/me/stats", response_model=dict)
async def my_stats(
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from datetime import datetime, timezone, timedelta
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)

    # Tasks completed today
    completed = await db.execute(
        select(Task).where(
            Task.tenant_id == current_user.tenant_id,
            Task.assigned_to == current_user.user_id,
            Task.status == TaskStatus.completed,
            Task.completed_at >= today_start,
        )
    )
    completed_tasks = completed.scalars().all()
    completed_count = len(completed_tasks)

    # Picks per hour (tasks completed in last hour)
    one_hour_ago = datetime.now(timezone.utc) - timedelta(hours=1)
    recent = [t for t in completed_tasks if t.completed_at and t.completed_at >= one_hour_ago]
    picks_per_hour = len(recent)

    # Exceptions raised today
    exceptions = await db.execute(
        select(Task).where(
            Task.tenant_id == current_user.tenant_id,
            Task.assigned_to == current_user.user_id,
            Task.status == TaskStatus.exception,
            Task.created_at >= today_start,
        )
    )
    exception_count = len(exceptions.scalars().all())

    # Avg completion time (minutes) for today's tasks
    times = []
    for t in completed_tasks:
        if t.started_at and t.completed_at:
            delta = (t.completed_at - t.started_at).total_seconds() / 60
            times.append(delta)
    avg_time = round(sum(times) / len(times), 1) if times else 0

    return {
        "completed_today": completed_count,
        "picks_per_hour": picks_per_hour,
        "exceptions_today": exception_count,
        "avg_completion_minutes": avg_time,
    }


@router.get("/me/history", response_model=dict)
async def my_history(
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from datetime import datetime, timezone, timedelta
    cutoff = datetime.now(timezone.utc) - timedelta(hours=24)
    result = await db.execute(
        select(Task).where(
            Task.tenant_id == current_user.tenant_id,
            Task.assigned_to == current_user.user_id,
            Task.status.in_([TaskStatus.completed, TaskStatus.cancelled]),
            Task.completed_at >= cutoff,
        ).order_by(Task.completed_at.desc())
    )
    tasks = result.scalars().all()
    sku_map, loc_map = await _enrich_maps(db, tasks)
    rows = []
    for t in tasks:
        d = TaskOut.model_validate(t).model_dump()
        d["sku_code"] = sku_map.get(t.sku_id)
        d["from_bin_code"] = loc_map.get(t.from_location_id)
        d["to_bin_code"] = loc_map.get(t.to_location_id)
        d["completed_at"] = t.completed_at.isoformat() if t.completed_at else None
        rows.append(d)
    return {"data": rows}


# DEPRECATED — use POST /tasks/next/claim instead
@router.get("/next", response_model=dict)
async def claim_next(
    types: str = "pick",
    zone: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    engine: TaskEngine = Depends(_engine),
    db: AsyncSession = Depends(get_db),
) -> dict:
    task_types = [TaskType(t.strip()) for t in types.split(",")]
    task = await engine.claim_next_task(current_user.user_id, task_types, zone, tenant_id=current_user.tenant_id)
    await db.commit()
    if task is None:
        return {"data": None}
    return {"data": TaskOut.model_validate(task).model_dump()}


class ClaimRequest(BaseModel):
    types: list[str] = ["pick"]
    zone: str | None = None


@router.post("/next/claim", response_model=dict)
async def claim_next_task_post(
    body: ClaimRequest = ClaimRequest(),
    current_user: CurrentUser = Depends(get_current_user),
    engine: TaskEngine = Depends(_engine),
    db: AsyncSession = Depends(get_db),
) -> dict:
    task_types = []
    for t in body.types:
        try:
            task_types.append(TaskType(t))
        except ValueError:
            continue
    if not task_types:
        task_types = [TaskType.pick]
    task = await engine.claim_next_task(
        current_user.user_id,
        task_types,
        body.zone,
        tenant_id=current_user.tenant_id,
    )
    await db.commit()
    if task is None:
        return {"task": None}
    return {"task": TaskOut.model_validate(task).model_dump()}


@router.post("/{task_id}/start", response_model=dict)
async def start_task(
    task_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    task = await db.get(Task, task_id)
    if task is None or task.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    if task.status != TaskStatus.assigned:
        raise HTTPException(status_code=422, detail="task_not_assigned")
    task.status = TaskStatus.in_progress
    await db.commit()
    return {"id": str(task.id), "status": task.status.value}


@router.post("/{task_id}/complete", response_model=dict)
async def complete_task(
    task_id: uuid.UUID,
    body: CompleteTaskRequest,
    current_user: CurrentUser = Depends(get_current_user),
    engine: TaskEngine = Depends(_engine),
    db: AsyncSession = Depends(get_db),
) -> dict:
    try:
        result = await engine.complete_task(
            task_id,
            body.client_uuid,
            body.model_dump(exclude_none=True),
        )
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    await db.commit()
    return result


@router.post("/{task_id}/exception", response_model=dict)
async def raise_exception(
    task_id: uuid.UUID,
    body: RaiseExceptionRequest,
    current_user: CurrentUser = Depends(get_current_user),
    engine: TaskEngine = Depends(_engine),
    db: AsyncSession = Depends(get_db),
) -> dict:
    task = await db.get(Task, task_id)
    if task is None or task.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    try:
        await engine.raise_exception(task_id, body.type, body.note)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    await db.commit()
    return {"status": "exception_raised"}


@router.post("/{task_id}/resolve-exception", response_model=dict)
async def resolve_exception(
    task_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    task = await db.get(Task, task_id)
    if task is None or task.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    if task.status != TaskStatus.exception:
        raise HTTPException(status_code=400, detail="task_not_in_exception")
    task.status = TaskStatus.completed
    await db.flush()
    await db.commit()
    return {"status": "resolved", "task_id": str(task_id)}


# ── Supervisor endpoints ──────────────────────────────────────────────────────

@router.get("/{task_id}", response_model=dict)
async def get_task(
    task_id: uuid.UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    task = await db.get(Task, task_id)
    if task is None or task.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    sku_map, loc_map = await _enrich_maps(db, [task])
    d = TaskOut.model_validate(task).model_dump()
    d["sku_code"] = sku_map.get(task.sku_id)
    d["from_bin_code"] = loc_map.get(task.from_location_id)
    d["to_bin_code"] = loc_map.get(task.to_location_id)
    return d


@router.post("", response_model=dict, status_code=201)
async def create_task(
    body: CreateTaskRequest,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Create a new task (supervisor/admin only)."""
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    try:
        task_type = TaskType(body.task_type)
    except ValueError:
        raise HTTPException(status_code=422, detail="invalid_task_type")

    from app.models.master import Warehouse
    res = await db.execute(
        select(Warehouse).where(Warehouse.tenant_id == current_user.tenant_id).limit(1)
    )
    warehouse = res.scalars().first()
    if warehouse is None:
        raise HTTPException(status_code=404, detail="no_warehouse")

    task = Task(
        tenant_id=current_user.tenant_id,
        warehouse_id=warehouse.id,
        task_type=task_type,
        status=TaskStatus.created,
        priority=body.priority,
        zone=body.zone,
        sku_id=body.sku_id,
        from_location_id=body.from_location_id,
        to_location_id=body.to_location_id,
        quantity=body.quantity,
        client_uuid=body.client_uuid,
    )
    db.add(task)
    await db.commit()
    await db.refresh(task)
    return {"data": TaskOut.model_validate(task).model_dump()}


@router.post("/bulk/cancel", response_model=dict)
async def bulk_cancel_tasks(
    body: BulkCancelRequest,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    terminal = {TaskStatus.completed, TaskStatus.cancelled, TaskStatus.closed}
    count = 0
    for task_id in body.task_ids[:100]:
        task = await db.get(Task, task_id)
        if task is None or task.tenant_id != current_user.tenant_id:
            continue
        if task.status in terminal:
            continue
        task.status = TaskStatus.cancelled
        count += 1
    await db.commit()
    return {"cancelled": count}


@router.post("/bulk/reassign", response_model=dict)
async def bulk_reassign_tasks(
    body: BulkReassignRequest,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    from app.models.master import User as UserModel
    target = await db.get(UserModel, body.user_id)
    if target is None or target.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="user_not_found")
    terminal = {TaskStatus.completed, TaskStatus.cancelled, TaskStatus.closed}
    count = 0
    for task_id in body.task_ids[:100]:
        task = await db.get(Task, task_id)
        if task is None or task.tenant_id != current_user.tenant_id:
            continue
        if task.status in terminal:
            continue
        task.assigned_to = body.user_id
        task.status = TaskStatus.assigned
        count += 1
    await db.commit()
    return {"reassigned": count}


class BulkPriorityRequest(BaseModel):
    task_ids: list[uuid.UUID]
    priority: int


@router.post("/bulk/priority", response_model=dict)
async def bulk_update_priority(
    body: BulkPriorityRequest,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    if body.priority < 1 or body.priority > 5:
        raise HTTPException(status_code=422, detail="priority_out_of_range")
    terminal = {TaskStatus.completed, TaskStatus.cancelled, TaskStatus.closed}
    count = 0
    for task_id in body.task_ids[:100]:
        task = await db.get(Task, task_id)
        if task is None or task.tenant_id != current_user.tenant_id:
            continue
        if task.status in terminal:
            continue
        task.priority = body.priority
        count += 1
    await db.commit()
    return {"updated": count}


@router.get("", response_model=dict)
async def list_tasks(
    zone: str | None = None,
    status: str | None = None,
    task_type: str | None = None,
    assigned_to: uuid.UUID | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    q = select(Task).where(Task.tenant_id == current_user.tenant_id)
    if zone:
        q = q.where(Task.zone == zone)
    if status:
        q = q.where(Task.status == status)
    if task_type:
        q = q.where(Task.task_type == task_type)
    if assigned_to:
        q = q.where(Task.assigned_to == assigned_to)
    result = await db.execute(
        q.order_by(Task.priority.desc(), Task.created_at.asc()).limit(limit).offset(offset)
    )
    tasks = result.scalars().all()
    sku_map, loc_map = await _enrich_maps(db, tasks)
    rows = []
    for t in tasks:
        d = TaskOut.model_validate(t).model_dump()
        d["sku_code"] = sku_map.get(t.sku_id)
        d["from_bin_code"] = loc_map.get(t.from_location_id)
        d["to_bin_code"] = loc_map.get(t.to_location_id)
        rows.append(d)
    return {"data": rows, "meta": {"limit": limit, "offset": offset}}


@router.post("/{task_id}/reassign", response_model=dict)
async def reassign_task(
    task_id: uuid.UUID,
    body: ReassignRequest,
    current_user: CurrentUser = Depends(get_current_user),
    engine: TaskEngine = Depends(_engine),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    task = await db.get(Task, task_id)
    if task is None or task.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    try:
        await engine.reassign_task(task_id, body.user_id)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    await db.commit()
    return {"status": "reassigned"}


@router.post("/{task_id}/cancel", response_model=dict)
async def cancel_task(
    task_id: uuid.UUID,
    body: CancelTaskRequest,
    current_user: CurrentUser = Depends(get_current_user),
    engine: TaskEngine = Depends(_engine),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    task = await db.get(Task, task_id)
    if task is None or task.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    try:
        await engine.cancel_task(task_id, body.reason)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    await db.commit()
    return {"status": "cancelled"}
