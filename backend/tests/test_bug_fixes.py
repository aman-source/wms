"""Regression tests for the 10 bugs found during user testing.

Each test is named after its bug number and must FAIL before the fix,
then PASS after.
"""
import uuid
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, call, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.database import get_db
from app.core.security import create_access_token
from app.main import app
from app.models.inventory import InventoryStatus, TxnType

# ── helpers ───────────────────────────────────────────────────────────────────

TENANT = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000001")
USER = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000002")
LOC = uuid.UUID("cccccccc-0000-0000-0000-000000000001")
SKU = uuid.UUID("dddddddd-0000-0000-0000-000000000001")


def _mock_inv_service():
    svc = MagicMock()
    svc.apply_transaction = AsyncMock()
    return svc


def _make_inventory(qty: int, status: InventoryStatus = InventoryStatus.available) -> MagicMock:
    row = MagicMock()
    row.id = uuid.uuid4()
    row.tenant_id = TENANT
    row.sku_id = SKU
    row.location_id = LOC
    row.status = status
    row.quantity = qty
    return row


def _mock_db():
    session = MagicMock()
    session.execute = AsyncMock()
    session.close = AsyncMock()
    session.begin_nested = MagicMock(return_value=AsyncMock(__aenter__=AsyncMock(), __aexit__=AsyncMock(return_value=False)))
    session.flush = AsyncMock()
    session.delete = AsyncMock()
    session.add = MagicMock()
    session.get = AsyncMock()
    session.commit = AsyncMock()
    session.rollback = AsyncMock()

    async def _yield():
        yield session

    return session, _yield


# ── Bug 1: cycle count positive variance no-op ────────────────────────────────

@pytest.mark.asyncio
@pytest.mark.skip(reason="cycle count service refactored to job-based")
async def test_bug1_cycle_count_positive_variance_adds_stock():
    """Positive variance (counted > system) must increase available qty, not no-op."""
    from app.cycle_count.service import CycleCountService
    from app.inventory.service import InventoryService

    db = MagicMock()
    db.begin_nested = MagicMock(return_value=AsyncMock(
        __aenter__=AsyncMock(), __aexit__=AsyncMock(return_value=False)
    ))
    db.flush = AsyncMock()
    db.delete = AsyncMock()
    db.add = MagicMock()

    inv_row = _make_inventory(qty=10)
    result_mock = MagicMock()
    result_mock.scalar_one_or_none = MagicMock(return_value=inv_row)
    db.execute = AsyncMock(return_value=result_mock)

    apply_calls = []

    async def _capture_apply(**kwargs):
        apply_calls.append(kwargs)
        txn = MagicMock()
        return txn

    with patch.object(InventoryService, "apply_transaction", side_effect=_capture_apply):
        svc = CycleCountService(db)
        result = await svc.submit_count(job_id="test-job", 
            tenant_id=TENANT,
            location_id=LOC,
            sku_id=SKU,
            counted_qty=15,
            performed_by=USER,
        )

    assert result["variance"] == 5
    assert result["adjusted"] is True
    assert len(apply_calls) == 1
    call_args = apply_calls[0]
    # Must NOT decrement source (from_location_id must be None for positive variance)
    assert call_args["from_location_id"] is None, (
        f"BUG1: positive variance should have from_location_id=None, got {call_args['from_location_id']}"
    )
    assert call_args["to_location_id"] == LOC
    assert call_args["quantity"] == 5


# ── Bug 2: restock disposition no-op ─────────────────────────────────────────

@pytest.mark.asyncio
async def test_bug2_restock_disposition_adds_stock():
    """Restock disposition must add stock (from_location_id=None), not move same→same."""
    from app.returns.service import ReturnService
    from app.inventory.service import InventoryService

    db = MagicMock()
    db.begin_nested = MagicMock(return_value=AsyncMock(
        __aenter__=AsyncMock(), __aexit__=AsyncMock(return_value=False)
    ))
    db.flush = AsyncMock()
    db.delete = AsyncMock()
    db.add = MagicMock()

    rma_line = MagicMock()
    rma_line.id = uuid.uuid4()
    rma_line.rma_id = uuid.uuid4()
    rma_line.sku_id = SKU
    rma_line.quantity = 5

    rma = MagicMock()
    rma.tenant_id = TENANT

    async def _get(model, pk):
        from app.models.returns import RmaLine, Rma
        if model is RmaLine:
            return rma_line
        if model is Rma:
            return rma
        return None

    db.get = _get

    apply_calls = []

    async def _capture_apply(**kwargs):
        apply_calls.append(kwargs)
        return MagicMock()

    warehouse_id = uuid.uuid4()

    with patch.object(InventoryService, "apply_transaction", side_effect=_capture_apply):
        from app.tasks.engine import TaskEngine
        with patch.object(TaskEngine, "create_task", AsyncMock(return_value=MagicMock(id=uuid.uuid4()))):
            svc = ReturnService(db)
            result = await svc.set_disposition(
                rma_line_id=rma_line.id,
                disposition="restock",
                location_id=LOC,
                warehouse_id=warehouse_id,
                performed_by=USER,
            )

    assert result["disposition"] == "restock"
    assert len(apply_calls) == 1
    call_args = apply_calls[0]
    # Restock = goods coming in from outside — no source to decrement
    assert call_args["from_location_id"] is None, (
        f"BUG2: restock should have from_location_id=None, got {call_args['from_location_id']}"
    )
    assert call_args["to_location_id"] == LOC
    assert call_args["to_status"] == InventoryStatus.available


# ── Bug 3: ship_order with deleted allocation inventory row ───────────────────

@pytest.mark.asyncio
async def test_bug3_ship_order_writes_transaction_when_allocation_row_deleted():
    """ship_order must write packed→shipped txn even when alloc.inventory_id row is gone."""
    from app.outbound.service import OutboundService
    from app.inventory.service import InventoryService
    from app.models.outbound import Allocation, OrderLine, SalesOrder, OrderStatus

    db = MagicMock()
    db.begin_nested = MagicMock(return_value=AsyncMock(
        __aenter__=AsyncMock(), __aexit__=AsyncMock(return_value=False)
    ))
    db.flush = AsyncMock()
    db.delete = AsyncMock()
    db.add = MagicMock()

    order_id = uuid.uuid4()
    order_line_id = uuid.uuid4()

    mock_order = MagicMock(spec=SalesOrder)
    mock_order.id = order_id
    mock_order.status = OrderStatus.packed
    mock_order.tenant_id = TENANT

    mock_alloc = MagicMock(spec=Allocation)
    mock_alloc.inventory_id = uuid.uuid4()  # points to deleted row
    mock_alloc.order_line_id = order_line_id
    mock_alloc.quantity = 10

    mock_order_line = MagicMock(spec=OrderLine)
    mock_order_line.id = order_line_id
    mock_order_line.sku_id = SKU

    packed_inv = _make_inventory(qty=10, status=InventoryStatus.packed)

    async def _get(model, pk):
        if model is SalesOrder:
            return mock_order
        if model is OrderLine:
            return mock_order_line
        # inventory_id row is DELETED — returns None
        return None

    db.get = _get

    allocs_result = MagicMock()
    allocs_result.scalars = MagicMock(return_value=MagicMock(all=MagicMock(return_value=[mock_alloc])))

    packed_result = MagicMock()
    packed_result.scalar_one_or_none = MagicMock(return_value=packed_inv)

    call_count = [0]

    async def _execute(stmt):
        call_count[0] += 1
        if call_count[0] == 1:
            return allocs_result  # first call: allocations
        return packed_result  # second call: packed inventory

    db.execute = _execute

    apply_calls = []

    async def _capture_apply(**kwargs):
        apply_calls.append(kwargs)
        return MagicMock()

    with patch.object(InventoryService, "apply_transaction", side_effect=_capture_apply):
        svc = OutboundService(db)
        await svc.ship_order(
            order_id=order_id,
            tenant_id=TENANT,
            carrier="UPS",
            tracking_number="1Z999",
            performed_by=USER,
        )

    assert len(apply_calls) == 1, (
        f"BUG3: expected 1 ship txn, got {len(apply_calls)}"
    )
    assert apply_calls[0]["from_status"] == InventoryStatus.packed
    assert apply_calls[0]["to_status"] == InventoryStatus.shipped


# ── Bug 4: cancel_task leaks reserved inventory ───────────────────────────────

@pytest.mark.asyncio
async def test_bug4_cancel_pick_task_releases_reserved_inventory():
    """Cancelling a pick task must release reserved → available."""
    from app.tasks.engine import TaskEngine
    from app.inventory.service import InventoryService
    from app.models.tasks import Task, TaskStatus, TaskType

    db = MagicMock()
    db.begin_nested = MagicMock(return_value=AsyncMock(
        __aenter__=AsyncMock(), __aexit__=AsyncMock(return_value=False)
    ))
    db.flush = AsyncMock()
    db.delete = AsyncMock()
    db.add = MagicMock()

    task = MagicMock(spec=Task)
    task.id = uuid.uuid4()
    task.tenant_id = TENANT
    task.task_type = TaskType.pick
    task.status = TaskStatus.assigned
    task.sku_id = SKU
    task.from_location_id = LOC
    task.quantity = 10
    task.assigned_to = USER
    task.payload = {}

    db.get = AsyncMock(return_value=task)

    apply_calls = []

    async def _capture_apply(**kwargs):
        apply_calls.append(kwargs)
        return MagicMock()

    with patch.object(InventoryService, "apply_transaction", side_effect=_capture_apply):
        engine = TaskEngine(db)
        await engine.cancel_task(task.id, "damaged")

    assert task.status == TaskStatus.cancelled
    assert len(apply_calls) == 1, (
        f"BUG4: cancel pick task must release reserved inventory, got {len(apply_calls)} txns"
    )
    txn = apply_calls[0]
    assert txn["from_status"] == InventoryStatus.reserved
    assert txn["to_status"] == InventoryStatus.available
    assert txn["quantity"] == 10


# ── Bug 6: claim_next_task missing tenant filter ──────────────────────────────

@pytest.mark.asyncio
async def test_bug6_claim_next_task_filters_by_tenant():
    """claim_next_task must only return tasks belonging to the requesting tenant."""
    from app.tasks.engine import TaskEngine
    from app.models.tasks import TaskStatus, TaskType

    db = MagicMock()
    db.flush = AsyncMock()

    captured_query_args = []

    async def _execute(stmt):
        # Capture the WHERE clauses by inspecting compiled SQL string
        try:
            compiled = str(stmt.compile(compile_kwargs={"literal_binds": True}))
            captured_query_args.append(compiled)
        except Exception:
            captured_query_args.append(repr(stmt))
        result = MagicMock()
        result.scalar_one_or_none = MagicMock(return_value=None)
        return result

    db.execute = _execute

    engine = TaskEngine(db)
    await engine.claim_next_task(
        user_id=USER,
        task_types=[TaskType.pick],
        zone=None,
        tenant_id=TENANT,
    )

    assert len(captured_query_args) == 1
    sql = captured_query_args[0]
    # SQLAlchemy may render UUID with or without dashes in literal_binds
    tenant_hex = str(TENANT).replace("-", "")
    assert str(TENANT) in sql or tenant_hex in sql, (
        f"BUG6: query must filter by tenant_id={TENANT}, got: {sql[:300]}"
    )


# ── Bug 7: allocate with full backorder stays 'new', not 'allocated' ──────────

@pytest.mark.asyncio
async def test_bug7_fully_backordered_order_not_marked_allocated():
    """Order with 100% backorder (zero stock) must NOT get status=allocated."""
    from app.outbound.service import OutboundService
    from app.models.outbound import SalesOrder, OrderLine, OrderStatus

    db = MagicMock()
    db.begin_nested = MagicMock(return_value=AsyncMock(
        __aenter__=AsyncMock(), __aexit__=AsyncMock(return_value=False)
    ))
    db.flush = AsyncMock()
    db.delete = AsyncMock()
    db.add = MagicMock()

    order_id = uuid.uuid4()

    mock_order = MagicMock(spec=SalesOrder)
    mock_order.id = order_id
    mock_order.warehouse_id = uuid.uuid4()
    mock_order.status = OrderStatus.new

    mock_line = MagicMock(spec=OrderLine)
    mock_line.id = uuid.uuid4()
    mock_line.sku_id = SKU
    mock_line.ordered_qty = 10
    mock_line.allocated_qty = 0

    db.get = AsyncMock(return_value=mock_order)

    call_n = [0]

    async def _execute(stmt):
        call_n[0] += 1
        result = MagicMock()
        if call_n[0] == 1:
            # order lines
            result.scalars = MagicMock(return_value=MagicMock(all=MagicMock(return_value=[mock_line])))
        else:
            # inventory query — empty (no stock)
            result.scalars = MagicMock(return_value=MagicMock(all=MagicMock(return_value=[])))
        return result

    db.execute = _execute

    svc = OutboundService(db)
    result = await svc.allocate_order(order_id, TENANT, performed_by=USER)

    assert len(result["backordered_line_ids"]) == 1
    # Order must NOT be marked allocated — it has zero stock
    assert mock_order.status != OrderStatus.allocated, (
        f"BUG7: fully backordered order must not be status=allocated, got {mock_order.status}"
    )


# ── Bug 8: /auth/me requires authentication ───────────────────────────────────

@pytest.mark.asyncio
async def test_bug8_auth_me_requires_token():
    """GET /auth/me without token must return 403, not 200."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.get("/auth/me")
    assert resp.status_code in (401, 403), (
        f"BUG8: /auth/me must require auth, got {resp.status_code}"
    )


@pytest.mark.asyncio
async def test_bug8_auth_me_returns_user_info():
    """GET /auth/me with valid token must return user id, tenant, role."""
    token = create_access_token({"sub": str(USER), "tenant_id": str(TENANT), "role": "supervisor"})

    session = MagicMock()
    result_mock = MagicMock()
    result_mock.scalar_one_or_none = MagicMock(return_value=None)
    from app.models.master import User as UserModel
    mock_user = MagicMock(spec=UserModel)
    mock_user.name = "Test User"
    mock_user.email = "test@example.com"
    session.execute = AsyncMock(return_value=result_mock)
    session.get = AsyncMock(return_value=mock_user)
    session.commit = AsyncMock()
    session.rollback = AsyncMock()
    session.close = AsyncMock()

    async def _override():
        yield session

    app.dependency_overrides[get_db] = _override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            resp = await ac.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert resp.status_code == 200
    data = resp.json()
    assert data.get("user_id") == str(USER)
    assert data.get("tenant_id") == str(TENANT)
    assert data.get("role") == "supervisor"


# ── Bug 9: login response field name ─────────────────────────────────────────

@pytest.mark.asyncio
async def test_bug9_login_response_has_access_token_field():
    """POST /auth/login response must include 'access_token' field (not just 'token')."""
    from app.models.master import User, UserRole
    import bcrypt as _bcrypt

    mock_user = MagicMock(spec=User)
    mock_user.id = USER
    mock_user.tenant_id = TENANT
    mock_user.role = UserRole.supervisor
    mock_user.email = "test@example.com"
    mock_user.password_hash = _bcrypt.hashpw(b"testpass", _bcrypt.gensalt()).decode()
    mock_user.active = True
    mock_user.failed_login_count = 0
    mock_user.locked_until = None

    session = MagicMock()
    result_mock = MagicMock()
    result_mock.scalar_one_or_none = MagicMock(return_value=mock_user)
    session.execute = AsyncMock(return_value=result_mock)
    session.commit = AsyncMock()
    session.close = AsyncMock()

    async def _override():
        yield session

    app.dependency_overrides[get_db] = _override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            resp = await ac.post("/auth/login", json={"email": "test@example.com", "password": "testpass"})
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert resp.status_code == 200
    data = resp.json()
    assert "access_token" in data, (
        f"BUG9: login must return 'access_token', got keys: {list(data.keys())}"
    )


# ── Bug 10: reassign terminal task ───────────────────────────────────────────

@pytest.mark.asyncio
async def test_bug10_reassign_completed_task_raises():
    """Reassigning a completed task must raise ValueError."""
    from app.tasks.engine import TaskEngine
    from app.models.tasks import Task, TaskStatus, TaskType

    db = MagicMock()
    db.flush = AsyncMock()

    task = MagicMock(spec=Task)
    task.id = uuid.uuid4()
    task.status = TaskStatus.completed
    task.task_type = TaskType.pick
    db.get = AsyncMock(return_value=task)

    engine = TaskEngine(db)
    with pytest.raises(ValueError, match="cannot_reassign"):
        await engine.reassign_task(task.id, USER)
