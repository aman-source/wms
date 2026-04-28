"""Pydantic schemas for inbound ERP webhook payloads."""
import uuid
from datetime import datetime

from pydantic import BaseModel


# ── Purchase Order ────────────────────────────────────────────────────────────

class ErpPoLine(BaseModel):
    sku_id: uuid.UUID
    ordered_qty: int
    unit_price: float | None = None


class ErpPoWebhook(BaseModel):
    po_number: str
    supplier_code: str
    tenant_id: uuid.UUID
    warehouse_id: uuid.UUID
    expected_date: datetime | None = None
    lines: list[ErpPoLine] = []


class ErpPoAck(BaseModel):
    po_id: uuid.UUID
    po_number: str
    status: str = "accepted"


# ── Sales Order ───────────────────────────────────────────────────────────────

class ErpSoLine(BaseModel):
    sku_id: uuid.UUID
    ordered_qty: int


class ErpSoWebhook(BaseModel):
    order_number: str
    customer_code: str
    tenant_id: uuid.UUID
    warehouse_id: uuid.UUID
    required_date: datetime | None = None
    priority: int = 5
    lines: list[ErpSoLine] = []


class ErpSoAck(BaseModel):
    order_id: uuid.UUID
    order_number: str
    status: str = "accepted"


# ── Cancel Order ──────────────────────────────────────────────────────────────

class ErpCancelWebhook(BaseModel):
    order_number: str
    tenant_id: uuid.UUID
    reason: str | None = None


class ErpCancelAck(BaseModel):
    order_number: str
    status: str  # "cancelled" | "not_found"


# ── Outbound events (sent TO ERP) ─────────────────────────────────────────────

class ShipmentConfirmationEvent(BaseModel):
    event_type: str = "shipment-confirmation"
    order_id: str
    order_number: str
    carrier: str | None
    tracking_number: str | None
    shipped_at: str


class ReceiptConfirmationEvent(BaseModel):
    event_type: str = "receipt-confirmation"
    po_id: str
    asn_id: str | None
    received_at: str
    lines: list[dict] = []


class InventoryUpdateEvent(BaseModel):
    event_type: str = "inventory-update"
    tenant_id: str
    sku_id: str
    location_id: str
    quantity: int
    status: str
