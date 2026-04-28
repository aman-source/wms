"""Phase 9 rate limiting tests.

Verifies per-tenant rate limiting middleware returns 429 after threshold.
"""
import uuid
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.core.security import create_access_token
from app.main import app

TENANT_A = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000001")
TENANT_B = uuid.UUID("bbbbbbbb-0000-0000-0000-000000000001")
USER_A = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000002")
USER_B = uuid.UUID("bbbbbbbb-0000-0000-0000-000000000002")


def _make_token(user_id: uuid.UUID, tenant_id: uuid.UUID, role: str = "supervisor") -> str:
    return create_access_token(
        {"sub": str(user_id), "tenant_id": str(tenant_id), "role": role}
    )


@pytest.mark.asyncio
async def test_rate_limit_returns_429_when_exceeded():
    """After exceeding per-tenant limit, next request gets 429."""
    from app.middleware.rate_limit import TenantRateLimiter

    limiter = TenantRateLimiter(max_requests=3, window_seconds=60)

    tenant_id = str(uuid.uuid4())
    # First 3 requests allowed
    for _ in range(3):
        allowed = await limiter.is_allowed(tenant_id)
        assert allowed is True
    # 4th request rejected
    allowed = await limiter.is_allowed(tenant_id)
    assert allowed is False


@pytest.mark.asyncio
async def test_rate_limit_different_tenants_isolated():
    """Rate limit counter is per-tenant — tenant B not affected by tenant A's requests."""
    from app.middleware.rate_limit import TenantRateLimiter

    limiter = TenantRateLimiter(max_requests=2, window_seconds=60)
    tenant_a = str(uuid.uuid4())
    tenant_b = str(uuid.uuid4())

    # Exhaust tenant A
    for _ in range(2):
        await limiter.is_allowed(tenant_a)
    assert await limiter.is_allowed(tenant_a) is False

    # Tenant B still has quota
    assert await limiter.is_allowed(tenant_b) is True


@pytest.mark.asyncio
async def test_rate_limit_middleware_returns_429_on_authenticated_request():
    """HTTP middleware returns 429 with Retry-After header when limit exceeded."""
    token_a = _make_token(USER_A, TENANT_A)
    headers = {"Authorization": f"Bearer {token_a}"}

    # Patch the limiter to always deny
    with patch("app.middleware.rate_limit.TenantRateLimiter.is_allowed", AsyncMock(return_value=False)):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            resp = await ac.get("/purchase-orders", headers=headers)

    assert resp.status_code == 429
    assert "retry-after" in resp.headers or "Retry-After" in resp.headers
