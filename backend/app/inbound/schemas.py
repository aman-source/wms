import uuid
from datetime import datetime

from pydantic import BaseModel


class PoLineCreate(BaseModel):
    sku_id: uuid.UUID
    ordered_qty: int


class PoLineOut(BaseModel):
    id: uuid.UUID
    sku_id: uuid.UUID
    ordered_qty: int
    received_qty: int

    model_config = {"from_attributes": True}


class PurchaseOrderCreate(BaseModel):
    po_number: str
    supplier_code: str
    expected_date: datetime | None = None
    lines: list[PoLineCreate]


class PurchaseOrderOut(BaseModel):
    id: uuid.UUID
    po_number: str
    supplier_code: str
    status: str
    expected_date: datetime | None
    created_at: datetime
    lines: list[PoLineOut] = []

    model_config = {"from_attributes": True}


class AsnCreate(BaseModel):
    asn_number: str
    po_id: uuid.UUID | None = None
    supplier_code: str
    eta: datetime | None = None


class AsnOut(BaseModel):
    id: uuid.UUID
    asn_number: str
    po_id: uuid.UUID | None
    supplier_code: str
    status: str
    eta: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ReceivingLineCreate(BaseModel):
    sku_id: uuid.UUID
    received_qty: int
    discrepancy_qty: int = 0
    discrepancy_reason: str | None = None


class ReceiveCreate(BaseModel):
    asn_id: uuid.UUID | None = None
    po_id: uuid.UUID | None = None
    dock_id: str | None = None
    lines: list[ReceivingLineCreate]


class ReceiveResult(BaseModel):
    task_ids: list[uuid.UUID]
    receiving_ids: list[uuid.UUID]
