"""CycleCountService — ad-hoc count jobs, task generation, variance adjustment."""
import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.inventory.service import InventoryService
from app.models.inventory import Inventory, InventoryStatus, TxnType
from app.models.tasks import TaskType
from app.tasks.engine import TaskEngine


class CycleCountLine:
    """One SKU result within a cycle count job."""
    def __init__(
        self,
        location_id: uuid.UUID,
        sku_id: uuid.UUID,
        system_qty: int,
        counted_qty: int | None = None,
    ):
        self.location_id = location_id
        self.sku_id = sku_id
        self.system_qty = system_qty
        self.counted_qty = counted_qty
        self.variance: int | None = None if counted_qty is None else counted_qty - system_qty


class CycleCountJob:
    """In-memory DTO representing a count job (persisted in _JOBS store)."""
    def __init__(
        self,
        job_id: uuid.UUID,
        tenant_id: uuid.UUID,
        warehouse_id: uuid.UUID,
        location_ids: list[uuid.UUID],
        task_ids: list[uuid.UUID],
        zone: str | None = None,
    ):
        self.id = job_id
        self.tenant_id = tenant_id
        self.warehouse_id = warehouse_id
        self.status = "pending"         # pending -> counting -> submitted -> approved
        self.location_ids = location_ids
        self.task_ids = task_ids
        self.zone = zone
        self.created_at = datetime.now(timezone.utc).isoformat()
        self.lines: list[CycleCountLine] = []
        self.adjustment_task_ids: list[uuid.UUID] = []


# ── In-memory job store (production would use a DB table) ─────────────────
_JOBS: dict[uuid.UUID, CycleCountJob] = {}


def get_all_jobs(tenant_id: uuid.UUID) -> list[CycleCountJob]:
    return [j for j in _JOBS.values() if j.tenant_id == tenant_id]


def get_job(job_id: uuid.UUID) -> CycleCountJob | None:
    return _JOBS.get(job_id)


class CycleCountService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_count_job(
        self,
        *,
        tenant_id: uuid.UUID,
        warehouse_id: uuid.UUID,
        location_ids: list[uuid.UUID],
        zone: str | None = None,
    ) -> CycleCountJob:
        """Create one cycle_count task per location. Returns job DTO."""
        engine = TaskEngine(self.db)
        task_ids: list[uuid.UUID] = []

        for loc_id in location_ids:
            task = await engine.create_task(
                tenant_id=tenant_id,
                warehouse_id=warehouse_id,
                task_type=TaskType.cycle_count,
                from_location_id=loc_id,
                reference_type="cycle_count",
            )
            task_ids.append(task.id)

        job_id = uuid.uuid4()
        job = CycleCountJob(
            job_id=job_id,
            tenant_id=tenant_id,
            warehouse_id=warehouse_id,
            location_ids=location_ids,
            task_ids=task_ids,
            zone=zone,
        )
        _JOBS[job_id] = job
        return job

    async def submit_count(
        self,
        *,
        tenant_id: uuid.UUID,
        job_id: uuid.UUID,
        location_id: uuid.UUID,
        sku_id: uuid.UUID,
        counted_qty: int,
        performed_by: uuid.UUID,
    ) -> dict:
        """Record a count line for a job. Does NOT adjust inventory yet (waits for approve).

        Returns: {system_qty, counted_qty, variance, adjusted}
        """
        result_row = await self.db.execute(
            select(Inventory).where(
                Inventory.tenant_id == tenant_id,
                Inventory.location_id == location_id,
                Inventory.sku_id == sku_id,
                Inventory.status == InventoryStatus.available,
            )
        )
        inv_row = result_row.scalar_one_or_none()
        system_qty = inv_row.quantity if inv_row is not None else 0
        variance = counted_qty - system_qty

        # Record line in the job
        job = _JOBS.get(job_id)
        if job:
            # Remove any existing line for same location+sku (re-count)
            job.lines = [
                ln for ln in job.lines
                if not (ln.location_id == location_id and ln.sku_id == sku_id)
            ]
            line = CycleCountLine(
                location_id=location_id,
                sku_id=sku_id,
                system_qty=system_qty,
                counted_qty=counted_qty,
            )
            job.lines.append(line)
            job.status = "submitted"

        return {
            "system_qty": system_qty,
            "counted_qty": counted_qty,
            "variance": variance,
            "adjusted": False,  # not adjusted until approved
        }

    async def approve_count(
        self,
        *,
        tenant_id: uuid.UUID,
        job_id: uuid.UUID,
        approved_by: uuid.UUID,
    ) -> dict:
        """Approve a submitted count. For each variance != 0, apply inventory adjustment
        and create an adjustment task.

        Returns: {adjustment_count, adjustment_task_ids}
        """
        job = _JOBS.get(job_id)
        if not job or job.tenant_id != tenant_id:
            raise ValueError("Job not found")
        if job.status not in ("submitted", "counting"):
            raise ValueError(f"Cannot approve job in status '{job.status}'")

        inv = InventoryService(self.db)
        engine = TaskEngine(self.db)
        adjustment_task_ids: list[uuid.UUID] = []

        for line in job.lines:
            if line.variance is None or line.variance == 0:
                continue

            # Apply inventory transaction
            if line.variance > 0:
                await inv.apply_transaction(
                    tenant_id=tenant_id,
                    sku_id=line.sku_id,
                    from_location_id=None,
                    from_status=None,
                    to_location_id=line.location_id,
                    to_status=InventoryStatus.available,
                    quantity=line.variance,
                    txn_type=TxnType.cycle_count,
                    performed_by=approved_by,
                    reference_type="cycle_count_approve",
                )
            else:
                await inv.apply_transaction(
                    tenant_id=tenant_id,
                    sku_id=line.sku_id,
                    from_location_id=line.location_id,
                    from_status=InventoryStatus.available,
                    to_location_id=line.location_id,
                    to_status=InventoryStatus.damaged,
                    quantity=abs(line.variance),
                    txn_type=TxnType.cycle_count,
                    performed_by=approved_by,
                    reference_type="cycle_count_approve",
                )

            # Create adjustment task
            task = await engine.create_task(
                tenant_id=tenant_id,
                warehouse_id=job.warehouse_id,
                task_type=TaskType.adjust,
                from_location_id=line.location_id,
                sku_id=line.sku_id,
                quantity=abs(line.variance),
                reference_type="cycle_count_adjustment",
                reference_id=job.id,
            )
            adjustment_task_ids.append(task.id)

        job.status = "approved"
        job.adjustment_task_ids = adjustment_task_ids

        return {
            "adjustment_count": len(adjustment_task_ids),
            "adjustment_task_ids": [str(tid) for tid in adjustment_task_ids],
        }
