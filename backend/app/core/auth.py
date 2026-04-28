import uuid
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decode_token
from app.core.tenant import get_tenant_id_from_token, set_tenant_context

bearer = HTTPBearer()


class CurrentUser:
    def __init__(self, user_id: uuid.UUID, tenant_id: uuid.UUID, role: str, warehouse_id: uuid.UUID | None = None) -> None:
        self.user_id = user_id
        self.tenant_id = tenant_id
        self.role = role
        self.warehouse_id = warehouse_id


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)],
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    try:
        payload = decode_token(credentials.credentials)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_credentials"
        )

    try:
        tenant_id = get_tenant_id_from_token(payload.get("tenant_id"))
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_credentials"
        )

    await set_tenant_context(db, tenant_id)

    sub = payload.get("sub")
    role = payload.get("role")
    if sub is None or role is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_token")

    warehouse_id_str = payload.get("warehouse_id")
    warehouse_id = uuid.UUID(warehouse_id_str) if warehouse_id_str else None

    return CurrentUser(
        user_id=uuid.UUID(sub),
        tenant_id=tenant_id,
        role=role,
        warehouse_id=warehouse_id,
    )


def require_role(*roles: str):
    async def check(
        user: CurrentUser = Depends(get_current_user),
    ) -> CurrentUser:
        if user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN, detail="forbidden"
            )
        return user

    return check


# Convenience aliases
RequireSupervisor = Depends(require_role("admin", "supervisor"))
RequireAdmin = Depends(require_role("admin"))
