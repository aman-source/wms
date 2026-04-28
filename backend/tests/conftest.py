"""Shared test fixtures for Warden WMS backend tests.

Uses an in-memory SQLite DB for unit tests that don't need Postgres-specific features.
Integration tests that need RLS use a real Postgres test DB.
"""
import uuid
from typing import AsyncGenerator

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.security import create_access_token
from app.main import app

# ── In-memory SQLite engine for fast unit tests ────────────
SQLITE_URL = "sqlite+aiosqlite:///:memory:"

TENANT_A = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000001")
TENANT_B = uuid.UUID("bbbbbbbb-0000-0000-0000-000000000001")
USER_A   = uuid.UUID("aaaaaaaa-0000-0000-0000-000000000002")
USER_B   = uuid.UUID("bbbbbbbb-0000-0000-0000-000000000002")


def _make_token(user_id: uuid.UUID, tenant_id: uuid.UUID, role: str = "supervisor") -> str:
    return create_access_token(
        {"sub": str(user_id), "tenant_id": str(tenant_id), "role": role}
    )


@pytest.fixture
def token_a() -> str:
    return _make_token(USER_A, TENANT_A)


@pytest.fixture
def token_b() -> str:
    return _make_token(USER_B, TENANT_B)


@pytest.fixture
def auth_headers_a(token_a: str) -> dict:
    return {"Authorization": f"Bearer {token_a}"}


@pytest.fixture
def auth_headers_b(token_b: str) -> dict:
    return {"Authorization": f"Bearer {token_b}"}
