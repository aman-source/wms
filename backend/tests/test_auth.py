import pytest

from app.core.security import create_access_token, decode_token
from app.core.tenant import TenantMiddlewareError, get_tenant_id_from_token


def test_token_roundtrip() -> None:
    data = {
        "sub": "00000000-0000-0000-0000-000000000001",
        "tenant_id": "00000000-0000-0000-0000-000000000002",
        "role": "supervisor",
    }
    token = create_access_token(data)
    decoded = decode_token(token)
    assert decoded["tenant_id"] == "00000000-0000-0000-0000-000000000002"
    assert decoded["role"] == "supervisor"
    assert decoded["sub"] == "00000000-0000-0000-0000-000000000001"


def test_invalid_token_raises() -> None:
    with pytest.raises(ValueError, match="invalid_token"):
        decode_token("not.a.valid.token")


def test_missing_tenant_raises() -> None:
    with pytest.raises(TenantMiddlewareError):
        get_tenant_id_from_token(None)


def test_invalid_tenant_uuid_raises() -> None:
    with pytest.raises(TenantMiddlewareError):
        get_tenant_id_from_token("not-a-uuid")
