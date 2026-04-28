"""ReturnService — RMA create, list, receive, and disposition (restock / scrap)."""
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.inventory.service import InventoryService
from app.models.inventory import InventoryStatus, TxnType
from app.models.returns import Rma, RmaLine
from app.tasks.engine import TaskEngine
from app.models.tasks import TaskType


class ReturnService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ── CRUD ──────────────────────────────────────────────────────────────────

    async def create_rma(
        self,
        *,
        tenant_id: uuid.UUID,
        rma_number: str,
        customer_code: str,
        lines: list[dict],
        original_order_id: uuid.UUID | None = None,
        reason: str | None = None,
    ) -> Rma:
        rma = Rma(
            tenant_id=tenant_id,
            rma_number=rma_number,
            customer_code=customer_code,
            original_order_id=original_order_id,
            reason=reason,
        )
        self.db.add(rma)
        await self.db.flush()

        for line in lines:
            self.db.add(RmaLine(
                tenant_id=tenant_id,
                rma_id=rma.id,
                sku_id=line["sku_id"],
                quantity=line["quantity"],
            ))
        await self.db.flush()
        return rma

    async def get_rma(self, rma_id: uuid.UUID) -> Rma | None:
        return await self.db.get(Rma, rma_id)

    async def list_rmas(
        self,
        tenant_id: uuid.UUID,
        status: str | None = None,
    ) -> list[Rma]:
        q = select(Rma).where(Rma.tenant_id == tenant_id)
        if status:
            q = q.where(Rma.status == status)
        result = await self.db.execute(q.order_by(Rma.created_at.desc()))
        return list(result.scalars().all())

    async def receive_rma(self, rma_id: uuid.UUID) -> Rma:
        """Mark RMA as received — status opened→received."""
        rma = await self.db.get(Rma, rma_id)
        if rma is None:
            raise ValueError("rma_not_found")
        rma.status = "received"
        await self.db.flush()
        return rma

    # ── Disposition ───────────────────────────────────────────────────────────

    async def set_disposition(
        self,
        *,
        rma_line_id: uuid.UUID,
        disposition: str,
        location_id: uuid.UUID,
        warehouse_id: uuid.UUID,
        performed_by: uuid.UUID,
    ) -> dict:
        """Apply disposition to an RMA line.

        restock → receipt txn (return→available) + putaway task
        scrap   → adjustment txn (return→damaged)
        """
        line = await self.db.get(RmaLine, rma_line_id)
        if line is None:
            raise ValueError("rma_line_not_found")

        rma = await self.db.get(Rma, line.rma_id)
        if rma is None:
            raise ValueError("rma_not_found")

        inv = InventoryService(self.db)

        if disposition == "restock":
            # Goods arrive from the customer — no internal source row to decrement
            await inv.apply_transaction(
                tenant_id=rma.tenant_id,
                sku_id=line.sku_id,
                from_location_id=None,
                from_status=None,
                to_location_id=location_id,
                to_status=InventoryStatus.available,
                quantity=line.quantity,
                txn_type=TxnType.return_,
                performed_by=performed_by,
                reference_type="rma_line",
                reference_id=line.id,
            )
            engine = TaskEngine(self.db)
            task = await engine.create_task(
                tenant_id=rma.tenant_id,
                warehouse_id=warehouse_id,
                task_type=TaskType.putaway,
                sku_id=line.sku_id,
                quantity=line.quantity,
                to_location_id=location_id,
                reference_type="rma_line",
                reference_id=line.id,
            )
            line.disposition = "restock"
            await self.db.flush()
            return {"disposition": "restock", "task_id": str(task.id)}

        elif disposition == "scrap":
            await inv.apply_transaction(
                tenant_id=rma.tenant_id,
                sku_id=line.sku_id,
                from_location_id=location_id,
                from_status=InventoryStatus.available,
                to_location_id=location_id,
                to_status=InventoryStatus.damaged,
                quantity=line.quantity,
                txn_type=TxnType.adjustment,
                performed_by=performed_by,
                reference_type="rma_line",
                reference_id=line.id,
            )
            line.disposition = "scrap"
            await self.db.flush()
            return {"disposition": "scrap"}

        else:
            raise ValueError(f"unknown_disposition: {disposition}")
