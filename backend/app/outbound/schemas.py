import uuid
from datetime import datetime

from pydantic import BaseModel


class OrderLineCreate(BaseModel):
    sku_id: uuid.UUID
    ordered_qty: int


class OrderLineOut(BaseModel):
    id: uuid.UUID
    sku_id: uuid.UUID
    ordered_qty: int
    allocated_qty: int
    picked_qty: int
    shipped_qty: int

    model_config = {"from_attributes": True}


class SalesOrderCreate(BaseModel):
    order_number: str
    customer_code: str
    customer_name: str | None = None
    warehouse_id: uuid.UUID
    required_date: datetime | None = None
    priority: int = 5
    lines: list[OrderLineCreate]


class SalesOrderOut(BaseModel):
    id: uuid.UUID
    order_number: str
    customer_code: str
    warehouse_id: uuid.UUID
    status: str
    priority: int
    required_date: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ShipmentCreate(BaseModel):
    order_id: uuid.UUID
    carrier: str | None = None
    tracking_number: str | None = None


class ShipmentOut(BaseModel):
    id: uuid.UUID
    order_id: uuid.UUID
    carrier: str | None
    tracking_number: str | None
    status: str
    shipped_at: datetime | None = None

    model_config = {"from_attributes": True}
