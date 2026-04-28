import uuid

import bcrypt
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.master import Location, LocationType, SkuMaster, User, UserRole, Warehouse


class MasterDataService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    # ── Warehouses ────────────────────────────────────────
    async def list_warehouses(self, tenant_id: uuid.UUID) -> list[Warehouse]:
        result = await self.db.execute(
            select(Warehouse).where(Warehouse.tenant_id == tenant_id)
        )
        return list(result.scalars().all())

    async def create_warehouse(
        self, tenant_id: uuid.UUID, code: str, name: str, address: str | None
    ) -> Warehouse:
        wh = Warehouse(tenant_id=tenant_id, code=code, name=name, address=address)
        self.db.add(wh)
        await self.db.flush()
        await self.db.refresh(wh)
        return wh

    async def update_warehouse(
        self, wh_id: uuid.UUID, tenant_id: uuid.UUID, **kwargs: object
    ) -> Warehouse | None:
        wh = await self.db.get(Warehouse, wh_id)
        if wh is None or wh.tenant_id != tenant_id:
            return None
        for k, v in kwargs.items():
            if v is not None:
                setattr(wh, k, v)
        await self.db.flush()
        return wh

    # ── Locations ─────────────────────────────────────────
    async def list_locations(
        self,
        tenant_id: uuid.UUID,
        warehouse_id: uuid.UUID | None = None,
        zone: str | None = None,
    ) -> list[Location]:
        q = select(Location).where(Location.tenant_id == tenant_id)
        if warehouse_id:
            q = q.where(Location.warehouse_id == warehouse_id)
        if zone:
            q = q.where(Location.zone == zone)
        result = await self.db.execute(q)
        return list(result.scalars().all())

    async def create_location(
        self,
        tenant_id: uuid.UUID,
        warehouse_id: uuid.UUID,
        zone: str,
        bin_code: str,
        loc_type: LocationType = LocationType.storage,
        aisle: str | None = None,
        rack: str | None = None,
        capacity_units: int | None = None,
    ) -> Location:
        loc = Location(
            tenant_id=tenant_id,
            warehouse_id=warehouse_id,
            zone=zone,
            bin_code=bin_code,
            type=loc_type,
            aisle=aisle,
            rack=rack,
            capacity_units=capacity_units,
        )
        self.db.add(loc)
        await self.db.flush()
        await self.db.refresh(loc)
        return loc

    # ── SKUs ──────────────────────────────────────────────
    async def list_skus(
        self, tenant_id: uuid.UUID, q: str | None = None, active: bool | None = None
    ) -> list[SkuMaster]:
        stmt = select(SkuMaster).where(SkuMaster.tenant_id == tenant_id)
        if q:
            stmt = stmt.where(SkuMaster.sku_code.ilike(f"%{q}%"))
        if active is not None:
            stmt = stmt.where(SkuMaster.active == active)
        result = await self.db.execute(stmt)
        return list(result.scalars().all())

    async def create_sku(self, tenant_id: uuid.UUID, **kwargs: object) -> SkuMaster:
        sku = SkuMaster(tenant_id=tenant_id, **kwargs)
        self.db.add(sku)
        await self.db.flush()
        await self.db.refresh(sku)
        return sku

    # ── Users ─────────────────────────────────────────────
    async def list_users(self, tenant_id: uuid.UUID) -> list[User]:
        result = await self.db.execute(
            select(User).where(User.tenant_id == tenant_id)
        )
        return list(result.scalars().all())

    async def create_user(
        self,
        tenant_id: uuid.UUID,
        email: str,
        name: str,
        role: UserRole,
        password: str,
        primary_warehouse_id: uuid.UUID | None = None,
        zone: str | None = None,
    ) -> User:
        user = User(
            tenant_id=tenant_id,
            email=email,
            name=name,
            role=role,
            password_hash=bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode(),
            primary_warehouse_id=primary_warehouse_id,
            zone=zone,
        )
        self.db.add(user)
        await self.db.flush()
        await self.db.refresh(user)
        return user
