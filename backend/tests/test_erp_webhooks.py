"""Tests for Phase 6: ERP webhook integration.

Inbound: POST /hooks/erp/purchase-order, /sales-order, /cancel-order (HMAC verified)
Outbound: ERPClient send with retry + DLQ
"""
import hashlib
import hmac
import json
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app

# ── Helpers ───────────────────────────────────────────────────────────────────

TEST_SECRET = "test-erp-hmac-secret"


def _sig(payload: bytes, secret: str = TEST_SECRET) -> str:
    return "sha256=" + hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()


def _make_mock_session():
    """Return a MagicMock db session with async methods properly configured."""
    session = MagicMock()
    # commit, rollback, close are async
    session.commit = AsyncMock()
    session.rollback = AsyncMock()
    session.close = AsyncMock()
    # execute is async — returns a result proxy
    result_proxy = MagicMock()
    result_proxy.scalar_one_or_none = MagicMock(return_value=None)
    session.execute = AsyncMock(return_value=result_proxy)
    return session


# ── HMAC verification ────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_webhook_rejects_missing_signature():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.post(
            "/hooks/erp/purchase-order",
            json={"po_number": "PO-001", "supplier_code": "SUP", "lines": []},
        )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_webhook_rejects_bad_signature():
    body = json.dumps({"po_number": "PO-001", "supplier_code": "SUP", "lines": []}).encode()
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.post(
            "/hooks/erp/purchase-order",
            content=body,
            headers={"X-ERP-Signature": "sha256=badhash", "Content-Type": "application/json"},
        )
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_webhook_accepts_valid_signature():
    """Valid HMAC sig → NOT 401 (may be 500 if DB unavailable, that's fine)."""
    from app.erp.schemas import ErpPoWebhook

    payload = ErpPoWebhook(
        po_number="PO-ERP-001",
        supplier_code="SUPPLIER_A",
        tenant_id=uuid.uuid4(),
        warehouse_id=uuid.uuid4(),
        lines=[],
    )
    body = payload.model_dump_json().encode()
    sig = _sig(body)

    with patch("app.erp.router.settings") as mock_settings:
        mock_settings.erp_hmac_secret = TEST_SECRET
        mock_session = _make_mock_session()
        mock_po = MagicMock()
        mock_po.id = uuid.uuid4()
        mock_po.po_number = "PO-ERP-001"

        with patch("app.erp.router._get_db_session", new_callable=AsyncMock) as mock_db:
            mock_db.return_value = mock_session
            with patch("app.erp.router.InboundService") as mock_cls:
                mock_svc = AsyncMock()
                mock_svc.create_po = AsyncMock(return_value=mock_po)
                mock_cls.return_value = mock_svc

                async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
                    resp = await ac.post(
                        "/hooks/erp/purchase-order",
                        content=body,
                        headers={"X-ERP-Signature": sig, "Content-Type": "application/json"},
                    )
    # Must NOT be 401 (signature accepted)
    assert resp.status_code != 401


# ── Inbound PO webhook ───────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_erp_po_webhook_creates_po():
    from app.erp.schemas import ErpPoWebhook

    payload = ErpPoWebhook(
        po_number="PO-ERP-100",
        supplier_code="ATLAS",
        tenant_id=uuid.uuid4(),
        warehouse_id=uuid.uuid4(),
        lines=[],
    )
    body = payload.model_dump_json().encode()
    sig = _sig(body)

    mock_session = _make_mock_session()
    mock_po = MagicMock()
    mock_po.id = uuid.uuid4()
    mock_po.po_number = "PO-ERP-100"

    with patch("app.erp.router.settings") as mock_settings:
        mock_settings.erp_hmac_secret = TEST_SECRET
        with patch("app.erp.router._get_db_session", new_callable=AsyncMock) as mock_db:
            mock_db.return_value = mock_session
            with patch("app.erp.router.InboundService") as mock_cls:
                mock_svc = AsyncMock()
                mock_svc.create_po = AsyncMock(return_value=mock_po)
                mock_cls.return_value = mock_svc

                async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
                    resp = await ac.post(
                        "/hooks/erp/purchase-order",
                        content=body,
                        headers={"X-ERP-Signature": sig, "Content-Type": "application/json"},
                    )
    assert resp.status_code in (200, 201)
    data = resp.json()
    assert data["po_number"] == "PO-ERP-100"
    assert data["status"] == "accepted"


# ── Outbound ERP client ───────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_erp_client_sends_event():
    """ERPClient.send posts to configured URL."""
    from app.erp.client import ERPClient

    client = ERPClient(webhook_url="http://mock-erp/wms", secret="secret")
    with patch("app.erp.client.httpx.AsyncClient") as mock_httpx:
        mock_resp = MagicMock()
        mock_resp.status_code = 200
        mock_resp.raise_for_status = MagicMock()
        mock_instance = AsyncMock()
        mock_instance.__aenter__ = AsyncMock(return_value=mock_instance)
        mock_instance.__aexit__ = AsyncMock(return_value=False)
        mock_instance.post = AsyncMock(return_value=mock_resp)
        mock_httpx.return_value = mock_instance

        result = await client.send("shipment-confirmation", {"order_id": "ORD-001"})
    assert result is True


@pytest.mark.asyncio
async def test_erp_client_retries_on_failure():
    """ERPClient.send retries up to 3 times on HTTP error."""
    from app.erp.client import ERPClient

    client = ERPClient(webhook_url="http://mock-erp/wms", secret="secret", max_retries=3)
    call_count = 0

    async def failing_post(*args, **kwargs):
        nonlocal call_count
        call_count += 1
        mock_resp = MagicMock()
        mock_resp.status_code = 500
        mock_resp.raise_for_status.side_effect = httpx.HTTPError("server error")
        return mock_resp

    with patch("app.erp.client.httpx.AsyncClient") as mock_httpx:
        mock_instance = AsyncMock()
        mock_instance.__aenter__ = AsyncMock(return_value=mock_instance)
        mock_instance.__aexit__ = AsyncMock(return_value=False)
        mock_instance.post = failing_post
        mock_httpx.return_value = mock_instance
        with patch("app.erp.client.asyncio.sleep", AsyncMock()):
            result = await client.send("shipment-confirmation", {"order_id": "ORD-001"})

    assert result is False
    assert call_count == 3


@pytest.mark.asyncio
async def test_erp_client_writes_dlq_on_exhausted_retries():
    """ERPClient pushes to Redis DLQ when all retries fail."""
    from app.erp.client import ERPClient

    mock_redis = AsyncMock()
    client = ERPClient(
        webhook_url="http://mock-erp/wms",
        secret="secret",
        max_retries=2,
        redis=mock_redis,
    )

    async def failing_post(*args, **kwargs):
        mock_resp = MagicMock()
        mock_resp.raise_for_status.side_effect = httpx.HTTPError("error")
        return mock_resp

    with patch("app.erp.client.httpx.AsyncClient") as mock_httpx:
        mock_instance = AsyncMock()
        mock_instance.__aenter__ = AsyncMock(return_value=mock_instance)
        mock_instance.__aexit__ = AsyncMock(return_value=False)
        mock_instance.post = failing_post
        mock_httpx.return_value = mock_instance
        with patch("app.erp.client.asyncio.sleep", AsyncMock()):
            await client.send("inventory-update", {"sku": "HDW-001"})

    mock_redis.rpush.assert_called_once()
    args = mock_redis.rpush.call_args[0]
    assert args[0] == "erp:dlq"


# ── Sales order webhook ───────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_erp_so_webhook_creates_order():
    from app.erp.schemas import ErpSoWebhook, ErpSoLine

    payload = ErpSoWebhook(
        order_number="SO-ERP-200",
        customer_code="CUST-001",
        tenant_id=uuid.uuid4(),
        warehouse_id=uuid.uuid4(),
        lines=[ErpSoLine(sku_id=uuid.uuid4(), ordered_qty=10)],
    )
    body = payload.model_dump_json().encode()
    sig = _sig(body)

    mock_session = _make_mock_session()
    mock_order = MagicMock()
    mock_order.id = uuid.uuid4()
    mock_order.order_number = "SO-ERP-200"

    with patch("app.erp.router.settings") as mock_settings:
        mock_settings.erp_hmac_secret = TEST_SECRET
        with patch("app.erp.router._get_db_session", new_callable=AsyncMock) as mock_db:
            mock_db.return_value = mock_session
            with patch("app.erp.router.OutboundService") as mock_cls:
                mock_svc = AsyncMock()
                mock_svc.create_order = AsyncMock(return_value=mock_order)
                mock_cls.return_value = mock_svc

                async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
                    resp = await ac.post(
                        "/hooks/erp/sales-order",
                        content=body,
                        headers={"X-ERP-Signature": sig, "Content-Type": "application/json"},
                    )
    assert resp.status_code in (200, 201)
    data = resp.json()
    assert data["order_number"] == "SO-ERP-200"
    assert data["status"] == "accepted"


# ── Cancel order webhook ──────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_erp_cancel_webhook_order_not_found():
    """Cancel for unknown order → 200 with status=not_found."""
    from app.erp.schemas import ErpCancelWebhook

    payload = ErpCancelWebhook(
        order_number="SO-UNKNOWN",
        tenant_id=uuid.uuid4(),
        reason="customer request",
    )
    body = payload.model_dump_json().encode()
    sig = _sig(body)

    mock_session = _make_mock_session()
    # scalar_one_or_none returns None → order not found
    mock_session.execute.return_value.scalar_one_or_none = MagicMock(return_value=None)

    with patch("app.erp.router.settings") as mock_settings:
        mock_settings.erp_hmac_secret = TEST_SECRET
        with patch("app.erp.router._get_db_session", new_callable=AsyncMock) as mock_db:
            mock_db.return_value = mock_session
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
                resp = await ac.post(
                    "/hooks/erp/cancel-order",
                    content=body,
                    headers={"X-ERP-Signature": sig, "Content-Type": "application/json"},
                )
    assert resp.status_code == 200
    assert resp.json()["status"] == "not_found"


@pytest.mark.asyncio
async def test_erp_cancel_webhook_cancels_order():
    """Cancel for known order → 200 with status=cancelled."""
    from app.erp.schemas import ErpCancelWebhook

    t_id = uuid.uuid4()
    payload = ErpCancelWebhook(
        order_number="SO-ERP-200",
        tenant_id=t_id,
        reason="customer request",
    )
    body = payload.model_dump_json().encode()
    sig = _sig(body)

    mock_order = MagicMock()
    mock_order.order_number = "SO-ERP-200"

    mock_session = _make_mock_session()
    mock_session.execute.return_value.scalar_one_or_none = MagicMock(return_value=mock_order)

    with patch("app.erp.router.settings") as mock_settings:
        mock_settings.erp_hmac_secret = TEST_SECRET
        with patch("app.erp.router._get_db_session", new_callable=AsyncMock) as mock_db:
            mock_db.return_value = mock_session
            async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
                resp = await ac.post(
                    "/hooks/erp/cancel-order",
                    content=body,
                    headers={"X-ERP-Signature": sig, "Content-Type": "application/json"},
                )
    assert resp.status_code == 200
    assert resp.json()["status"] == "cancelled"


# ── HMAC utility ────────────────────────────────────────────────────────────

def test_hmac_verify_correct():
    from app.erp.hmac_verify import verify_signature
    body = b'{"test": "data"}'
    sig = _sig(body)
    assert verify_signature(body, sig, TEST_SECRET) is True


def test_hmac_verify_wrong_secret():
    from app.erp.hmac_verify import verify_signature
    body = b'{"test": "data"}'
    sig = _sig(body, "wrong-secret")
    assert verify_signature(body, sig, TEST_SECRET) is False


def test_hmac_verify_tampered_body():
    from app.erp.hmac_verify import verify_signature
    body = b'{"test": "data"}'
    sig = _sig(body)
    assert verify_signature(b'{"test": "tampered"}', sig, TEST_SECRET) is False


def test_hmac_verify_missing_prefix():
    from app.erp.hmac_verify import verify_signature
    body = b'{"test": "data"}'
    raw_hex = hmac.new(TEST_SECRET.encode(), body, hashlib.sha256).hexdigest()
    # No "sha256=" prefix — must fail
    assert verify_signature(body, raw_hex, TEST_SECRET) is False
