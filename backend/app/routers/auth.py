import uuid
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
import bcrypt
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import get_current_user
from app.core.database import get_db
from app.core.security import create_access_token

router = APIRouter(prefix="/auth", tags=["auth"])

LOCKOUT_THRESHOLD = 5
LOCKOUT_MINUTES = 30


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)
    warehouse_id: uuid.UUID | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user_id: str
    tenant_id: str
    role: str
    warehouse_id: str | None = None


class RefreshRequest(BaseModel):
    refresh_token: str


@router.post("/login", response_model=TokenResponse)
async def login(
    body: LoginRequest,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    # Import here to avoid circular import — models loaded after DB setup
    from app.models.master import User, Warehouse  # noqa: PLC0415
    from sqlalchemy import text
    from datetime import timedelta

    # Disable RLS for login — tenant not known yet, warden role has BYPASSRLS
    await db.execute(text("SET LOCAL row_security = off"))
    stmt = select(User).where(User.email == body.email, User.active == True)  # noqa: E712
    result = await db.execute(stmt)
    user = result.scalar_one_or_none()

    if user is None:
        raise HTTPException(status_code=401, detail="invalid_credentials")

    # --- Account lockout check ---
    now = datetime.now(timezone.utc)
    if user.locked_until and user.locked_until > now:
        raise HTTPException(status_code=423, detail="account_locked")

    # --- Password verification ---
    if not bcrypt.checkpw(body.password.encode(), user.password_hash.encode()):
        user.failed_login_count = (user.failed_login_count or 0) + 1
        if user.failed_login_count >= LOCKOUT_THRESHOLD:
            user.locked_until = now + timedelta(minutes=LOCKOUT_MINUTES)
        await db.commit()
        raise HTTPException(status_code=401, detail="invalid_credentials")

    # --- Success: reset lockout counters ---
    user.failed_login_count = 0
    user.locked_until = None

    # --- Validate warehouse_id belongs to user's tenant ---
    warehouse_id_str: str | None = None
    if body.warehouse_id:
        wh_stmt = select(Warehouse).where(
            Warehouse.id == body.warehouse_id,
            Warehouse.tenant_id == user.tenant_id,
            Warehouse.active == True,  # noqa: E712
        )
        wh_result = await db.execute(wh_stmt)
        warehouse = wh_result.scalar_one_or_none()
        if warehouse is None:
            raise HTTPException(status_code=400, detail="invalid_warehouse")
        warehouse_id_str = str(body.warehouse_id)

    await db.commit()

    jwt_payload: dict = {
        "sub": str(user.id),
        "tenant_id": str(user.tenant_id),
        "role": user.role.value,
    }
    if warehouse_id_str:
        jwt_payload["warehouse_id"] = warehouse_id_str

    token = create_access_token(jwt_payload)
    return TokenResponse(
        access_token=token,
        user_id=str(user.id),
        tenant_id=str(user.tenant_id),
        role=user.role.value,
        warehouse_id=warehouse_id_str,
    )


@router.get("/me")
async def me(
    current_user=Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    from app.models.master import User
    user = await db.get(User, current_user.user_id)
    if user is None:
        raise HTTPException(status_code=404, detail="user_not_found")
    return {
        "user_id": str(current_user.user_id),
        "tenant_id": str(current_user.tenant_id),
        "role": current_user.role,
        "name": user.name,
        "email": user.email,
    }


@router.post("/logout")
async def logout() -> None:
    return None
