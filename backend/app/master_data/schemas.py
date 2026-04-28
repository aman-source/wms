import uuid
from typing import Literal

from pydantic import BaseModel, EmailStr, Field


# ── Warehouse ──────────────────────────────────────────────
class WarehouseCreate(BaseModel):
    code: str
    name: str
    address: str | None = None


class WarehouseUpdate(BaseModel):
    name: str | None = None
    address: str | None = None
    active: bool | None = None


class WarehouseOut(BaseModel):
    model_config = {"from_attributes": True}
    id: uuid.UUID
    tenant_id: uuid.UUID
    code: str
    name: str
    address: str | None
    active: bool


# ── Location ───────────────────────────────────────────────
class LocationCreate(BaseModel):
    warehouse_id: uuid.UUID
    zone: str
    aisle: str | None = None
    rack: str | None = None
    bin_code: str
    type: str = "storage"
    capacity_units: int | None = None


class LocationUpdate(BaseModel):
    zone: str | None = None
    capacity_units: int | None = None
    active: bool | None = None


class LocationOut(BaseModel):
    model_config = {"from_attributes": True}
    id: uuid.UUID
    tenant_id: uuid.UUID
    warehouse_id: uuid.UUID
    zone: str
    bin_code: str
    active: bool


# ── SKU ────────────────────────────────────────────────────
class SkuCreate(BaseModel):
    sku_code: str
    barcode: str | None = None
    description: str | None = None
    category: str = "finished_goods"
    tracking: str = "none"
    unit_type: str = "each"


class SkuUpdate(BaseModel):
    description: str | None = None
    barcode: str | None = None
    active: bool | None = None


class SkuOut(BaseModel):
    model_config = {"from_attributes": True}
    id: uuid.UUID
    tenant_id: uuid.UUID
    sku_code: str
    barcode: str | None
    description: str | None
    active: bool


# ── User ───────────────────────────────────────────────────
class UserCreate(BaseModel):
    email: str
    name: str
    role: Literal["admin", "supervisor", "user"] = "user"
    password: str = Field(..., min_length=8)
    primary_warehouse_id: uuid.UUID | None = None
    zone: str | None = None


class UserUpdate(BaseModel):
    name: str | None = None
    role: str | None = None
    zone: str | None = None
    active: bool | None = None


class UserOut(BaseModel):
    model_config = {"from_attributes": True}
    id: uuid.UUID
    tenant_id: uuid.UUID
    email: str
    name: str
    role: str
    active: bool


# ── Generic list response ──────────────────────────────────
class PaginatedResponse(BaseModel):
    data: list
    meta: dict
