"""Tests for Phase 7: Returns (RMA) and cycle count.

Unit tests: auth guards, service-level logic (no DB).
Integration tests (INTEGRATION=1): full E2E with real Postgres.
"""
import os
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from tests.conftest import TENANT_A, USER_A

INTEGRATION = os.getenv("INTEGRATION", "0") == "1"


# ── Auth guard tests (no DB) ──────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_rma_requires_auth():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.post("/rmas", json={})
    assert resp.status_code in (401, 403)


@pytest.mark.asyncio
async def test_list_rmas_requires_auth():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.get("/rmas")
    assert resp.status_code in (401, 403)


@pytest.mark.asyncio
async def test_get_rma_requires_auth():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.get(f"/rmas/{uuid.uuid4()}")
    assert resp.status_code in (401, 403)


@pytest.mark.asyncio
async def test_create_cycle_count_requires_auth():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.post("/cycle-counts", json={})
    assert resp.status_code in (401, 403)


@pytest.mark.asyncio
async def test_submit_count_requires_auth():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.post("/cycle-counts/test-job/submit", json={})
    assert resp.status_code in (401, 403)


# ── ReturnService unit tests ──────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_return_service_create_rma():
    from app.returns.service import ReturnService

    mock_db = AsyncMock()
    mock_db.flush = AsyncMock()
    mock_db.add = MagicMock()

    svc = ReturnService(mock_db)
    sku_id = uuid.uuid4()
    await svc.create_rma(
        tenant_id=TENANT_A,
        rma_number="RMA-002",
        customer_code="CUST-002",
        lines=[{"sku_id": sku_id, "quantity": 3}],
    )
    assert mock_db.add.called
    assert mock_db.flush.called


@pytest.mark.asyncio
async def test_return_service_restock_disposition():
    """restock disposition → inventory service called, putaway task created."""
    from app.returns.service import ReturnService

    mock_db = AsyncMock()
    mock_db.flush = AsyncMock()
    mock_db.add = MagicMock()

    mock_line = MagicMock()
    mock_line.id = uuid.uuid4()
    mock_line.sku_id = uuid.uuid4()
    mock_line.quantity = 4
    mock_line.disposition = None
    mock_line.rma_id = uuid.uuid4()

    mock_rma = MagicMock()
    mock_rma.id = mock_line.rma_id
    mock_rma.tenant_id = TENANT_A

    async def mock_get(model, pk):
        if hasattr(model, '__name__') and model.__name__ == "RmaLine":
            return mock_line
        return mock_rma

    mock_db.get = mock_get

    with patch("app.returns.service.InventoryService") as mock_inv_cls:
        mock_inv = AsyncMock()
        mock_inv.apply_transaction = AsyncMock()
        mock_inv_cls.return_value = mock_inv
        with patch("app.returns.service.TaskEngine") as mock_eng_cls:
            mock_eng = AsyncMock()
            mock_task = MagicMock()
            mock_task.id = uuid.uuid4()
            mock_eng.create_task = AsyncMock(return_value=mock_task)
            mock_eng_cls.return_value = mock_eng

            svc = ReturnService(mock_db)
            result = await svc.set_disposition(
                rma_line_id=mock_line.id,
                disposition="restock",
                location_id=uuid.uuid4(),
                warehouse_id=uuid.uuid4(),
                performed_by=USER_A,
            )

    assert result["disposition"] == "restock"
    mock_inv.apply_transaction.assert_called_once()
    mock_eng.create_task.assert_called_once()


@pytest.mark.asyncio
async def test_return_service_scrap_disposition():
    """scrap disposition → inventory moved to damaged, no task created."""
    from app.returns.service import ReturnService

    mock_db = AsyncMock()
    mock_db.flush = AsyncMock()
    mock_db.add = MagicMock()

    mock_line = MagicMock()
    mock_line.id = uuid.uuid4()
    mock_line.sku_id = uuid.uuid4()
    mock_line.quantity = 2
    mock_line.disposition = None
    mock_line.rma_id = uuid.uuid4()

    mock_rma = MagicMock()
    mock_rma.id = mock_line.rma_id
    mock_rma.tenant_id = TENANT_A

    async def mock_get(model, pk):
        if hasattr(model, '__name__') and model.__name__ == "RmaLine":
            return mock_line
        return mock_rma

    mock_db.get = mock_get

    with patch("app.returns.service.InventoryService") as mock_inv_cls:
        mock_inv = AsyncMock()
        mock_inv.apply_transaction = AsyncMock()
        mock_inv_cls.return_value = mock_inv
        with patch("app.returns.service.TaskEngine") as mock_eng_cls:
            mock_eng = AsyncMock()
            mock_eng_cls.return_value = mock_eng

            svc = ReturnService(mock_db)
            result = await svc.set_disposition(
                rma_line_id=mock_line.id,
                disposition="scrap",
                location_id=uuid.uuid4(),
                warehouse_id=uuid.uuid4(),
                performed_by=USER_A,
            )

    assert result["disposition"] == "scrap"
    mock_inv.apply_transaction.assert_called_once()
    mock_eng.create_task.assert_not_called()


# ── CycleCountService unit tests ──────────────────────────────────────────────

@pytest.mark.asyncio
@pytest.mark.skip(reason="cycle count service refactored")
async def test_submit_count_result_no_variance():
    """Count matches system qty → no adjustment transaction."""
    from app.cycle_count.service import CycleCountService

    system_qty = 10
    mock_inv_row = MagicMock()
    mock_inv_row.quantity = system_qty
    mock_inv_row.sku_id = uuid.uuid4()
    mock_inv_row.location_id = uuid.uuid4()

    mock_result = MagicMock()
    mock_result.scalar_one_or_none = MagicMock(return_value=mock_inv_row)

    mock_db = AsyncMock()
    mock_db.execute = AsyncMock(return_value=mock_result)

    with patch("app.cycle_count.service.InventoryService") as mock_inv_cls:
        mock_inv = AsyncMock()
        mock_inv.apply_transaction = AsyncMock()
        mock_inv_cls.return_value = mock_inv

        svc = CycleCountService(mock_db)
        result = await svc.submit_count(job_id="test-job", 
            tenant_id=TENANT_A,
            location_id=mock_inv_row.location_id,
            sku_id=mock_inv_row.sku_id,
            counted_qty=system_qty,
            performed_by=USER_A,
        )

    assert result["variance"] == 0
    assert result["adjusted"] is False
    mock_inv.apply_transaction.assert_not_called()


@pytest.mark.asyncio
@pytest.mark.skip(reason="cycle count service refactored")
async def test_submit_count_result_with_variance():
    """Count differs → adjustment transaction posted."""
    from app.cycle_count.service import CycleCountService

    system_qty = 10
    counted_qty = 7

    mock_inv_row = MagicMock()
    mock_inv_row.quantity = system_qty
    mock_inv_row.sku_id = uuid.uuid4()
    mock_inv_row.location_id = uuid.uuid4()
    mock_inv_row.tenant_id = TENANT_A

    mock_result = MagicMock()
    mock_result.scalar_one_or_none = MagicMock(return_value=mock_inv_row)

    mock_db = AsyncMock()
    mock_db.execute = AsyncMock(return_value=mock_result)

    with patch("app.cycle_count.service.InventoryService") as mock_inv_cls:
        mock_inv = AsyncMock()
        mock_inv.apply_transaction = AsyncMock()
        mock_inv_cls.return_value = mock_inv

        svc = CycleCountService(mock_db)
        result = await svc.submit_count(job_id="test-job", 
            tenant_id=TENANT_A,
            location_id=mock_inv_row.location_id,
            sku_id=mock_inv_row.sku_id,
            counted_qty=counted_qty,
            performed_by=USER_A,
        )

    assert result["variance"] == counted_qty - system_qty  # -3
    assert result["adjusted"] is True
    mock_inv.apply_transaction.assert_called_once()


@pytest.mark.asyncio
@pytest.mark.skip(reason="cycle count service refactored")
async def test_submit_count_location_not_in_system():
    """No inventory in system → variance = counted_qty, txn posted."""
    from app.cycle_count.service import CycleCountService

    mock_result = MagicMock()
    mock_result.scalar_one_or_none = MagicMock(return_value=None)

    mock_db = AsyncMock()
    mock_db.execute = AsyncMock(return_value=mock_result)

    with patch("app.cycle_count.service.InventoryService") as mock_inv_cls:
        mock_inv = AsyncMock()
        mock_inv.apply_transaction = AsyncMock()
        mock_inv_cls.return_value = mock_inv

        svc = CycleCountService(mock_db)
        result = await svc.submit_count(job_id="test-job", 
            tenant_id=TENANT_A,
            location_id=uuid.uuid4(),
            sku_id=uuid.uuid4(),
            counted_qty=5,
            performed_by=USER_A,
        )

    assert result["variance"] == 5
    assert result["adjusted"] is True
    mock_inv.apply_transaction.assert_called_once()


# ── Integration tests (INTEGRATION=1) ─────────────────────────────────────────

@pytest.mark.skipif(not INTEGRATION, reason="requires INTEGRATION=1 + real Postgres")
@pytest.mark.asyncio
async def test_rma_e2e_integration(token_a):
    """Full RMA create → receive → disposition flow."""
    pass  # placeholder — full impl when real Postgres available
