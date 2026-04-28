"""InventoryService unit tests.

Pure logic tests use AsyncMock — no DB needed.
DB-dependent tests (atomicity, RLS) require INTEGRATION=1.
"""
import os
import uuid
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.models.inventory import InventoryStatus, TxnType

INTEGRATION = os.getenv("INTEGRATION", "0") == "1"

TENANT_ID = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000001")
SKU_ID = uuid.uuid4()
LOC_A = uuid.uuid4()
LOC_B = uuid.uuid4()
USER_ID = uuid.uuid4()


def _make_inventory_row(qty: int, status: InventoryStatus = InventoryStatus.available):
    row = MagicMock()
    row.quantity = qty
    row.status = status
    return row


@pytest.mark.asyncio
async def test_receipt_adds_to_destination() -> None:
    """apply_transaction with receipt type adds qty to destination row."""
    from app.inventory.service import InventoryService

    db = AsyncMock()
    # _get_inventory_row for destination returns None (new row) then the new row after add
    db.execute = AsyncMock()

    dest_row = _make_inventory_row(0)

    svc = InventoryService(db)
    # Patch private helpers to control row state
    svc._get_inventory_row = AsyncMock(return_value=None)
    svc._get_or_create_inventory_row = AsyncMock(return_value=dest_row)

    # begin_nested() must be an async context manager
    nested_cm = AsyncMock()
    nested_cm.__aenter__ = AsyncMock(return_value=None)
    nested_cm.__aexit__ = AsyncMock(return_value=False)
    db.begin_nested = MagicMock(return_value=nested_cm)
    db.flush = AsyncMock()

    txn = await svc.apply_transaction(
        tenant_id=TENANT_ID,
        sku_id=SKU_ID,
        to_location_id=LOC_B,
        to_status=InventoryStatus.available,
        quantity=10,
        txn_type=TxnType.receipt,
        performed_by=USER_ID,
    )

    # Destination row qty incremented
    assert dest_row.quantity == 10
    # Transaction object added to session
    db.add.assert_called()


@pytest.mark.asyncio
async def test_insufficient_stock_raises() -> None:
    """apply_transaction raises ValueError('insufficient_stock') when source qty < requested."""
    from app.inventory.service import InventoryService

    db = AsyncMock()
    src_row = _make_inventory_row(5)  # only 5 available

    svc = InventoryService(db)
    svc._get_inventory_row = AsyncMock(return_value=src_row)

    nested_cm = AsyncMock()
    nested_cm.__aenter__ = AsyncMock(return_value=None)
    nested_cm.__aexit__ = AsyncMock(return_value=False)
    db.begin_nested = MagicMock(return_value=nested_cm)

    with pytest.raises(ValueError, match="insufficient_stock"):
        await svc.apply_transaction(
            tenant_id=TENANT_ID,
            sku_id=SKU_ID,
            from_location_id=LOC_A,
            from_status=InventoryStatus.available,
            to_location_id=LOC_B,
            to_status=InventoryStatus.reserved,
            quantity=999,  # far more than 5
            txn_type=TxnType.allocation,
            performed_by=USER_ID,
        )


@pytest.mark.asyncio
async def test_move_decrements_source_increments_dest() -> None:
    """Moving qty: source decrements, destination increments."""
    from app.inventory.service import InventoryService

    db = AsyncMock()
    src_row = _make_inventory_row(20)
    dest_row = _make_inventory_row(3)

    svc = InventoryService(db)
    svc._get_inventory_row = AsyncMock(return_value=src_row)
    svc._get_or_create_inventory_row = AsyncMock(return_value=dest_row)

    nested_cm = AsyncMock()
    nested_cm.__aenter__ = AsyncMock(return_value=None)
    nested_cm.__aexit__ = AsyncMock(return_value=False)
    db.begin_nested = MagicMock(return_value=nested_cm)
    db.flush = AsyncMock()

    await svc.apply_transaction(
        tenant_id=TENANT_ID,
        sku_id=SKU_ID,
        from_location_id=LOC_A,
        from_status=InventoryStatus.reserved,
        to_location_id=LOC_B,
        to_status=InventoryStatus.picked,
        quantity=7,
        txn_type=TxnType.pick,
        performed_by=USER_ID,
    )

    assert src_row.quantity == 13  # 20 - 7
    assert dest_row.quantity == 10  # 3 + 7


@pytest.mark.asyncio
async def test_zero_qty_source_row_deleted() -> None:
    """When source reaches 0 after decrement, the row is deleted."""
    from app.inventory.service import InventoryService

    db = AsyncMock()
    src_row = _make_inventory_row(5)
    dest_row = _make_inventory_row(0)

    svc = InventoryService(db)
    svc._get_inventory_row = AsyncMock(return_value=src_row)
    svc._get_or_create_inventory_row = AsyncMock(return_value=dest_row)

    nested_cm = AsyncMock()
    nested_cm.__aenter__ = AsyncMock(return_value=None)
    nested_cm.__aexit__ = AsyncMock(return_value=False)
    db.begin_nested = MagicMock(return_value=nested_cm)
    db.flush = AsyncMock()
    db.delete = AsyncMock()

    await svc.apply_transaction(
        tenant_id=TENANT_ID,
        sku_id=SKU_ID,
        from_location_id=LOC_A,
        from_status=InventoryStatus.available,
        to_location_id=LOC_B,
        to_status=InventoryStatus.reserved,
        quantity=5,  # exact match — source hits 0
        txn_type=TxnType.allocation,
        performed_by=USER_ID,
    )

    db.delete.assert_called_once_with(src_row)


@pytest.mark.skipif(not INTEGRATION, reason="Requires real Postgres (INTEGRATION=1)")
@pytest.mark.asyncio
async def test_atomic_rollback_on_error(pg_db) -> None:
    """DB transaction rolls back fully on insufficient_stock — no partial writes."""
    from sqlalchemy import text
    from app.inventory.service import InventoryService

    svc = InventoryService(pg_db)

    # Count ledger rows before
    before = (await pg_db.execute(text("SELECT count(*) FROM inventory_transactions"))).scalar()

    with pytest.raises(ValueError, match="insufficient_stock"):
        await svc.apply_transaction(
            tenant_id=TENANT_ID,
            sku_id=SKU_ID,
            from_location_id=LOC_A,
            from_status=InventoryStatus.available,
            to_location_id=LOC_B,
            to_status=InventoryStatus.reserved,
            quantity=999999,
            txn_type=TxnType.allocation,
            performed_by=USER_ID,
        )

    after = (await pg_db.execute(text("SELECT count(*) FROM inventory_transactions"))).scalar()
    assert before == after, "Partial write leaked on rollback"
