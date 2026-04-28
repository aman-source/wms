"""Phase 9 security hardening tests.

Covers:
- Auth bypass: tampered JWT signature → 401
- Auth bypass: expired JWT → 401
- Auth bypass: no token → 401/403
- Admin endpoint role enforcement (supervisor → 403, admin → 200)
- HMAC forgery: replayed valid signature with different body → 401
"""
import hashlib
import hmac
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, MagicMock

import jwt
import pytest
from httpx import ASGITransport, AsyncClient

from app.core.config import settings
from app.core.database import get_db
from app.core.security import create_access_token
from app.main import app


# ── DB mock for auth tests that need a valid session ──────────────────────────

def _mock_db_override():
    """Override get_db with a mock session that handles set_tenant_context."""
    session = MagicMock()
    session.execute = AsyncMock()
    session.close = AsyncMock()

    async def _override():
        yield session

    return _override

# ── Helpers ────────────────────────────────────────────────────────────────────

TENANT_A = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000001")
USER_A = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000002")


def _make_token(role: str = "supervisor", expired: bool = False) -> str:
    data = {"sub": str(USER_A), "tenant_id": str(TENANT_A), "role": role}
    if expired:
        # Build expired token manually
        payload = data.copy()
        payload["exp"] = datetime.now(timezone.utc) - timedelta(minutes=10)
        return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)
    return create_access_token(data)


def _auth(role: str = "supervisor") -> dict:
    return {"Authorization": f"Bearer {_make_token(role)}"}


# ── 1. Tampered JWT signature → 401 ────────────────────────────────────────────

@pytest.mark.asyncio
async def test_tampered_jwt_rejected():
    """Modifying the JWT signature must yield 401."""
    token = _make_token()
    header, payload, sig = token.split(".")
    bad_token = f"{header}.{payload}.AAAAAAAAAAAAAAAAAAAAAA"
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.get("/purchase-orders", headers={"Authorization": f"Bearer {bad_token}"})
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_expired_jwt_rejected():
    """Expired token must yield 401."""
    token = _make_token(expired=True)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.get("/purchase-orders", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 401


@pytest.mark.asyncio
async def test_missing_token_rejected():
    """No Authorization header must yield 403 (HTTPBearer returns 403 for missing)."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.get("/purchase-orders")
    assert resp.status_code in (401, 403)


@pytest.mark.asyncio
async def test_wrong_algorithm_jwt_rejected():
    """Token signed with a different algorithm must be rejected."""
    payload = {
        "sub": str(USER_A),
        "tenant_id": str(TENANT_A),
        "role": "supervisor",
        "exp": datetime.now(timezone.utc) + timedelta(minutes=30),
    }
    # Sign with HMAC-384 but we expect HS256 only
    bad_token = jwt.encode(payload, settings.secret_key, algorithm="HS384")
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        resp = await ac.get("/purchase-orders", headers={"Authorization": f"Bearer {bad_token}"})
    assert resp.status_code == 401


# ── 2. Admin endpoint role enforcement ────────────────────────────────────────

@pytest.mark.asyncio
async def test_admin_tenants_requires_admin_role():
    """Supervisor token on /admin/tenants → 403."""
    app.dependency_overrides[get_db] = _mock_db_override()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            resp = await ac.get("/admin/tenants", headers=_auth("supervisor"))
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert resp.status_code in (401, 403)


@pytest.mark.asyncio
async def test_admin_tenants_accepts_admin_role():
    """Admin token on /admin/tenants → 200 (mock DB returns empty list)."""
    mock_session = MagicMock()
    mock_session.execute = AsyncMock(return_value=MagicMock(scalars=MagicMock(return_value=MagicMock(all=MagicMock(return_value=[])))))
    mock_session.close = AsyncMock()

    async def _override():
        yield mock_session

    app.dependency_overrides[get_db] = _override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            resp = await ac.get("/admin/tenants", headers=_auth("admin"))
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert resp.status_code != 403
    assert resp.status_code != 401


@pytest.mark.asyncio
async def test_admin_audit_log_allows_supervisor_role():
    """Supervisor token on /admin/audit-log → allowed (not 401/403)."""
    app.dependency_overrides[get_db] = _mock_db_override()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            resp = await ac.get("/admin/audit-log", headers=_auth("supervisor"))
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert resp.status_code not in (401, 403)


@pytest.mark.asyncio
async def test_admin_audit_log_accepts_admin_role():
    """Admin token on /admin/audit-log → not 403/401 (mock DB returns empty rows)."""
    mock_session = MagicMock()
    mock_execute_result = MagicMock()
    mock_execute_result.__iter__ = MagicMock(return_value=iter([]))
    mock_session.execute = AsyncMock(return_value=mock_execute_result)
    mock_session.close = AsyncMock()

    async def _override():
        yield mock_session

    app.dependency_overrides[get_db] = _override
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
            resp = await ac.get("/admin/audit-log", headers=_auth("admin"))
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert resp.status_code != 403
    assert resp.status_code != 401


# ── 3. HMAC forgery: replay valid signature on different body ─────────────────

def test_hmac_replay_different_body_rejected():
    """Valid HMAC signature from one payload must not validate a different payload."""
    from app.erp.hmac_verify import verify_signature

    secret = "test-secret"
    original_body = b'{"po_number": "PO-001", "lines": []}'
    tampered_body = b'{"po_number": "PO-EVIL", "lines": []}'

    sig = "sha256=" + hmac.new(secret.encode(), original_body, hashlib.sha256).hexdigest()
    # Original sig must validate original body
    assert verify_signature(original_body, sig, secret) is True
    # Same sig must NOT validate tampered body
    assert verify_signature(tampered_body, sig, secret) is False


def test_hmac_empty_signature_rejected():
    """Empty signature string must be rejected."""
    from app.erp.hmac_verify import verify_signature

    body = b'{"test": "data"}'
    assert verify_signature(body, "", "secret") is False


def test_hmac_prefix_only_rejected():
    """Signature that is just 'sha256=' with no hex must be rejected."""
    from app.erp.hmac_verify import verify_signature

    body = b'{"test": "data"}'
    assert verify_signature(body, "sha256=", "secret") is False
