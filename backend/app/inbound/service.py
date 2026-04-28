"""InboundService — PO, ASN, receiving, putaway task generation."""
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.inventory.service import InventoryService
from app.models.inbound import Asn, PoLine, PurchaseOrder, Receiving
from app.models.inventory import InventoryStatus, TxnType
from app.models.master import Location
from app.models.tasks import Task, TaskType
from app.tasks.engine import TaskEngine


async def suggest_putaway_bin(
    *,
    tenant_id: uuid.UUID,
    warehouse_id: uuid.UUID,
    sku_id: uuid.UUID,
    quantity: int,
    db: AsyncSession,
) -> uuid.UUID:
    """Return best putaway bin ID.

    Strategy:
    1. Storage location with capacity_units > current stock in that bin.
    2. Falls back to first staging location in warehouse.
    """
    from app.models.master import LocationType

    # Try storage locations with capacity
    result = await db.execute(
        select(Location)
        .where(
            Location.tenant_id == tenant_id,
            Location.warehouse_id == warehouse_id,
            Location.type == LocationType.storage,
            Location.active == True,  # noqa: E712
            Location.capacity_units >= quantity,
        )
        .order_by(Location.capacity_units.asc())
        .limit(1)
    )
    loc = result.scalar_one_or_none()
    if loc:
        return loc.id

    # Fallback: staging location
    result = await db.execute(
        select(Location)
        .where(
            Location.tenant_id == tenant_id,
            Location.warehouse_id == warehouse_id,
            Location.type == LocationType.staging,
            Location.active == True,  # noqa: E712
        )
        .limit(1)
    )
    loc = result.scalar_one_or_none()
    if loc:
        return loc.id

    raise ValueError("no_putaway_bin_available")


class InboundService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.inv = InventoryService(db)
        self.engine = TaskEngine(db)

    # ── PO ────────────────────────────────────────────────────────────────────

    async def create_po(
        self,
        *,
        tenant_id: uuid.UUID,
        po_number: str,
        supplier_code: str,
        expected_date=None,
        lines: list[dict],
    ) -> PurchaseOrder:
        po = PurchaseOrder(
            tenant_id=tenant_id,
            po_number=po_number,
            supplier_code=supplier_code,
            expected_date=expected_date,
        )
        self.db.add(po)
        await self.db.flush()

        for line in lines:
            self.db.add(PoLine(
                tenant_id=tenant_id,
                po_id=po.id,
                sku_id=line["sku_id"],
                ordered_qty=line["ordered_qty"],
            ))
        await self.db.flush()
        return po

    async def get_po(self, po_id: uuid.UUID) -> PurchaseOrder | None:
        return await self.db.get(PurchaseOrder, po_id)

    async def list_pos(
        self, tenant_id: uuid.UUID, status: str | None = None, supplier: str | None = None
    ) -> list[PurchaseOrder]:
        q = select(PurchaseOrder).where(PurchaseOrder.tenant_id == tenant_id)
        if status:
            q = q.where(PurchaseOrder.status == status)
        if supplier:
            q = q.where(PurchaseOrder.supplier_code == supplier)
        result = await self.db.execute(q.order_by(PurchaseOrder.created_at.desc()))
        return list(result.scalars().all())

    # ── ASN ───────────────────────────────────────────────────────────────────

    async def create_asn(
        self,
        *,
        tenant_id: uuid.UUID,
        asn_number: str,
        supplier_code: str,
        po_id: uuid.UUID | None = None,
        eta=None,
    ) -> Asn:
        asn = Asn(
            tenant_id=tenant_id,
            asn_number=asn_number,
            supplier_code=supplier_code,
            po_id=po_id,
            eta=eta,
        )
        self.db.add(asn)
        await self.db.flush()
        return asn

    async def list_asns(
        self,
        tenant_id: uuid.UUID,
        status: str | None = None,
        supplier: str | None = None,
    ) -> list[Asn]:
        q = select(Asn).where(Asn.tenant_id == tenant_id)
        if status:
            q = q.where(Asn.status == status)
        if supplier:
            q = q.where(Asn.supplier_code == supplier)
        result = await self.db.execute(q.order_by(Asn.created_at.desc()))
        return list(result.scalars().all())

    # ── Receiving ─────────────────────────────────────────────────────────────

    async def receive(
        self,
        *,
        tenant_id: uuid.UUID,
        warehouse_id: uuid.UUID,
        asn_id: uuid.UUID | None,
        po_id: uuid.UUID | None = None,
        dock_id: str | None,
        lines: list[dict],
        performed_by: uuid.UUID,
    ) -> dict:
        """Process goods receipt.

        For each line:
        1. Write receiving row.
        2. Find staging location (first staging in warehouse).
        3. InventoryService → available at staging.
        4. TaskEngine → putaway task (staging → best bin).
        Returns task_ids and receiving_ids.
        """
        # Get ASN to find po_id if not provided
        if asn_id and not po_id:
            asn = await self.db.get(Asn, asn_id)
            if asn:
                po_id = asn.po_id

        # Find staging location for this warehouse
        staging_loc = await self._get_staging_location(tenant_id, warehouse_id)

        task_ids: list[uuid.UUID] = []
        receiving_ids: list[uuid.UUID] = []

        for line in lines:
            sku_id = line["sku_id"] if isinstance(line["sku_id"], uuid.UUID) else uuid.UUID(str(line["sku_id"]))
            received_qty = line["received_qty"]
            discrepancy_qty = line.get("discrepancy_qty", 0)
            discrepancy_reason = line.get("discrepancy_reason")

            # 1. Write receiving row
            recv = Receiving(
                tenant_id=tenant_id,
                asn_id=asn_id,
                po_id=po_id,
                sku_id=sku_id,
                received_qty=received_qty,
                discrepancy_qty=discrepancy_qty,
                discrepancy_reason=discrepancy_reason,
                dock_id=dock_id,
                received_by=performed_by,
            )
            self.db.add(recv)
            await self.db.flush()
            receiving_ids.append(recv.id)

            if received_qty <= 0:
                continue

            # 2. Create available inventory at staging
            await self.inv.apply_transaction(
                tenant_id=tenant_id,
                sku_id=sku_id,
                to_location_id=staging_loc.id,
                to_status=InventoryStatus.available,
                quantity=received_qty,
                txn_type=TxnType.receipt,
                performed_by=performed_by,
                reference_type="receiving",
                reference_id=recv.id,
            )

            # 3. Suggest best putaway bin
            try:
                dest_bin_id = await suggest_putaway_bin(
                    tenant_id=tenant_id,
                    warehouse_id=warehouse_id,
                    sku_id=sku_id,
                    quantity=received_qty,
                    db=self.db,
                )
            except ValueError:
                dest_bin_id = staging_loc.id  # stay at staging if no bin found

            # 4. Create putaway task
            task = await self.engine.create_task(
                tenant_id=tenant_id,
                warehouse_id=warehouse_id,
                task_type=TaskType.putaway,
                sku_id=sku_id,
                from_location_id=staging_loc.id,
                to_location_id=dest_bin_id,
                quantity=received_qty,
                reference_type="receiving",
                reference_id=recv.id,
            )
            task_ids.append(task.id)

        return {"task_ids": task_ids, "receiving_ids": receiving_ids}

    async def _get_staging_location(self, tenant_id: uuid.UUID, warehouse_id: uuid.UUID):
        from app.models.master import LocationType

        result = await self.db.execute(
            select(Location).where(
                Location.tenant_id == tenant_id,
                Location.warehouse_id == warehouse_id,
                Location.type == LocationType.staging,
                Location.active == True,  # noqa: E712
            ).limit(1)
        )
        loc = result.scalar_one_or_none()
        if loc is None:
            # Fall back to any location in warehouse
            result = await self.db.execute(
                select(Location).where(
                    Location.tenant_id == tenant_id,
                    Location.warehouse_id == warehouse_id,
                    Location.active == True,  # noqa: E712
                ).limit(1)
            )
            loc = result.scalar_one_or_none()
        if loc is None:
            raise ValueError("no_staging_location")
        return loc
