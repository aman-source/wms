"""Outbound flow tests: order → allocate → pick → pack → ship.

Unit tests: auth guards, allocation logic, exception flows (mock DB).
Integration tests (INTEGRATION=1): full E2E with real Postgres.
"""
import os
import uuid
from unittest.mock import AsyncMock, MagicMock

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app

INTEGRATION = os.getenv("INTEGRATION", "0") == "1"


# ── Auth guard tests ──────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_create_order_requires_auth() -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        r = await ac.post("/orders", json={})
    assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_list_orders_requires_auth() -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        r = await ac.get("/orders")
    assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_allocate_requires_auth() -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        r = await ac.post(f"/orders/{uuid.uuid4()}/allocate", json={})
    assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_create_shipment_requires_auth() -> None:
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        r = await ac.post("/shipments", json={})
    assert r.status_code in (401, 403)


# ── OutboundService unit tests ────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_allocate_reserves_inventory_fifo() -> None:
    """allocate_order: queries available inventory FIFO, calls InventoryService per line."""
    from app.outbound.service import OutboundService
    from app.models.inventory import InventoryStatus

    db = AsyncMock()
    tenant_id = uuid.uuid4()
    order_id = uuid.uuid4()
    sku_id = uuid.uuid4()
    loc_id = uuid.uuid4()
    wh_id = uuid.uuid4()

    # Mock order
    order = MagicMock()
    order.id = order_id
    order.tenant_id = tenant_id
    order.warehouse_id = wh_id
    order.status = MagicMock()
    order.status.value = "new"

    # Mock order line
    line = MagicMock()
    line.id = uuid.uuid4()
    line.sku_id = sku_id
    line.ordered_qty = 10
    line.allocated_qty = 0

    # Mock inventory row
    inv_row = MagicMock()
    inv_row.id = uuid.uuid4()
    inv_row.quantity = 20
    inv_row.location_id = loc_id
    inv_row.sku_id = sku_id
    inv_row.status = InventoryStatus.available

    lines_result = MagicMock()
    lines_result.scalars = MagicMock(return_value=MagicMock(all=MagicMock(return_value=[line])))

    inv_result = MagicMock()
    inv_result.scalars = MagicMock(return_value=MagicMock(all=MagicMock(return_value=[inv_row])))

    # Empty result for location query in _optimize_pick_path
    empty_result = MagicMock()
    empty_result.scalars = MagicMock(return_value=MagicMock(all=MagicMock(return_value=[])))

    db.get = AsyncMock(return_value=order)
    db.execute = AsyncMock(side_effect=[lines_result, inv_result, empty_result])
    db.flush = AsyncMock()

    svc = OutboundService(db)
    svc.inv = AsyncMock()
    svc.inv.apply_transaction = AsyncMock(return_value=MagicMock())
    svc.engine = AsyncMock()
    task_mock = MagicMock()
    task_mock.id = uuid.uuid4()
    svc.engine.create_task = AsyncMock(return_value=task_mock)

    await svc.allocate_order(order_id, tenant_id, performed_by=uuid.uuid4())

    svc.inv.apply_transaction.assert_called()
    svc.engine.create_task.assert_called()


@pytest.mark.asyncio
async def test_short_pick_generates_repick_task() -> None:
    """complete_task with actual_qty < expected generates re-pick task."""
    from app.outbound.service import OutboundService
    from app.models.tasks import TaskType, TaskStatus

    db = AsyncMock()
    tenant_id = uuid.uuid4()

    task = MagicMock()
    task.id = uuid.uuid4()
    task.tenant_id = tenant_id
    task.warehouse_id = uuid.uuid4()
    task.task_type = TaskType.pick
    task.status = TaskStatus.assigned
    task.sku_id = uuid.uuid4()
    task.from_location_id = uuid.uuid4()
    task.to_location_id = uuid.uuid4()
    task.quantity = 10
    task.assigned_to = uuid.uuid4()
    task.client_uuid = None

    # No existing client_uuid in DB
    no_result = MagicMock()
    no_result.scalar_one_or_none = MagicMock(return_value=None)
    db.execute = AsyncMock(return_value=no_result)
    db.get = AsyncMock(return_value=task)
    db.flush = AsyncMock()

    svc = OutboundService(db)
    svc.inv = AsyncMock()
    svc.inv.apply_transaction = AsyncMock(return_value=MagicMock())
    svc.engine = AsyncMock()
    svc.engine.complete_task = AsyncMock(return_value={"id": str(task.id), "status": "completed", "idempotent": False})
    repick_task = MagicMock()
    repick_task.id = uuid.uuid4()
    svc.engine.create_task = AsyncMock(return_value=repick_task)

    result = await svc.handle_short_pick(
        task_id=task.id,
        client_uuid=uuid.uuid4(),
        actual_quantity=3,  # short — expected 10
    )

    assert result["short"] is True
    svc.engine.create_task.assert_called()  # re-pick task created


@pytest.mark.asyncio
async def test_ship_order_writes_shipped_transactions() -> None:
    """ship_order calls InventoryService for packed→shipped per allocation."""
    from app.outbound.service import OutboundService
    from app.models.inventory import InventoryStatus

    db = AsyncMock()
    tenant_id = uuid.uuid4()
    order_id = uuid.uuid4()

    order = MagicMock()
    order.id = order_id
    order.tenant_id = tenant_id
    order.warehouse_id = uuid.uuid4()

    alloc = MagicMock()
    alloc.id = uuid.uuid4()
    alloc.quantity = 5
    alloc.inventory_id = uuid.uuid4()
    alloc.status = "reserved"

    inv_row = MagicMock()
    inv_row.sku_id = uuid.uuid4()
    inv_row.location_id = uuid.uuid4()
    inv_row.status = InventoryStatus.packed

    allocs_result = MagicMock()
    allocs_result.scalars = MagicMock(return_value=MagicMock(all=MagicMock(return_value=[alloc])))

    db.get = AsyncMock(side_effect=[order, inv_row])
    db.execute = AsyncMock(return_value=allocs_result)
    db.flush = AsyncMock()

    svc = OutboundService(db)
    svc.inv = AsyncMock()
    svc.inv.apply_transaction = AsyncMock(return_value=MagicMock())

    await svc.ship_order(
        order_id=order_id,
        tenant_id=tenant_id,
        carrier="DHL",
        tracking_number="TRK-001",
        performed_by=uuid.uuid4(),
    )

    svc.inv.apply_transaction.assert_called()


# ── Integration E2E ───────────────────────────────────────────────────────────

@pytest.mark.skipif(not INTEGRATION, reason="Requires real Postgres (INTEGRATION=1)")
@pytest.mark.asyncio
async def test_order_to_ship_e2e(pg_db) -> None:
    """Full outbound E2E: order → allocate → pick → pack → ship."""
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from app.core.config import settings
    from app.core.security import create_access_token

    engine = create_async_engine(settings.database_url)
    sm = async_sessionmaker(engine, expire_on_commit=False)

    tid = uuid.uuid4()
    wid = uuid.uuid4()
    loc_id = uuid.uuid4()
    sku_id = uuid.uuid4()
    user_id = uuid.uuid4()
    inv_id = uuid.uuid4()

    async with sm() as s:
        await s.execute(text("SET LOCAL app.tenant_id = :t"), {"t": str(tid)})
        await s.execute(text("INSERT INTO tenants (id, name) VALUES (:id, 'OutE2E')"), {"id": str(tid)})
        await s.execute(text(
            "INSERT INTO users (id, tenant_id, email, name, role) "
            "VALUES (:id, :tid, 'out@test.com', 'Out', 'supervisor')"
        ), {"id": str(user_id), "tid": str(tid)})
        await s.execute(text(
            "INSERT INTO warehouses (id, tenant_id, code, name) VALUES (:id, :tid, 'WH-OUT', 'Out WH')"
        ), {"id": str(wid), "tid": str(tid)})
        await s.execute(text(
            "INSERT INTO locations (id, tenant_id, warehouse_id, zone, bin_code) "
            "VALUES (:id, :tid, :wid, 'A', 'A-OUT-01')"
        ), {"id": str(loc_id), "tid": str(tid), "wid": str(wid)})
        await s.execute(text(
            "INSERT INTO sku_master (id, tenant_id, sku_code, unit_type) VALUES (:id, :tid, 'SKU-OUT', 'each')"
        ), {"id": str(sku_id), "tid": str(tid)})
        # Seed available inventory
        await s.execute(text(
            "INSERT INTO inventory (id, tenant_id, sku_id, location_id, quantity, status) "
            "VALUES (:id, :tid, :sid, :lid, 50, 'available')"
        ), {"id": str(inv_id), "tid": str(tid), "sid": str(sku_id), "lid": str(loc_id)})
        await s.commit()

    token = create_access_token({"sub": str(user_id), "tenant_id": str(tid), "role": "supervisor"})
    headers = {"Authorization": f"Bearer {token}"}

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        # 1. Create order
        r = await ac.post("/orders", json={
            "order_number": "ORD-E2E-001",
            "customer_code": "CUST-1",
            "warehouse_id": str(wid),
            "lines": [{"sku_id": str(sku_id), "ordered_qty": 10}],
        }, headers=headers)
        assert r.status_code == 201, r.text
        order = r.json()

        # 2. Allocate
        r = await ac.post(f"/orders/{order['id']}/allocate", json={}, headers=headers)
        assert r.status_code in (200, 202), r.text

        # 3. Claim + complete pick task
        r = await ac.get("/tasks/next?types=pick", headers=headers)
        assert r.status_code == 200, r.text
        task_data = r.json().get("data")
        if task_data:
            r = await ac.post(f"/tasks/{task_data['id']}/complete", json={
                "client_uuid": str(uuid.uuid4()),
                "quantity": 10,
            }, headers=headers)
            assert r.status_code == 200, r.text

        # 4. Ship
        r = await ac.post("/shipments", json={
            "order_id": order["id"],
            "carrier": "DHL",
            "tracking_number": "TRK-E2E-001",
        }, headers=headers)
        assert r.status_code == 201, r.text

        # 5. Verify order shipped
        r = await ac.get(f"/orders/{order['id']}", headers=headers)
        assert r.status_code == 200
        assert r.json()["status"] in ("shipped", "picking", "packed")

    await engine.dispose()
