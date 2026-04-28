import uuid
from datetime import datetime

from pydantic import BaseModel


class RmaLineCreate(BaseModel):
    sku_id: uuid.UUID
    quantity: int


class RmaLineOut(BaseModel):
    id: uuid.UUID
    sku_id: uuid.UUID
    quantity: int
    disposition: str | None = None

    model_config = {"from_attributes": True}


class RmaCreate(BaseModel):
    rma_number: str
    customer_code: str
    original_order_id: uuid.UUID | None = None
    reason: str | None = None
    lines: list[RmaLineCreate] = []


class RmaOut(BaseModel):
    id: uuid.UUID
    rma_number: str
    customer_code: str
    original_order_id: uuid.UUID | None
    reason: str | None
    status: str
    created_at: datetime
    lines: list[RmaLineOut] = []

    model_config = {"from_attributes": True}


class DispositionRequest(BaseModel):
    disposition: str           # "restock" | "scrap"
    location_id: uuid.UUID     # putaway target (restock) or scrap bin
    warehouse_id: uuid.UUID
