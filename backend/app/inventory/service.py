"""InventoryService — THE ONLY class that writes to inventory or inventory_transactions.

Invariant: every write touches both tables inside a single savepoint.
No other module may import and write to Inventory or InventoryTransaction directly.
"""
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.inventory import Inventory, InventoryStatus, InventoryTransaction, TxnType


class InventoryService:
    """The only writer to inventory and inventory_transactions tables."""

    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def apply_transaction(
        self,
        *,
        tenant_id: uuid.UUID,
        sku_id: uuid.UUID,
        quantity: int,
        txn_type: TxnType,
        performed_by: uuid.UUID,
        task_id: uuid.UUID | None = None,
        from_location_id: uuid.UUID | None = None,
        from_status: InventoryStatus | None = None,
        to_location_id: uuid.UUID | None = None,
        to_status: InventoryStatus | None = None,
        batch_no: str | None = None,
        serial_no: str | None = None,
        reference_type: str | None = None,
        reference_id: uuid.UUID | None = None,
    ) -> InventoryTransaction:
        """Apply one inventory state transition atomically.

        Steps (inside savepoint):
        1. Decrement source row (with FOR UPDATE lock) — raises if insufficient.
        2. Increment / create destination row.
        3. Append ledger entry.
        """
        async with self.db.begin_nested():
            # 1. Decrement source
            if from_location_id is not None and from_status is not None:
                src = await self._get_inventory_row(
                    tenant_id, sku_id, from_location_id, from_status, batch_no, serial_no
                )
                if src is None or src.quantity < quantity:
                    raise ValueError("insufficient_stock")
                src.quantity -= quantity
                if src.quantity == 0:
                    await self.db.delete(src)

            # 2. Increment destination
            if to_location_id is not None and to_status is not None:
                dest = await self._get_or_create_inventory_row(
                    tenant_id, sku_id, to_location_id, to_status, batch_no, serial_no
                )
                dest.quantity += quantity

            # 3. Append ledger entry
            txn = InventoryTransaction(
                tenant_id=tenant_id,
                sku_id=sku_id,
                from_location_id=from_location_id,
                to_location_id=to_location_id,
                from_status=from_status,
                to_status=to_status,
                quantity=quantity,
                txn_type=txn_type,
                task_id=task_id,
                performed_by=performed_by,
                batch_no=batch_no,
                serial_no=serial_no,
                reference_type=reference_type,
                reference_id=reference_id,
            )
            self.db.add(txn)
            await self.db.flush()
            return txn

    async def _get_inventory_row(
        self,
        tenant_id: uuid.UUID,
        sku_id: uuid.UUID,
        location_id: uuid.UUID,
        status: InventoryStatus,
        batch_no: str | None,
        serial_no: str | None,
    ) -> Inventory | None:
        result = await self.db.execute(
            select(Inventory)
            .where(
                Inventory.tenant_id == tenant_id,
                Inventory.sku_id == sku_id,
                Inventory.location_id == location_id,
                Inventory.status == status,
                Inventory.batch_no == batch_no,
                Inventory.serial_no == serial_no,
            )
            .with_for_update()
        )
        return result.scalar_one_or_none()

    async def _get_or_create_inventory_row(
        self,
        tenant_id: uuid.UUID,
        sku_id: uuid.UUID,
        location_id: uuid.UUID,
        status: InventoryStatus,
        batch_no: str | None,
        serial_no: str | None,
    ) -> Inventory:
        row = await self._get_inventory_row(
            tenant_id, sku_id, location_id, status, batch_no, serial_no
        )
        if row is None:
            row = Inventory(
                tenant_id=tenant_id,
                sku_id=sku_id,
                location_id=location_id,
                status=status,
                quantity=0,
                batch_no=batch_no,
                serial_no=serial_no,
            )
            self.db.add(row)
        return row
