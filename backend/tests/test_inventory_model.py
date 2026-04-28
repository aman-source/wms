"""Tests for inventory + task models.

Append-only enforcement test requires real Postgres (INTEGRATION=1).
Model import/structure tests run without a DB.
"""
import os
import uuid

import pytest

INTEGRATION = os.getenv("INTEGRATION", "0") == "1"


def test_inventory_status_values() -> None:
    from app.models.inventory import InventoryStatus

    assert set(InventoryStatus.__members__) == {
        "available", "reserved", "picked", "packed", "shipped", "damaged", "quarantine"
    }


def test_txn_type_values() -> None:
    from app.models.inventory import TxnType

    assert set(TxnType.__members__) == {
        "receipt", "putaway", "allocation", "pick", "pack", "ship",
        "adjustment", "return_", "move", "cycle_count"
    }


def test_task_status_values() -> None:
    from app.models.tasks import TaskStatus

    assert set(TaskStatus.__members__) == {
        "created", "assigned", "in_progress", "completed", "closed", "cancelled", "exception"
    }


def test_task_type_values() -> None:
    from app.models.tasks import TaskType

    assert set(TaskType.__members__) == {
        "putaway", "pick", "pack", "ship", "move", "cycle_count", "adjust", "rma_inspect"
    }


def test_inventory_model_has_required_columns() -> None:
    from app.models.inventory import Inventory

    cols = {c.key for c in Inventory.__table__.columns}
    for required in ("id", "tenant_id", "sku_id", "location_id", "quantity", "status"):
        assert required in cols, f"Inventory missing column: {required}"


def test_inventory_transaction_model_has_required_columns() -> None:
    from app.models.inventory import InventoryTransaction

    cols = {c.key for c in InventoryTransaction.__table__.columns}
    for required in ("id", "tenant_id", "sku_id", "quantity", "txn_type"):
        assert required in cols, f"InventoryTransaction missing column: {required}"


def test_task_model_has_client_uuid_unique() -> None:
    from sqlalchemy import UniqueConstraint
    from app.models.tasks import Task

    col = Task.__table__.c.get("client_uuid")
    assert col is not None
    # UniqueConstraint objects are unique by definition — just check one exists for client_uuid
    uc_cols = [
        c for c in Task.__table__.constraints
        if isinstance(c, UniqueConstraint)
        and "client_uuid" in [col.name for col in c.columns]
    ]
    assert uc_cols, "client_uuid must have UNIQUE constraint"


@pytest.mark.skipif(not INTEGRATION, reason="Requires Postgres RULE (INTEGRATION=1)")
@pytest.mark.asyncio
async def test_cannot_update_inventory_transaction(pg_db) -> None:
    """Postgres RULE converts UPDATE to NOTHING — ledger is append-only."""
    from sqlalchemy import text

    tenant_id = uuid.uuid4()
    txn_id = uuid.uuid4()

    # Insert a minimal transaction row directly (bypass FK for test isolation)
    await pg_db.execute(text(
        "INSERT INTO inventory_transactions "
        "(id, tenant_id, sku_id, quantity, txn_type) "
        "VALUES (:id, :tid, gen_random_uuid(), 10, 'receipt')"
    ), {"id": str(txn_id), "tid": str(tenant_id)})

    # Attempt UPDATE — Postgres RULE converts to NOTHING
    await pg_db.execute(text(
        "UPDATE inventory_transactions SET quantity = 999 WHERE id = :id"
    ), {"id": str(txn_id)})

    row = await pg_db.execute(
        text("SELECT quantity FROM inventory_transactions WHERE id = :id"),
        {"id": str(txn_id)},
    )
    qty = row.scalar_one_or_none()
    assert qty != 999, "Append-only RULE failed — UPDATE was not blocked"


@pytest.mark.skipif(not INTEGRATION, reason="Requires Postgres RULE (INTEGRATION=1)")
@pytest.mark.asyncio
async def test_cannot_delete_inventory_transaction(pg_db) -> None:
    """Postgres RULE converts DELETE to NOTHING."""
    from sqlalchemy import text

    txn_id = uuid.uuid4()
    tenant_id = uuid.uuid4()

    await pg_db.execute(text(
        "INSERT INTO inventory_transactions "
        "(id, tenant_id, sku_id, quantity, txn_type) "
        "VALUES (:id, :tid, gen_random_uuid(), 5, 'receipt')"
    ), {"id": str(txn_id), "tid": str(tenant_id)})

    await pg_db.execute(text(
        "DELETE FROM inventory_transactions WHERE id = :id"
    ), {"id": str(txn_id)})

    row = await pg_db.execute(
        text("SELECT id FROM inventory_transactions WHERE id = :id"),
        {"id": str(txn_id)},
    )
    assert row.scalar_one_or_none() is not None, "Append-only RULE failed — DELETE was not blocked"
