"""OutboundService — sales orders, FIFO allocation, exception flows, shipment."""
import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.inventory.service import InventoryService
from app.models.inventory import Inventory, InventoryStatus, TxnType
from app.models.outbound import Allocation, OrderLine, OrderStatus, SalesOrder, Shipment
from app.models.master import Location
from app.models.tasks import Task, TaskStatus, TaskType
from app.tasks.engine import TaskEngine


class OutboundService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db
        self.inv = InventoryService(db)
        self.engine = TaskEngine(db)

    # ── Orders ────────────────────────────────────────────────────────────────

    async def create_order(
        self,
        *,
        tenant_id: uuid.UUID,
        order_number: str,
        customer_code: str,
        warehouse_id: uuid.UUID,
        lines: list[dict],
        customer_name: str | None = None,
        required_date=None,
        priority: int = 5,
    ) -> SalesOrder:
        order = SalesOrder(
            tenant_id=tenant_id,
            order_number=order_number,
            customer_code=customer_code,
            customer_name=customer_name,
            warehouse_id=warehouse_id,
            required_date=required_date,
            priority=priority,
        )
        self.db.add(order)
        await self.db.flush()

        for line in lines:
            self.db.add(OrderLine(
                tenant_id=tenant_id,
                order_id=order.id,
                sku_id=line["sku_id"],
                ordered_qty=line["ordered_qty"],
            ))
        await self.db.flush()
        return order

    async def get_order(self, order_id: uuid.UUID) -> SalesOrder | None:
        return await self.db.get(SalesOrder, order_id)

    async def list_orders(
        self,
        tenant_id: uuid.UUID,
        status: str | None = None,
        customer: str | None = None,
    ) -> list[SalesOrder]:
        q = select(SalesOrder).where(SalesOrder.tenant_id == tenant_id)
        if status:
            q = q.where(SalesOrder.status == status)
        if customer:
            q = q.where(SalesOrder.customer_code == customer)
        result = await self.db.execute(q.order_by(SalesOrder.priority.desc(), SalesOrder.created_at.asc()))
        return list(result.scalars().all())

    # ── Allocation (FIFO) ─────────────────────────────────────────────────────

    async def allocate_order(self, order_id: uuid.UUID, tenant_id: uuid.UUID, performed_by: uuid.UUID) -> dict:
        """FIFO allocation: reserve stock line-by-line, create pick tasks per zone.

        1. Get order lines.
        2. For each line: query available inventory FIFO (received_at ASC).
        3. Reserve stock: InventoryService available→reserved.
        4. Write Allocation row.
        5. Create pick task (TaskEngine).
        6. Update order status → allocated.
        """
        order = await self.db.get(SalesOrder, order_id)
        if order is None:
            raise ValueError("order_not_found")

        lines_result = await self.db.execute(
            select(OrderLine).where(OrderLine.order_id == order_id)
        )
        lines = list(lines_result.scalars().all())

        task_ids: list[uuid.UUID] = []
        created_tasks: list[Task] = []
        backordered: list[uuid.UUID] = []

        for line in lines:
            remaining = line.ordered_qty - line.allocated_qty
            if remaining <= 0:
                continue

            # FIFO: oldest received_at first
            inv_result = await self.db.execute(
                select(Inventory)
                .where(
                    Inventory.tenant_id == tenant_id,
                    Inventory.sku_id == line.sku_id,
                    Inventory.status == InventoryStatus.available,
                    Inventory.quantity > 0,
                )
                .order_by(Inventory.received_at.asc())
            )
            inv_rows = list(inv_result.scalars().all())

            allocated = 0
            for inv_row in inv_rows:
                if allocated >= remaining:
                    break
                qty = min(inv_row.quantity, remaining - allocated)

                txn = await self.inv.apply_transaction(
                    tenant_id=tenant_id,
                    sku_id=line.sku_id,
                    from_location_id=inv_row.location_id,
                    from_status=InventoryStatus.available,
                    to_location_id=inv_row.location_id,
                    to_status=InventoryStatus.reserved,
                    quantity=qty,
                    txn_type=TxnType.allocation,
                    performed_by=performed_by,
                    reference_type="order_line",
                    reference_id=line.id,
                )
                await self.db.flush()

                # Find the new reserved inventory row created by the transaction
                from sqlalchemy import select as _sel
                res_inv = await self.db.execute(
                    _sel(Inventory).where(
                        Inventory.sku_id == line.sku_id,
                        Inventory.location_id == inv_row.location_id,
                        Inventory.status == InventoryStatus.reserved,
                        Inventory.tenant_id == tenant_id,
                    ).limit(1)
                )
                reserved_row = res_inv.scalars().first()
                inv_id = reserved_row.id if reserved_row else inv_row.id

                self.db.add(Allocation(
                    tenant_id=tenant_id,
                    order_line_id=line.id,
                    inventory_id=inv_id,
                    quantity=qty,
                ))
                await self.db.flush()

                line.allocated_qty += qty
                allocated += qty

            if allocated < remaining:
                backordered.append(line.id)
            else:
                # Create pick task for this line
                task = await self.engine.create_task(
                    tenant_id=tenant_id,
                    warehouse_id=order.warehouse_id,
                    task_type=TaskType.pick,
                    sku_id=line.sku_id,
                    quantity=line.allocated_qty,
                    from_location_id=inv_row.location_id,
                    reference_type="order_line",
                    reference_id=line.id,
                )
                task_ids.append(task.id)
                created_tasks.append(task)

        # Optimize pick path: sort tasks by location (zone → aisle → rack → bin)
        await self._optimize_pick_path(created_tasks)

        # Only mark allocated if at least one line was fully allocated
        if len(task_ids) > 0:
            order.status = OrderStatus.allocated
        await self.db.flush()

        return {"task_ids": task_ids, "backordered_line_ids": backordered}

    # ── Pick path optimization ─────────────────────────────────────────────────

    async def _optimize_pick_path(self, tasks: list[Task]) -> None:
        """Sort pick tasks by location for shortest travel path (zone → aisle → rack → bin).

        Assigns path_sequence to task payload and adjusts priority so the
        worker queue naturally returns tasks in walk-optimized order.
        """
        loc_ids = [t.from_location_id for t in tasks if t.from_location_id]
        if not loc_ids:
            return
        result = await self.db.execute(
            select(Location).where(Location.id.in_(loc_ids))
        )
        loc_map = {loc.id: loc for loc in result.scalars().all()}

        def sort_key(task: Task):
            loc = loc_map.get(task.from_location_id)
            if not loc:
                return ('', '', '', '')
            return (loc.zone or '', loc.aisle or '', loc.rack or '', loc.bin_code or '')

        tasks.sort(key=sort_key)
        for i, task in enumerate(tasks):
            task.priority = max(1, 5 - i)  # First task gets highest priority
            task.payload = {**(task.payload or {}), "path_sequence": i + 1}

    # ── Short pick ────────────────────────────────────────────────────────────

    async def handle_short_pick(
        self,
        task_id: uuid.UUID,
        client_uuid: uuid.UUID,
        actual_quantity: int,
    ) -> dict:
        """Short pick: complete with actual qty, generate re-pick for remainder."""
        task = await self.db.get(Task, task_id)
        if task is None:
            raise ValueError("task_not_found")

        expected = task.quantity or 0
        short = expected - actual_quantity

        # Complete task with actual quantity
        result = await self.engine.complete_task(
            task_id,
            client_uuid,
            {"quantity": actual_quantity},
        )

        if short > 0:
            # Generate re-pick task for remainder
            repick = await self.engine.create_task(
                tenant_id=task.tenant_id,
                warehouse_id=task.warehouse_id,
                task_type=TaskType.pick,
                sku_id=task.sku_id,
                from_location_id=task.from_location_id,
                to_location_id=task.to_location_id,
                quantity=short,
                reference_type=task.reference_type,
                reference_id=task.reference_id,
                priority=task.priority + 1,
            )
            result["short"] = True
            result["short_qty"] = short
            result["repick_task_id"] = str(repick.id)
        else:
            result["short"] = False

        return result

    # ── Shipment ──────────────────────────────────────────────────────────────

    async def ship_order(
        self,
        *,
        order_id: uuid.UUID,
        tenant_id: uuid.UUID,
        carrier: str | None,
        tracking_number: str | None,
        performed_by: uuid.UUID,
    ) -> Shipment:
        """Mark order shipped: packed→shipped for all allocations."""
        order = await self.db.get(SalesOrder, order_id)
        if order is None or order.tenant_id != tenant_id:
            raise ValueError("order_not_found")

        allocs_result = await self.db.execute(
            select(Allocation).where(
                Allocation.tenant_id == tenant_id,
                Allocation.order_line_id.in_(
                    select(OrderLine.id).where(OrderLine.order_id == order_id)
                ),
            )
        )
        allocs = list(allocs_result.scalars().all())

        for alloc in allocs:
            # alloc.inventory_id points to the original *available* row, which may have
            # been deleted after allocation. Look up sku_id via the order line, then find
            # the current packed inventory row.
            order_line = await self.db.get(OrderLine, alloc.order_line_id)
            if order_line is None:
                continue
            packed_result = await self.db.execute(
                select(Inventory).where(
                    Inventory.tenant_id == tenant_id,
                    Inventory.sku_id == order_line.sku_id,
                    Inventory.status == InventoryStatus.packed,
                    Inventory.quantity >= alloc.quantity,
                ).limit(1)
            )
            packed_inv = packed_result.scalar_one_or_none()
            if packed_inv is None:
                continue
            await self.inv.apply_transaction(
                tenant_id=tenant_id,
                sku_id=order_line.sku_id,
                from_location_id=packed_inv.location_id,
                from_status=InventoryStatus.packed,
                to_location_id=packed_inv.location_id,
                to_status=InventoryStatus.shipped,
                quantity=alloc.quantity,
                txn_type=TxnType.ship,
                performed_by=performed_by,
                reference_type="shipment",
            )
            alloc.status = "shipped"

        shipment = Shipment(
            tenant_id=tenant_id,
            order_id=order_id,
            carrier=carrier,
            tracking_number=tracking_number,
            status="shipped",
            shipped_at=datetime.now(timezone.utc),
            shipped_by=performed_by,
        )
        self.db.add(shipment)
        order.status = OrderStatus.shipped
        await self.db.flush()
        return shipment
