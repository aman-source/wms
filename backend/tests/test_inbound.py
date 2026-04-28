"""Inbound flow tests: PO → ASN → receive → putaway.

Unit tests: auth guards, schema validation (no DB).
Integration tests (INTEGRATION=1): full E2E flow with real Postgres.
"""
import os
import uuid
from unittest.mock import AsyncMock, MagicMock

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app

INTEGRATION = os.getenv("INTEGRATION", "0") == "1"


# ── Auth guard tests (no DB) ──────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_po_requires_auth() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        r = await ac.post("/purchase-orders", json={})
    assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_list_pos_requires_auth() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        r = await ac.get("/purchase-orders")
    assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_create_asn_requires_auth() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        r = await ac.post("/asns", json={})
    assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_receiving_requires_auth() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        r = await ac.post("/receiving", json={})
    assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_task_complete_requires_auth() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        r = await ac.post(f"/tasks/{uuid.uuid4()}/complete", json={})
    assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_inventory_by_location_requires_auth() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        r = await ac.get(f"/inventory/by-location/{uuid.uuid4()}")
    assert r.status_code in (401, 403)


# ── InboundService unit tests (mock DB) ───────────────────────────────────────

@pytest.mark.asyncio
async def test_receive_creates_inventory_and_tasks() -> None:
    """receive() calls InventoryService + TaskEngine — verified via mocks."""
    from app.inbound.service import InboundService

    db = AsyncMock()
    tenant_id = uuid.uuid4()
    wh_id = uuid.uuid4()
    sku_id = uuid.uuid4()
    staging_loc_id = uuid.uuid4()
    asn_id = uuid.uuid4()

    # Mock DB returning a staging location
    staging_loc = MagicMock()
    staging_loc.id = staging_loc_id
    staging_loc.bin_code = "STAGING-01"

    result_mock = MagicMock()
    result_mock.scalar_one_or_none = MagicMock(return_value=staging_loc)
    db.execute = AsyncMock(return_value=result_mock)
    db.flush = AsyncMock()

    svc = InboundService(db)
    svc.inv = AsyncMock()
    svc.inv.apply_transaction = AsyncMock(return_value=MagicMock())
    svc.engine = AsyncMock()
    created_task = MagicMock()
    created_task.id = uuid.uuid4()
    svc.engine.create_task = AsyncMock(return_value=created_task)

    lines = [{"sku_id": sku_id, "received_qty": 10, "discrepancy_qty": 0}]
    result = await svc.receive(
        tenant_id=tenant_id,
        warehouse_id=wh_id,
        asn_id=asn_id,
        dock_id="D-01",
        lines=lines,
        performed_by=uuid.uuid4(),
    )

    assert "task_ids" in result
    svc.inv.apply_transaction.assert_called()
    svc.engine.create_task.assert_called()


@pytest.mark.asyncio
async def test_suggest_putaway_bin_returns_staging_fallback() -> None:
    """suggest_putaway_bin falls back to staging location when no specific bin matches."""
    from app.inbound.service import suggest_putaway_bin

    db = AsyncMock()

    # First query (capacity-match) returns None
    # Second query (staging fallback) returns staging
    staging = MagicMock()
    staging.id = uuid.uuid4()
    staging_result = MagicMock()
    staging_result.scalar_one_or_none = MagicMock(return_value=staging)

    no_result = MagicMock()
    no_result.scalar_one_or_none = MagicMock(return_value=None)

    db.execute = AsyncMock(side_effect=[no_result, staging_result])

    bin_id = await suggest_putaway_bin(
        tenant_id=uuid.uuid4(),
        warehouse_id=uuid.uuid4(),
        sku_id=uuid.uuid4(),
        quantity=10,
        db=db,
    )
    assert bin_id == staging.id


# ── Integration E2E ───────────────────────────────────────────────────────────

@pytest.mark.skipif(not INTEGRATION, reason="Requires real Postgres (INTEGRATION=1)")
@pytest.mark.asyncio
async def test_po_to_putaway_e2e(pg_db) -> None:
    """Full E2E: PO → ASN → receive → putaway → stock visible at bin."""
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from app.core.config import settings
    from app.core.security import create_access_token

    engine = create_async_engine(settings.database_url)
    sm = async_sessionmaker(engine, expire_on_commit=False)

    # Seed tenant, warehouse, locations, SKU
    tid = uuid.uuid4()
    wid = uuid.uuid4()
    staging_id = uuid.uuid4()
    bin_id = uuid.uuid4()
    sku_id = uuid.uuid4()
    user_id = uuid.uuid4()

    async with sm() as s:
        await s.execute(text("SET LOCAL app.tenant_id = :t"), {"t": str(tid)})
        await s.execute(text("INSERT INTO tenants (id, name) VALUES (:id, 'E2E')"), {"id": str(tid)})
        await s.execute(text(
            "INSERT INTO users (id, tenant_id, email, name, role) VALUES (:id, :tid, 'e2e@test.com', 'E2E', 'supervisor')"
        ), {"id": str(user_id), "tid": str(tid)})
        await s.execute(text(
            "INSERT INTO warehouses (id, tenant_id, code, name) VALUES (:id, :tid, 'WH-E2E', 'E2E WH')"
        ), {"id": str(wid), "tid": str(tid)})
        await s.execute(text(
            "INSERT INTO locations (id, tenant_id, warehouse_id, zone, bin_code, type) "
            "VALUES (:id, :tid, :wid, 'STAGING', 'STAGE-01', 'staging')"
        ), {"id": str(staging_id), "tid": str(tid), "wid": str(wid)})
        await s.execute(text(
            "INSERT INTO locations (id, tenant_id, warehouse_id, zone, bin_code, type, capacity_units) "
            "VALUES (:id, :tid, :wid, 'A', 'A-01', 'storage', 100)"
        ), {"id": str(bin_id), "tid": str(tid), "wid": str(wid)})
        await s.execute(text(
            "INSERT INTO sku_master (id, tenant_id, sku_code, unit_type) VALUES (:id, :tid, 'SKU-E2E', 'each')"
        ), {"id": str(sku_id), "tid": str(tid)})
        await s.commit()

    token = create_access_token({"sub": str(user_id), "tenant_id": str(tid), "role": "supervisor"})
    headers = {"Authorization": f"Bearer {token}"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # 1. Create PO
        r = await ac.post("/purchase-orders", json={
            "po_number": "PO-E2E-001",
            "supplier_code": "SUPP-1",
            "lines": [{"sku_id": str(sku_id), "ordered_qty": 48}],
        }, headers=headers)
        assert r.status_code == 201, r.text
        po = r.json()

        # 2. Create ASN
        r = await ac.post("/asns", json={
            "asn_number": "ASN-E2E-001",
            "po_id": po["id"],
            "supplier_code": "SUPP-1",
        }, headers=headers)
        assert r.status_code == 201, r.text
        asn = r.json()

        # 3. Receive
        r = await ac.post("/receiving", json={
            "asn_id": asn["id"],
            "dock_id": "D-01",
            "lines": [{"sku_id": str(sku_id), "received_qty": 48, "discrepancy_qty": 0}],
        }, headers=headers)
        assert r.status_code == 201, r.text
        receipt = r.json()
        assert len(receipt["task_ids"]) > 0

        # 4. Complete putaway task
        task_id = receipt["task_ids"][0]
        r = await ac.post(f"/tasks/{task_id}/complete", json={
            "client_uuid": str(uuid.uuid4()),
            "scanned_location": "A-01",
            "scanned_sku": "SKU-E2E",
            "quantity": 48,
        }, headers=headers)
        assert r.status_code == 200, r.text

        # 5. Verify stock at bin
        r = await ac.get(f"/inventory/by-location/{bin_id}", headers=headers)
        assert r.status_code == 200, r.text
        data = r.json()["data"]
        assert any(item["quantity"] == 48 for item in data), f"Stock not found: {data}"

    await engine.dispose()
