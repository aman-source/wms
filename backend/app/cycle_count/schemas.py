import uuid
from pydantic import BaseModel


class CycleCountJobCreate(BaseModel):
    warehouse_id: uuid.UUID | None = None
    location_ids: list[uuid.UUID]  # bins to count
    zone: str | None = None


class CycleCountJobOut(BaseModel):
    id: uuid.UUID
    status: str
    location_ids: list[uuid.UUID]
    task_ids: list[uuid.UUID]
    zone: str | None = None
    created_at: str | None = None
    variance_count: int = 0
    lines: list[dict] = []


class CountSubmit(BaseModel):
    job_id: uuid.UUID
    location_id: uuid.UUID
    sku_id: uuid.UUID
    counted_qty: int


class CountResult(BaseModel):
    location_id: uuid.UUID
    sku_id: uuid.UUID
    system_qty: int
    counted_qty: int
    variance: int
    adjusted: bool


class ApproveResult(BaseModel):
    adjustment_count: int
    adjustment_task_ids: list[str]
