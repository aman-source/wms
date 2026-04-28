"""ERP webhook endpoints — inbound events from the ERP system.

All endpoints verify HMAC-SHA256 signature via X-ERP-Signature header.
"""
import logging
import uuid

from fastapi import APIRouter, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.core.tenant import set_tenant_context
from app.erp.hmac_verify import verify_signature
from app.erp.schemas import (
    ErpCancelAck,
    ErpCancelWebhook,
    ErpPoAck,
    ErpPoWebhook,
    ErpSoAck,
    ErpSoWebhook,
)
from app.inbound.service import InboundService
from app.outbound.service import OutboundService

logger = logging.getLogger(__name__)

erp_router = APIRouter(prefix="/hooks/erp", tags=["erp-hooks"])


async def _get_db_session() -> AsyncSession:
    """Return a new DB session (not a generator — caller commits/closes)."""
    return AsyncSessionLocal()


async def _verify(request: Request) -> bytes:
    """Read body, verify HMAC signature. Raise 401 on failure."""
    body = await request.body()
    sig = request.headers.get("X-ERP-Signature", "")
    if not sig or not verify_signature(body, sig, settings.erp_hmac_secret):
        raise HTTPException(status_code=401, detail="invalid_signature")
    return body


# ── Purchase Order ────────────────────────────────────────────────────────────

@erp_router.post("/purchase-order", response_model=ErpPoAck, status_code=201)
async def erp_purchase_order(request: Request) -> ErpPoAck:
    """Accept inbound PO from ERP — create PO in WMS."""
    body = await _verify(request)
    payload = ErpPoWebhook.model_validate_json(body)

    db = await _get_db_session()
    try:
        await set_tenant_context(db, payload.tenant_id)
        svc = InboundService(db)
        po = await svc.create_po(
            tenant_id=payload.tenant_id,
            po_number=payload.po_number,
            supplier_code=payload.supplier_code,
            expected_date=payload.expected_date,
            lines=[{"sku_id": l.sku_id, "ordered_qty": l.ordered_qty} for l in payload.lines],
        )
        await db.commit()
        logger.info("ERP PO created: %s tenant=%s", payload.po_number, payload.tenant_id)
        return ErpPoAck(po_id=po.id, po_number=po.po_number)
    except Exception as exc:
        await db.rollback()
        logger.exception("ERP handler error")
        raise HTTPException(status_code=500, detail="internal_error") from exc
    finally:
        await db.close()


# ── Sales Order ───────────────────────────────────────────────────────────────

@erp_router.post("/sales-order", response_model=ErpSoAck, status_code=201)
async def erp_sales_order(request: Request) -> ErpSoAck:
    """Accept inbound sales order from ERP — create order in WMS."""
    body = await _verify(request)
    payload = ErpSoWebhook.model_validate_json(body)

    db = await _get_db_session()
    try:
        await set_tenant_context(db, payload.tenant_id)
        svc = OutboundService(db)
        order = await svc.create_order(
            tenant_id=payload.tenant_id,
            order_number=payload.order_number,
            customer_code=payload.customer_code,
            warehouse_id=payload.warehouse_id,
            required_date=payload.required_date,
            priority=payload.priority,
            lines=[{"sku_id": l.sku_id, "ordered_qty": l.ordered_qty} for l in payload.lines],
        )
        await db.commit()
        logger.info("ERP SO created: %s tenant=%s", payload.order_number, payload.tenant_id)
        return ErpSoAck(order_id=order.id, order_number=order.order_number)
    except Exception as exc:
        await db.rollback()
        logger.exception("ERP handler error")
        raise HTTPException(status_code=500, detail="internal_error") from exc
    finally:
        await db.close()


# ── Cancel Order ──────────────────────────────────────────────────────────────

@erp_router.post("/cancel-order", response_model=ErpCancelAck)
async def erp_cancel_order(request: Request) -> ErpCancelAck:
    """Cancel an existing order by order_number."""
    body = await _verify(request)
    payload = ErpCancelWebhook.model_validate_json(body)

    from sqlalchemy import select
    from app.models.outbound import SalesOrder, OrderStatus

    db = await _get_db_session()
    try:
        await set_tenant_context(db, payload.tenant_id)
        result = await db.execute(
            select(SalesOrder).where(
                SalesOrder.tenant_id == payload.tenant_id,
                SalesOrder.order_number == payload.order_number,
            )
        )
        order = result.scalar_one_or_none()
        if order is None:
            return ErpCancelAck(order_number=payload.order_number, status="not_found")

        order.status = OrderStatus.cancelled
        await db.commit()
        logger.info(
            "ERP cancel order: %s reason=%s tenant=%s",
            payload.order_number, payload.reason, payload.tenant_id,
        )
        return ErpCancelAck(order_number=payload.order_number, status="cancelled")
    except Exception as exc:
        await db.rollback()
        logger.exception("ERP handler error")
        raise HTTPException(status_code=500, detail="internal_error") from exc
    finally:
        await db.close()
