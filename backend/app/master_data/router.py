import uuid

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import CurrentUser, get_current_user
from app.core.database import get_db
from app.master_data.schemas import (
    LocationCreate,
    LocationOut,
    SkuCreate,
    SkuOut,
    UserCreate,
    UserOut,
    WarehouseCreate,
    WarehouseOut,
    WarehouseUpdate,
)
from app.master_data.service import MasterDataService
from app.models.master import LocationType, UserRole

router = APIRouter(tags=["master-data"])


def _svc(db: AsyncSession = Depends(get_db)) -> MasterDataService:
    return MasterDataService(db)


# ── Warehouses ────────────────────────────────────────────
@router.get("/warehouses", response_model=dict)
async def list_warehouses(
    current_user: CurrentUser = Depends(get_current_user),
    svc: MasterDataService = Depends(_svc),
) -> dict:
    items = await svc.list_warehouses(current_user.tenant_id)
    return {"data": [WarehouseOut.model_validate(i).model_dump() for i in items]}


@router.post("/warehouses", response_model=WarehouseOut, status_code=201)
async def create_warehouse(
    body: WarehouseCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: MasterDataService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> WarehouseOut:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    wh = await svc.create_warehouse(
        current_user.tenant_id, body.code, body.name, body.address
    )
    await db.commit()
    return WarehouseOut.model_validate(wh)


@router.patch("/warehouses/{wh_id}", response_model=WarehouseOut)
async def update_warehouse(
    wh_id: uuid.UUID,
    body: WarehouseUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: MasterDataService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> WarehouseOut:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    wh = await svc.update_warehouse(wh_id, tenant_id=current_user.tenant_id, **body.model_dump(exclude_none=True))
    if wh is None:
        raise HTTPException(status_code=404, detail="not_found")
    await db.commit()
    return WarehouseOut.model_validate(wh)


# ── Locations ─────────────────────────────────────────────
@router.get("/locations", response_model=dict)
async def list_locations(
    warehouse_id: uuid.UUID | None = None,
    zone: str | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    svc: MasterDataService = Depends(_svc),
) -> dict:
    items = await svc.list_locations(current_user.tenant_id, warehouse_id, zone)
    return {"data": [LocationOut.model_validate(i).model_dump() for i in items]}


@router.post("/locations", response_model=LocationOut, status_code=201)
async def create_location(
    body: LocationCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: MasterDataService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> LocationOut:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    try:
        loc = await svc.create_location(
            tenant_id=current_user.tenant_id,
            warehouse_id=body.warehouse_id,
            zone=body.zone,
            bin_code=body.bin_code,
            loc_type=LocationType[body.type],
            aisle=body.aisle,
            rack=body.rack,
            capacity_units=body.capacity_units,
        )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="location_already_exists")
    return LocationOut.model_validate(loc)


# ── SKUs ──────────────────────────────────────────────────
@router.get("/skus", response_model=dict)
async def list_skus(
    q: str | None = None,
    active: bool | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    svc: MasterDataService = Depends(_svc),
) -> dict:
    items = await svc.list_skus(current_user.tenant_id, q, active)
    return {"data": [SkuOut.model_validate(i).model_dump() for i in items]}


@router.post("/skus", response_model=SkuOut, status_code=201)
async def create_sku(
    body: SkuCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: MasterDataService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> SkuOut:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    try:
        sku = await svc.create_sku(
            current_user.tenant_id,
            sku_code=body.sku_code,
            barcode=body.barcode,
            description=body.description,
            unit_type=body.unit_type,
        )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="sku_already_exists")
    return SkuOut.model_validate(sku)


# ── Users ─────────────────────────────────────────────────
@router.get("/users", response_model=dict)
async def list_users(
    current_user: CurrentUser = Depends(get_current_user),
    svc: MasterDataService = Depends(_svc),
) -> dict:
    items = await svc.list_users(current_user.tenant_id)
    return {"data": [UserOut.model_validate(i).model_dump() for i in items]}


@router.post("/users", response_model=UserOut, status_code=201)
async def create_user(
    body: UserCreate,
    current_user: CurrentUser = Depends(get_current_user),
    svc: MasterDataService = Depends(_svc),
    db: AsyncSession = Depends(get_db),
) -> UserOut:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    try:
        user = await svc.create_user(
            tenant_id=current_user.tenant_id,
            email=body.email,
            name=body.name,
            role=UserRole[body.role],
            password=body.password,
            primary_warehouse_id=body.primary_warehouse_id,
            zone=body.zone,
        )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="user_already_exists")
    return UserOut.model_validate(user)


class UserUpdate(BaseModel):
    name: str | None = None
    role: str | None = None
    zone: str | None = None
    active: bool | None = None


@router.patch("/users/{user_id}", response_model=dict)
async def update_user(
    user_id: uuid.UUID,
    body: UserUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    if current_user.role not in ("admin", "supervisor"):
        raise HTTPException(status_code=403, detail="forbidden")
    from app.models.master import User as UserModel
    user = await db.get(UserModel, user_id)
    if user is None or user.tenant_id != current_user.tenant_id:
        raise HTTPException(status_code=404, detail="not_found")
    if body.name is not None:
        user.name = body.name
    if body.role is not None:
        if body.role not in ("admin", "supervisor", "user"):
            raise HTTPException(status_code=422, detail="invalid_role")
        user.role = body.role
    if body.zone is not None:
        user.zone = body.zone
    if body.active is not None:
        user.active = body.active
    await db.commit()
    await db.refresh(user)
    return {"id": str(user.id), "name": user.name, "role": user.role.value if hasattr(user.role, 'value') else user.role, "active": user.active}
