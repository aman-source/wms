"""TaskEngine — manages task lifecycle and delegates inventory transitions.

Invariants:
- claim_next_task uses SELECT FOR UPDATE SKIP LOCKED (atomic, no duplicates).
- complete_task is idempotent via client_uuid UNIQUE constraint.
- Inventory transitions delegated to InventoryService exclusively.
"""
import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.inventory.service import InventoryService
from app.models.inventory import InventoryStatus, TxnType
from app.models.tasks import Task, TaskStatus, TaskType

# Maps task_type → (from_status, to_status, txn_type)
_TASK_INVENTORY_MAP: dict[TaskType, tuple[InventoryStatus, InventoryStatus, TxnType]] = {
    TaskType.putaway: (InventoryStatus.available, InventoryStatus.available, TxnType.putaway),
    TaskType.pick: (InventoryStatus.reserved, InventoryStatus.picked, TxnType.pick),
    TaskType.pack: (InventoryStatus.picked, InventoryStatus.packed, TxnType.pack),
    TaskType.ship: (InventoryStatus.packed, InventoryStatus.shipped, TxnType.ship),
}


class TaskEngine:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.inv = InventoryService(db)

    # ── Creation ──────────────────────────────────────────────────────────────

    async def create_task(
        self,
        *,
        tenant_id: uuid.UUID,
        warehouse_id: uuid.UUID,
        task_type: TaskType,
        **kwargs,
    ) -> Task:
        task = Task(
            tenant_id=tenant_id,
            warehouse_id=warehouse_id,
            task_type=task_type,
            **kwargs,
        )
        self.db.add(task)
        await self.db.flush()
        return task

    # ── Claim ─────────────────────────────────────────────────────────────────

    async def claim_next_task(
        self,
        user_id: uuid.UUID,
        task_types: list[TaskType],
        zone: str | None = None,
        tenant_id: uuid.UUID = ...,  # required
    ) -> Task | None:
        """Atomically claim the next available task — SKIP LOCKED prevents duplicates."""
        q = (
            select(Task)
            .where(
                Task.status == TaskStatus.created,
                Task.task_type.in_(task_types),
                Task.tenant_id == tenant_id,
            )
            .order_by(Task.priority.desc(), Task.created_at.asc())
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if zone is not None:
            q = q.where(Task.zone == zone)

        result = await self.db.execute(q)
        task = result.scalar_one_or_none()
        if task is not None:
            task.status = TaskStatus.assigned
            task.assigned_to = user_id
            task.assigned_at = datetime.now(timezone.utc)
            await self.db.flush()
        return task

    # ── Completion ────────────────────────────────────────────────────────────

    async def complete_task(
        self,
        task_id: uuid.UUID,
        client_uuid: uuid.UUID,
        scan_payload: dict,
    ) -> dict:
        """Idempotent task completion.

        If client_uuid already seen → return original response (no-op).
        Otherwise → apply inventory transition, mark completed.
        """
        # Idempotency check
        existing = await self.db.execute(
            select(Task).where(Task.client_uuid == client_uuid)
        )
        if existing_task := existing.scalar_one_or_none():
            return {
                "id": str(existing_task.id),
                "status": existing_task.status.value,
                "idempotent": True,
            }

        task = await self.db.get(Task, task_id)
        if task is None:
            raise ValueError("task_not_found")
        if task.status in (TaskStatus.completed, TaskStatus.closed, TaskStatus.cancelled):
            raise ValueError("task_already_completed")

        await self._apply_task_inventory_transition(task, scan_payload)

        task.status = TaskStatus.completed
        task.client_uuid = client_uuid
        task.completed_at = datetime.now(timezone.utc)
        await self.db.flush()

        return {"id": str(task.id), "status": task.status.value, "idempotent": False}

    # ── State mutations ───────────────────────────────────────────────────────

    async def cancel_task(self, task_id: uuid.UUID, reason: str) -> None:
        task = await self.db.get(Task, task_id)
        if task is None:
            raise ValueError("task_not_found")
        if task.status in (TaskStatus.completed, TaskStatus.closed):
            raise ValueError("cannot_cancel_terminal_task")

        # Release reserved inventory back to available for pick tasks
        if (
            task.task_type == TaskType.pick
            and task.sku_id is not None
            and task.from_location_id is not None
            and (task.quantity or 0) > 0
        ):
            performed_by = task.assigned_to or uuid.UUID("00000000-0000-0000-0000-000000000000")
            await self.inv.apply_transaction(
                tenant_id=task.tenant_id,
                sku_id=task.sku_id,
                from_location_id=task.from_location_id,
                from_status=InventoryStatus.reserved,
                to_location_id=task.from_location_id,
                to_status=InventoryStatus.available,
                quantity=task.quantity,
                txn_type=TxnType.adjustment,
                performed_by=performed_by,
                task_id=task.id,
            )

        task.status = TaskStatus.cancelled
        task.payload = {**(task.payload or {}), "cancel_reason": reason}
        await self.db.flush()

    async def reassign_task(self, task_id: uuid.UUID, user_id: uuid.UUID) -> None:
        task = await self.db.get(Task, task_id)
        if task is None:
            raise ValueError("task_not_found")
        if task.status in (TaskStatus.completed, TaskStatus.closed, TaskStatus.cancelled):
            raise ValueError("cannot_reassign_terminal_task")
        task.assigned_to = user_id
        await self.db.flush()

    async def raise_exception(
        self, task_id: uuid.UUID, exc_type: str, note: str
    ) -> None:
        task = await self.db.get(Task, task_id)
        if task is None:
            raise ValueError("task_not_found")
        task.status = TaskStatus.exception
        task.payload = {
            **(task.payload or {}),
            "exception": {"type": exc_type, "note": note},
        }
        await self.db.flush()

    # ── Private ───────────────────────────────────────────────────────────────

    async def _apply_task_inventory_transition(
        self, task: Task, payload: dict
    ) -> None:
        """Delegate inventory state transition to InventoryService based on task type."""
        transition = _TASK_INVENTORY_MAP.get(task.task_type)
        if transition is None:
            return  # task types like cycle_count, adjust handled separately

        from_status, to_status, txn_type = transition
        quantity = payload.get("quantity") or task.quantity or 0

        await self.inv.apply_transaction(
            tenant_id=task.tenant_id,
            sku_id=task.sku_id,
            quantity=quantity,
            txn_type=txn_type,
            performed_by=task.assigned_to,
            task_id=task.id,
            from_location_id=task.from_location_id,
            from_status=from_status,
            to_location_id=task.to_location_id,
            to_status=to_status,
        )
