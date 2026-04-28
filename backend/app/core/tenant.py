import uuid

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


class TenantMiddlewareError(Exception):
    pass


def get_tenant_id_from_token(tenant_id: str | None) -> uuid.UUID:
    if not tenant_id:
        raise TenantMiddlewareError("tenant_id missing from token")
    try:
        return uuid.UUID(tenant_id)
    except ValueError as e:
        raise TenantMiddlewareError(f"invalid tenant_id format: {e}") from e


async def set_tenant_context(db: AsyncSession, tenant_id: uuid.UUID) -> None:
    await db.execute(text("SELECT set_config('app.tenant_id', :tid, true)"), {"tid": str(tenant_id)})
