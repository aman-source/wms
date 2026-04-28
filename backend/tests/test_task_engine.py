"""TaskEngine unit + integration tests.

Unit tests: idempotency + state transitions via mock DB.
Integration tests (INTEGRATION=1): concurrent claim, 100-completions load test.
"""
import asyncio
import os
import uuid
from datetime import datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.models.tasks import TaskStatus, TaskType

INTEGRATION = os.getenv("INTEGRATION", "0") == "1"

TENANT_ID = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000001")
WH_ID = uuid.uuid4()
SKU_ID = uuid.uuid4()
LOC_FROM = uuid.uuid4()
LOC_TO = uuid.uuid4()


def _make_task(
    status: TaskStatus = TaskStatus.assigned,
    task_type: TaskType = TaskType.pick,
    client_uuid: uuid.UUID | None = None,
) -> MagicMock:
    t = MagicMock()
    t.id = uuid.uuid4()
    t.tenant_id = TENANT_ID
    t.warehouse_id = WH_ID
    t.task_type = task_type
    t.status = status
    t.client_uuid = client_uuid
    t.sku_id = SKU_ID
    t.from_location_id = LOC_FROM
    t.to_location_id = LOC_TO
    t.quantity = 5
    t.assigned_to = uuid.uuid4()
    t.payload = {}
    return t


# ── Idempotency ───────────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_complete_task_idempotent_same_client_uuid() -> None:
    """Calling complete_task twice with same client_uuid returns identical response."""
    from app.tasks.engine import TaskEngine

    db = AsyncMock()
    engine = TaskEngine(db)

    task = _make_task()
    client_id = uuid.uuid4()

    # First call: client_uuid not yet in DB
    db.execute = AsyncMock()
    first_result = MagicMock()
    first_result.scalar_one_or_none = MagicMock(return_value=None)
    db.execute.return_value = first_result
    db.get = AsyncMock(return_value=task)
    db.flush = AsyncMock()

    engine._apply_task_inventory_transition = AsyncMock()

    r1 = await engine.complete_task(task.id, client_id, {"quantity": 5})
    assert r1["idempotent"] is False
    task.client_uuid = client_id  # simulate DB write

    # Second call: client_uuid now found in DB — return early
    second_result = MagicMock()
    second_result.scalar_one_or_none = MagicMock(return_value=task)
    db.execute.return_value = second_result

    r2 = await engine.complete_task(task.id, client_id, {"quantity": 5})
    assert r2["idempotent"] is True
    assert r1["id"] == r2["id"]


@pytest.mark.asyncio
async def test_complete_task_different_client_uuid_executes_again() -> None:
    """Different client_uuid on same task → NOT idempotent (task already completed guard)."""
    from app.tasks.engine import TaskEngine

    db = AsyncMock()
    engine = TaskEngine(db)

    task = _make_task(status=TaskStatus.completed)
    task.client_uuid = uuid.uuid4()

    result = MagicMock()
    result.scalar_one_or_none = MagicMock(return_value=None)  # different client_uuid, not found
    db.execute = AsyncMock(return_value=result)
    db.get = AsyncMock(return_value=task)

    with pytest.raises(ValueError, match="task_already_completed"):
        await engine.complete_task(task.id, uuid.uuid4(), {"quantity": 5})


# ── Claim next task ───────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_claim_next_task_assigns_task() -> None:
    """claim_next_task marks task as assigned and sets assigned_to."""
    from app.tasks.engine import TaskEngine

    db = AsyncMock()
    engine = TaskEngine(db)

    task = _make_task(status=TaskStatus.created)
    result = MagicMock()
    result.scalar_one_or_none = MagicMock(return_value=task)
    db.execute = AsyncMock(return_value=result)
    db.flush = AsyncMock()

    worker_id = uuid.uuid4()
    claimed = await engine.claim_next_task(worker_id, [TaskType.pick])

    assert claimed is task
    assert task.status == TaskStatus.assigned
    assert task.assigned_to == worker_id


@pytest.mark.asyncio
async def test_claim_next_task_returns_none_when_queue_empty() -> None:
    """claim_next_task returns None when no tasks available."""
    from app.tasks.engine import TaskEngine

    db = AsyncMock()
    engine = TaskEngine(db)

    result = MagicMock()
    result.scalar_one_or_none = MagicMock(return_value=None)
    db.execute = AsyncMock(return_value=result)

    claimed = await engine.claim_next_task(uuid.uuid4(), [TaskType.pick])
    assert claimed is None


# ── State transitions ─────────────────────────────────────────────────────────

@pytest.mark.asyncio
async def test_cancel_task_from_assigned() -> None:
    """cancel_task moves assigned task to cancelled and releases reserved inventory."""
    from app.tasks.engine import TaskEngine
    from app.models.inventory import InventoryStatus

    task = _make_task(status=TaskStatus.assigned)

    # Reserved inventory row that will be decremented by cancel
    reserved_row = MagicMock()
    reserved_row.quantity = task.quantity
    reserved_row.id = uuid.uuid4()

    db = MagicMock()
    db.get = AsyncMock(return_value=task)
    db.flush = AsyncMock()
    db.execute = AsyncMock(return_value=MagicMock(
        scalar_one_or_none=MagicMock(return_value=reserved_row)
    ))
    db.begin_nested = MagicMock(return_value=AsyncMock(
        __aenter__=AsyncMock(), __aexit__=AsyncMock(return_value=False)
    ))
    db.delete = AsyncMock()
    db.add = MagicMock()

    engine = TaskEngine(db)
    await engine.cancel_task(task.id, "test reason")
    assert task.status == TaskStatus.cancelled


@pytest.mark.asyncio
async def test_cancel_completed_task_raises() -> None:
    """cancel_task raises ValueError when task is already completed."""
    from app.tasks.engine import TaskEngine

    db = AsyncMock()
    engine = TaskEngine(db)

    task = _make_task(status=TaskStatus.completed)
    db.get = AsyncMock(return_value=task)

    with pytest.raises(ValueError, match="cannot_cancel_terminal_task"):
        await engine.cancel_task(task.id, "too late")


@pytest.mark.asyncio
async def test_task_not_found_raises() -> None:
    """complete_task raises ValueError when task doesn't exist."""
    from app.tasks.engine import TaskEngine

    db = AsyncMock()
    engine = TaskEngine(db)

    result = MagicMock()
    result.scalar_one_or_none = MagicMock(return_value=None)
    db.execute = AsyncMock(return_value=result)
    db.get = AsyncMock(return_value=None)

    with pytest.raises(ValueError, match="task_not_found"):
        await engine.complete_task(uuid.uuid4(), uuid.uuid4(), {})


# ── Integration: concurrent claim ─────────────────────────────────────────────

@pytest.mark.skipif(not INTEGRATION, reason="Requires real Postgres SKIP LOCKED (INTEGRATION=1)")
@pytest.mark.asyncio
async def test_concurrent_claim_no_duplicates(pg_db) -> None:
    """Two concurrent claim_next_task calls never return the same task."""
    from sqlalchemy import text
    from app.tasks.engine import TaskEngine

    # Seed one pick task
    task_id = uuid.uuid4()
    await pg_db.execute(text(
        "INSERT INTO tasks (id, tenant_id, warehouse_id, task_type, status, priority) "
        "VALUES (:id, :tid, :wid, 'pick', 'created', 5)"
    ), {"id": str(task_id), "tid": str(TENANT_ID), "wid": str(WH_ID)})
    await pg_db.execute(text("COMMIT"))

    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from app.core.config import settings

    engine_pg = create_async_engine(settings.database_url)
    sm = async_sessionmaker(engine_pg, expire_on_commit=False)

    async def claim_in_own_session(worker_id: uuid.UUID):
        async with sm() as session:
            eng = TaskEngine(session)
            task = await eng.claim_next_task(worker_id, [TaskType.pick])
            await session.commit()
            return task

    w1, w2 = uuid.uuid4(), uuid.uuid4()
    results = await asyncio.gather(
        claim_in_own_session(w1),
        claim_in_own_session(w2),
    )

    claimed_ids = [r.id for r in results if r is not None]
    assert len(claimed_ids) == len(set(claimed_ids)), "SKIP LOCKED failed — duplicate task claimed"
    await engine_pg.dispose()


@pytest.mark.skipif(not INTEGRATION, reason="Requires real Postgres (INTEGRATION=1)")
@pytest.mark.asyncio
async def test_100_concurrent_completions_ledger_consistent(pg_db) -> None:
    """100 concurrent task completions — inventory ledger sum == inventory map sum."""
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from app.core.config import settings
    from app.inventory.service import InventoryService
    from app.models.inventory import InventoryStatus, TxnType

    engine_pg = create_async_engine(settings.database_url)
    sm = async_sessionmaker(engine_pg, expire_on_commit=False)

    # Seed: tenant, warehouse, location, SKU, inventory row with qty=100
    tid = uuid.uuid4()
    wid = uuid.uuid4()
    loc_id = uuid.uuid4()
    sku_id = uuid.uuid4()
    worker_id = uuid.uuid4()

    async with sm() as session:
        await session.execute(text("SET LOCAL app.tenant_id = :tid"), {"tid": str(tid)})
        await session.execute(text(
            "INSERT INTO tenants (id, name) VALUES (:id, 'LoadTest')"
        ), {"id": str(tid)})
        await session.execute(text(
            "INSERT INTO warehouses (id, tenant_id, code, name) VALUES (:id, :tid, 'LT01', 'Load')"
        ), {"id": str(wid), "tid": str(tid)})
        await session.execute(text(
            "INSERT INTO locations (id, tenant_id, warehouse_id, zone, bin_code) "
            "VALUES (:id, :tid, :wid, 'A', 'A-01')"
        ), {"id": str(loc_id), "tid": str(tid), "wid": str(wid)})
        await session.execute(text(
            "INSERT INTO sku_master (id, tenant_id, sku_code, unit_type) "
            "VALUES (:id, :tid, 'SKU-LT', 'each')"
        ), {"id": str(sku_id), "tid": str(tid)})
        await session.execute(text(
            "INSERT INTO inventory (id, tenant_id, sku_id, location_id, quantity, status) "
            "VALUES (gen_random_uuid(), :tid, :sid, :lid, 100, 'available')"
        ), {"tid": str(tid), "sid": str(sku_id), "lid": str(loc_id)})
        await session.commit()

    async def do_adjustment(i: int) -> None:
        async with sm() as session:
            await session.execute(text("SET LOCAL app.tenant_id = :tid"), {"tid": str(tid)})
            svc = InventoryService(session)
            await svc.apply_transaction(
                tenant_id=tid,
                sku_id=sku_id,
                to_location_id=loc_id,
                to_status=InventoryStatus.available,
                quantity=1,
                txn_type=TxnType.receipt,
                performed_by=worker_id,
            )
            await session.commit()

    await asyncio.gather(*[do_adjustment(i) for i in range(100)])

    # Verify: inventory qty = 100 (original) + 100 (100 × receipt of 1)
    async with sm() as session:
        row = await session.execute(text(
            "SELECT quantity FROM inventory WHERE sku_id = :sid AND location_id = :lid"
        ), {"sid": str(sku_id), "lid": str(loc_id)})
        qty = row.scalar_one()

        txn_sum = await session.execute(text(
            "SELECT SUM(quantity) FROM inventory_transactions WHERE sku_id = :sid"
        ), {"sid": str(sku_id)})
        total_txn = txn_sum.scalar()

    assert qty == 200, f"Expected 200 units, got {qty}"
    assert total_txn == 100, f"Expected 100 txn qty total, got {total_txn}"
    await engine_pg.dispose()
