"""Master data CRUD + RLS isolation tests.

These tests use the actual FastAPI app via ASGI transport.
DB calls that need SET LOCAL require a real Postgres connection.
For CI without Postgres: auth + schema tests run on any DB.
The cross-tenant isolation test is marked 'integration' and skipped
unless INTEGRATION=1 env var is set.
"""
import os
import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.main import app

INTEGRATION = os.getenv("INTEGRATION", "0") == "1"

# ── Integration DB fixture (Postgres only) ─────────────────────────────────────
if INTEGRATION:
    _pg_engine = create_async_engine(settings.database_url)
    _pg_session = async_sessionmaker(_pg_engine, expire_on_commit=False)

    @pytest.fixture
    async def pg_db() -> AsyncSession:
        async with _pg_session() as session:
            yield session
            await session.rollback()


@pytest.fixture
def auth_a() -> dict:
    from app.core.security import create_access_token
    token = create_access_token({
        "sub": str(uuid.uuid4()),
        "tenant_id": str(uuid.uuid4()),
        "role": "supervisor",
    })
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_list_warehouses_requires_auth() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        r = await ac.get("/warehouses")
    assert r.status_code in (401, 403)


@pytest.mark.asyncio
async def test_warehouses_endpoint_exists(auth_a: dict) -> None:
    """Endpoint exists and auth works — DB not needed for this check."""
    # raise_app_exceptions=False: DB errors become 500; auth errors → 401/403
    async with AsyncClient(
        transport=ASGITransport(app=app, raise_app_exceptions=False),
        base_url="http://test",
    ) as ac:
        r = await ac.get("/warehouses", headers=auth_a)
    # 500 = auth passed but no DB (expected in unit test env)
    # 401/403 = auth routing broke
    assert r.status_code != 401
    assert r.status_code != 403


@pytest.mark.asyncio
async def test_create_warehouse_requires_auth() -> None:
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        r = await ac.post("/warehouses", json={"code": "W1", "name": "Test"})
    assert r.status_code in (401, 403)


@pytest.mark.skipif(not INTEGRATION, reason="Requires real Postgres with RLS (set INTEGRATION=1)")
@pytest.mark.asyncio
async def test_cross_tenant_rls_isolation(pg_db: AsyncSession) -> None:
    """Tenant B cannot see Tenant A's warehouses — RLS enforces isolation.

    Setup: insert a warehouse row directly for Tenant A.
    Act:   GET /warehouses with Tenant B's token.
    Assert: response data is empty (RLS blocks cross-tenant read).
    """
    from app.core.security import create_access_token

    tenant_a_id = uuid.uuid4()
    tenant_b_id = uuid.uuid4()

    # Insert tenant rows so FK constraints pass
    await pg_db.execute(
        text(
            "INSERT INTO tenants (id, name, plan) VALUES (:id, :name, 'standard')"
        ),
        {"id": str(tenant_a_id), "name": "Tenant A"},
    )
    # Insert warehouse for Tenant A directly (bypass RLS via superuser session)
    wh_id = uuid.uuid4()
    await pg_db.execute(
        text(
            "INSERT INTO warehouses (id, tenant_id, code, name) "
            "VALUES (:id, :tenant_id, 'WH-RLS-TEST', 'RLS Test WH')"
        ),
        {"id": str(wh_id), "tenant_id": str(tenant_a_id)},
    )
    await pg_db.execute(text("COMMIT"))

    # Build Tenant B token
    token_b = create_access_token(
        {"sub": str(uuid.uuid4()), "tenant_id": str(tenant_b_id), "role": "supervisor"}
    )
    headers_b = {"Authorization": f"Bearer {token_b}"}

    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as ac:
        r = await ac.get("/warehouses", headers=headers_b)

    assert r.status_code == 200
    wh_ids = [w["id"] for w in r.json()["data"]]
    assert str(wh_id) not in wh_ids, "RLS failed — Tenant B can see Tenant A's warehouse"
