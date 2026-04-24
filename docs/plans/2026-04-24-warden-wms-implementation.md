# Warden WMS — Full Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> Each phase is one session. Do NOT start the next phase until done-when gate passes.
> For every phase: invoke superpowers:test-driven-development FIRST, superpowers:verification-before-completion LAST.
> Phase 2: NO parallel agents. Sequential only.

**Goal:** Build Warden WMS — multi-tenant warehouse management system with supervisor desktop dashboard and worker mobile PWA, backed by FastAPI + PostgreSQL + Redis.

**Architecture:** Modular FastAPI monolith with strict service boundaries. Inventory service is the only writer to inventory tables. Postgres RLS enforces tenant isolation at DB level. ARQ handles async allocation + ERP sync. Next.js serves both supervisor dashboard and worker PWA from handoff-provided JSX designs.

**Tech Stack:** Python 3.12 / FastAPI / SQLAlchemy 2.0 / Alembic / Pydantic v2 / PostgreSQL 16 / Redis 7 / ARQ / Next.js 15 / TypeScript / Tailwind / shadcn/ui / Docker Compose

**UI source:** `WMS/handoff/` — port directly, zero redesign. All inline styles preserved.

**Spec files (always available):**
- `WMS/00_README.md` — invariants and known gaps
- `WMS/01_ARCHITECTURE.md` — stack, layers, task engine
- `WMS/02_SCHEMA.sql` — full PostgreSQL DDL (run this)
- `WMS/03_API.md` — all endpoint signatures
- `WMS/04_BUILD_ORDER.md` — phase done-when criteria
- `WMS/05_DESIGN_BRIEF.md` — UI requirements
- `WMS/handoff/tokens.css` — design tokens
- `WMS/handoff/supervisor/*.jsx` — supervisor screens
- `WMS/handoff/worker/worker-screens.jsx` — worker screens

---

## PHASE 0 — Setup

**Done when:** `docker compose up` brings everything green. `GET /healthz` returns 200.

### Task 0.1: Init repo structure

**Files:**
- Create: `backend/pyproject.toml`
- Create: `backend/app/__init__.py`
- Create: `backend/app/main.py`
- Create: `frontend/package.json`
- Create: `infra/docker-compose.yml`

**Step 1: Create root dirs**
```bash
mkdir -p warden/backend/app/core
mkdir -p warden/backend/alembic
mkdir -p warden/backend/tests
mkdir -p warden/frontend/app
mkdir -p warden/frontend/components
mkdir -p warden/frontend/lib
mkdir -p warden/infra
mkdir -p warden/docs/plans
cd warden
```

**Step 2: Create `backend/pyproject.toml`**
```toml
[project]
name = "warden-backend"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
  "fastapi>=0.115",
  "uvicorn[standard]>=0.30",
  "sqlalchemy>=2.0",
  "alembic>=1.13",
  "pydantic>=2.7",
  "pydantic-settings>=2.3",
  "asyncpg>=0.29",
  "redis>=5.0",
  "arq>=0.26",
  "python-jose[cryptography]>=3.3",
  "passlib[bcrypt]>=1.7",
  "httpx>=0.27",
]

[tool.ruff]
line-length = 100
[tool.mypy]
strict = true
[tool.pytest.ini_options]
asyncio_mode = "auto"
testpaths = ["tests"]
```

**Step 3: Create `backend/app/main.py`**
```python
from fastapi import FastAPI

app = FastAPI(title="Warden WMS", version="0.1.0")

@app.get("/healthz")
async def health():
    return {"status": "ok"}
```

**Step 4: Create `backend/app/core/__init__.py`** (empty)

**Step 5: Create `backend/app/core/config.py`**
```python
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://warden:warden@localhost:5432/warden"
    redis_url: str = "redis://localhost:6379"
    secret_key: str = "dev-secret-change-in-prod"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 8  # 8 hour shift

settings = Settings()
```

**Step 6: Create `infra/docker-compose.yml`**
```yaml
version: "3.9"

services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: warden
      POSTGRES_PASSWORD: warden
      POSTGRES_DB: warden
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ../WMS/02_SCHEMA.sql:/docker-entrypoint-initdb.d/01_schema.sql:ro

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"

  backend:
    build:
      context: ../backend
      dockerfile: Dockerfile
    environment:
      DATABASE_URL: postgresql+asyncpg://warden:warden@postgres:5432/warden
      REDIS_URL: redis://redis:6379
      SECRET_KEY: dev-secret-change-in-prod
    ports:
      - "8000:8000"
    depends_on:
      - postgres
      - redis
    volumes:
      - ../backend:/app
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

  frontend:
    build:
      context: ../frontend
      dockerfile: Dockerfile
    ports:
      - "3000:3000"
    depends_on:
      - backend
    volumes:
      - ../frontend:/app
      - /app/node_modules
      - /app/.next
    environment:
      NEXT_PUBLIC_API_URL: http://localhost:8000

  worker:
    build:
      context: ../backend
      dockerfile: Dockerfile
    environment:
      DATABASE_URL: postgresql+asyncpg://warden:warden@postgres:5432/warden
      REDIS_URL: redis://redis:6379
    depends_on:
      - postgres
      - redis
    command: python -m arq app.workers.main.WorkerSettings

volumes:
  pgdata:
```

**Step 7: Create `backend/Dockerfile`**
```dockerfile
FROM python:3.12-slim
WORKDIR /app
RUN pip install uv
COPY pyproject.toml .
RUN uv pip install --system -e .
COPY . .
```

**Step 8: Create `frontend/package.json`**
```json
{
  "name": "warden-frontend",
  "version": "0.1.0",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "next lint",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "next": "15.0.0",
    "react": "^18",
    "react-dom": "^18"
  },
  "devDependencies": {
    "@types/node": "^20",
    "@types/react": "^18",
    "@types/react-dom": "^18",
    "typescript": "^5",
    "tailwindcss": "^3",
    "autoprefixer": "^10",
    "postcss": "^8",
    "eslint": "^8",
    "eslint-config-next": "15.0.0"
  }
}
```

**Step 9: Create `frontend/Dockerfile`**
```dockerfile
FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY . .
CMD ["npm", "run", "dev"]
```

**Step 10: Init Alembic**
```bash
cd backend
alembic init alembic
```
Edit `alembic/env.py` — set `sqlalchemy.url` from `settings.database_url`.

**Step 11: Create smoke test**

File: `backend/tests/test_smoke.py`
```python
import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app

@pytest.mark.asyncio
async def test_health():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        r = await ac.get("/healthz")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
```

**Step 12: Run test**
```bash
cd backend
pip install pytest pytest-asyncio httpx
pytest tests/test_smoke.py -v
```
Expected: PASS

**Step 13: Commit**
```bash
git init
git add .
git commit -m "feat: phase 0 — repo scaffold, docker compose, smoke test"
```

---

## PHASE 1 — Foundation

**Done when:** Login works. Master data CRUD works. Cross-tenant read blocked by RLS (negative test).
**Parallel agents:** auth+middleware ‖ master-data-CRUD ‖ rls-tests

### Task 1.1: DB session + tenant middleware

**Files:**
- Create: `backend/app/core/database.py`
- Create: `backend/app/core/tenant.py`
- Create: `backend/tests/test_tenant.py`

**Step 1: Write failing test**
```python
# backend/tests/test_tenant.py
import pytest
from app.core.tenant import get_tenant_id_from_token, TenantMiddlewareError

def test_missing_tenant_raises():
    with pytest.raises(TenantMiddlewareError):
        get_tenant_id_from_token(None)
```

**Step 2: Run — expect FAIL**
```bash
pytest tests/test_tenant.py -v
```

**Step 3: Create `backend/app/core/database.py`**
```python
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from app.core.config import settings

engine = create_async_engine(settings.database_url, pool_size=10, max_overflow=20)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False)

async def get_db() -> AsyncSession:
    async with AsyncSessionLocal() as session:
        yield session
```

**Step 4: Create `backend/app/core/tenant.py`**
```python
import uuid
from fastapi import Request, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

class TenantMiddlewareError(Exception):
    pass

def get_tenant_id_from_token(tenant_id: str | None) -> uuid.UUID:
    if not tenant_id:
        raise TenantMiddlewareError("tenant_id missing from token")
    return uuid.UUID(tenant_id)

async def set_tenant_context(db: AsyncSession, tenant_id: uuid.UUID) -> None:
    await db.execute(
        f"SET LOCAL app.tenant_id = '{tenant_id}'"
    )
```

**Step 5: Run test — expect PASS**
```bash
pytest tests/test_tenant.py -v
```

**Step 6: Commit**
```bash
git add backend/app/core/ backend/tests/test_tenant.py
git commit -m "feat: db session + tenant context setter"
```

### Task 1.2: JWT auth (roll-own HS256)

**Files:**
- Create: `backend/app/core/auth.py`
- Create: `backend/app/core/security.py`
- Modify: `backend/app/main.py`
- Create: `backend/tests/test_auth.py`

**Step 1: Write failing tests**
```python
# backend/tests/test_auth.py
import pytest
from app.core.security import create_access_token, decode_token

def test_token_roundtrip():
    data = {"sub": "user-uuid", "tenant_id": "tenant-uuid", "role": "supervisor"}
    token = create_access_token(data)
    decoded = decode_token(token)
    assert decoded["tenant_id"] == "tenant-uuid"
    assert decoded["role"] == "supervisor"

def test_invalid_token_raises():
    with pytest.raises(Exception):
        decode_token("not.a.token")
```

**Step 2: Run — expect FAIL**

**Step 3: Create `backend/app/core/security.py`**
```python
from datetime import datetime, timedelta, timezone
import jwt
from app.core.config import settings

def create_access_token(data: dict) -> str:
    payload = data.copy()
    payload["exp"] = datetime.now(timezone.utc) + timedelta(
        minutes=settings.access_token_expire_minutes
    )
    return jwt.encode(payload, settings.secret_key, algorithm=settings.algorithm)

def decode_token(token: str) -> dict:
    return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
```

**Step 4: Create `backend/app/core/auth.py`**
```python
import uuid
from typing import Annotated
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.security import decode_token
from app.core.database import get_db
from app.core.tenant import set_tenant_context

bearer = HTTPBearer()

class CurrentUser:
    def __init__(self, user_id: uuid.UUID, tenant_id: uuid.UUID, role: str):
        self.user_id = user_id
        self.tenant_id = tenant_id
        self.role = role

async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials, Depends(bearer)],
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    try:
        payload = decode_token(credentials.credentials)
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="invalid_credentials")

    tenant_id = uuid.UUID(payload["tenant_id"])
    await set_tenant_context(db, tenant_id)

    return CurrentUser(
        user_id=uuid.UUID(payload["sub"]),
        tenant_id=tenant_id,
        role=payload["role"],
    )

def require_role(*roles: str):
    async def check(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.role not in roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="forbidden")
        return user
    return check
```

**Step 5: Create `backend/app/routers/__init__.py`** (empty)

**Step 6: Create `backend/app/routers/auth.py`**
```python
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel
from app.core.database import get_db
from app.core.security import create_access_token, decode_token
# (user lookup wired in Task 1.3)

router = APIRouter(prefix="/auth", tags=["auth"])

class LoginRequest(BaseModel):
    email: str
    password: str

class TokenResponse(BaseModel):
    token: str

@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)):
    # stubbed — full impl in Task 1.3 after users table exists
    raise HTTPException(status_code=501, detail="implement after users table")
```

**Step 7: Wire router into main.py**
```python
from fastapi import FastAPI
from app.routers import auth as auth_router

app = FastAPI(title="Warden WMS", version="0.1.0")
app.include_router(auth_router.router)

@app.get("/healthz")
async def health():
    return {"status": "ok"}
```

**Step 8: Run tests**
```bash
pytest tests/test_auth.py -v
```
Expected: PASS

**Step 9: Commit**
```bash
git add backend/app/core/security.py backend/app/core/auth.py backend/app/routers/
git commit -m "feat: roll-own JWT auth, tenant context injection"
```

### Task 1.3: SQLAlchemy models + master data CRUD

**Files:**
- Create: `backend/app/models/__init__.py`
- Create: `backend/app/models/master.py`
- Create: `backend/app/master_data/router.py`
- Create: `backend/app/master_data/service.py`
- Create: `backend/app/master_data/schemas.py`
- Create: `backend/tests/test_master_data.py`

**Step 1: Write failing tests**
```python
# backend/tests/test_master_data.py
import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app

# Tests require DB — use pytest-asyncio + test DB fixture
# See conftest.py Task 1.4

@pytest.mark.asyncio
async def test_create_warehouse(auth_headers, db_session):
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        r = await ac.post("/warehouses", json={"code": "WH01", "name": "Main WH"}, headers=auth_headers)
    assert r.status_code == 201
    assert r.json()["code"] == "WH01"

@pytest.mark.asyncio
async def test_cross_tenant_isolation(auth_headers_tenant_b, db_session):
    # tenant B cannot see tenant A's warehouses
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        r = await ac.get("/warehouses", headers=auth_headers_tenant_b)
    assert r.status_code == 200
    assert r.json()["data"] == []  # RLS blocks cross-tenant
```

**Step 2: Create `backend/app/models/base.py`**
```python
from sqlalchemy.orm import DeclarativeBase

class Base(DeclarativeBase):
    pass
```

**Step 3: Create `backend/app/models/master.py`** — SQLAlchemy mapped classes for:
`Tenant`, `User`, `Warehouse`, `Location`, `SkuMaster`
All matching `02_SCHEMA.sql` exactly. Use `Mapped` + `mapped_column` (SQLAlchemy 2.0 style).
Example:
```python
import uuid
from datetime import datetime
from sqlalchemy import String, Boolean, Enum as PgEnum, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.models.base import Base

class Tenant(Base):
    __tablename__ = "tenants"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String, nullable=False)
    plan: Mapped[str] = mapped_column(String, nullable=False, default="standard")
    created_at: Mapped[datetime] = mapped_column(default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=datetime.utcnow, onupdate=datetime.utcnow)

# ... Warehouse, Location, User, SkuMaster follow same pattern
# Refer to 02_SCHEMA.sql for all columns and constraints
```

**Step 4: Create Pydantic schemas in `backend/app/master_data/schemas.py`**
One `Create`, `Update`, `Response` schema per entity. All UUID fields as `uuid.UUID`.

**Step 5: Create service + router for Warehouses, Locations, SKUs, Users**
Follow `03_API.md` endpoint signatures exactly.
All queries go through DB session with RLS active (tenant set by auth middleware).

**Step 6: Wire routers into `main.py`**

**Step 7: Run tests**
```bash
pytest tests/test_master_data.py -v
```
Expected: PASS including cross-tenant isolation test.

**Step 8: Complete auth `/login` endpoint**
Hash passwords with `passlib[bcrypt]`. Query `users` table. Return JWT with `sub=user.id`, `tenant_id`, `role`.

**Step 9: Commit**
```bash
git add backend/app/models/ backend/app/master_data/
git commit -m "feat: master data models + CRUD endpoints + RLS isolation verified"
```

### Task 1.4: Test fixtures (conftest.py)

**File:** `backend/tests/conftest.py`

```python
import pytest
import uuid
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from app.main import app
from app.core.config import settings
from app.core.security import create_access_token

TEST_DB_URL = settings.database_url.replace("warden", "warden_test")

@pytest.fixture(scope="session")
async def engine():
    e = create_async_engine(TEST_DB_URL)
    yield e
    await e.dispose()

@pytest.fixture
async def db_session(engine):
    async with engine.begin() as conn:
        yield conn
        await conn.rollback()  # each test isolated

TENANT_A = uuid.uuid4()
TENANT_B = uuid.uuid4()
USER_A   = uuid.uuid4()
USER_B   = uuid.uuid4()

@pytest.fixture
def auth_headers():
    token = create_access_token({
        "sub": str(USER_A), "tenant_id": str(TENANT_A), "role": "supervisor"
    })
    return {"Authorization": f"Bearer {token}"}

@pytest.fixture
def auth_headers_tenant_b():
    token = create_access_token({
        "sub": str(USER_B), "tenant_id": str(TENANT_B), "role": "supervisor"
    })
    return {"Authorization": f"Bearer {token}"}
```

**Commit:**
```bash
git add backend/tests/conftest.py
git commit -m "test: shared fixtures for auth + DB isolation"
```

---

## PHASE 2 — Core ledger + task engine

> **WARNING: Load-bearing phase. No parallel agents. Sequential only.**
> Do NOT proceed to Phase 3 until ALL done-when criteria pass.

**Done when:**
- [ ] Every inventory state transition tested (receipt, putaway, allocate, pick, pack, ship, adjust, return)
- [ ] Completing same task twice is a no-op, returns original response
- [ ] Two concurrent `claim_next_task` never return same task
- [ ] `UPDATE inventory_transactions` fails (DB rule blocks it)
- [ ] 100 concurrent task completions — ledger consistent with map at end

### Task 2.1: Inventory + transaction models

**Files:**
- Create: `backend/app/models/inventory.py`
- Create: `backend/app/models/tasks.py`
- Create: `backend/tests/test_inventory_model.py`

**Step 1: Write failing test for append-only enforcement**
```python
# backend/tests/test_inventory_model.py
import pytest
from sqlalchemy import text

@pytest.mark.asyncio
async def test_cannot_update_transaction(db_session):
    # Insert a transaction then try to UPDATE it — must silently no-op (DB RULE)
    await db_session.execute(text("SET LOCAL app.tenant_id = 'aaaaaaaa-0000-0000-0000-000000000000'"))
    # ... insert test transaction ...
    result = await db_session.execute(
        text("UPDATE inventory_transactions SET quantity = 999 WHERE id = :id"),
        {"id": txn_id}
    )
    # Postgres RULE converts UPDATE to NOTHING
    refetch = await db_session.execute(text("SELECT quantity FROM inventory_transactions WHERE id = :id"), {"id": txn_id})
    assert refetch.scalar() != 999  # unchanged
```

**Step 2: Create `backend/app/models/inventory.py`**
Map all columns from `02_SCHEMA.sql`:
- `Inventory` table with enums: `InventoryStatus`
- `InventoryTransaction` table with enums: `TxnType`
All enums must match schema exactly: `inventory_status`, `txn_type`.

**Step 3: Create `backend/app/models/tasks.py`**
- `Task` table with enums: `TaskType`, `TaskStatus`
- `client_uuid: Mapped[uuid.UUID | None] = mapped_column(unique=True)`

**Step 4: Run tests — expect PASS**

**Step 5: Commit**
```bash
git commit -m "feat: inventory + task models, append-only enforcement test"
```

### Task 2.2: Inventory service (the only writer)

**Files:**
- Create: `backend/app/inventory/service.py`
- Create: `backend/tests/test_inventory_service.py`

**Step 1: Write failing tests**
```python
# backend/tests/test_inventory_service.py
import pytest
import uuid
from app.inventory.service import InventoryService
from app.models.inventory import InventoryStatus, TxnType

@pytest.mark.asyncio
async def test_receipt_creates_inventory(db_session, tenant_id):
    svc = InventoryService(db_session)
    result = await svc.apply_transaction(
        tenant_id=tenant_id,
        sku_id=uuid.uuid4(),
        to_location_id=uuid.uuid4(),
        to_status=InventoryStatus.available,
        quantity=10,
        txn_type=TxnType.receipt,
        performed_by=uuid.uuid4(),
    )
    assert result.quantity == 10
    assert result.status == InventoryStatus.available

@pytest.mark.asyncio
async def test_atomic_rollback_on_insufficient_stock(db_session, tenant_id):
    svc = InventoryService(db_session)
    with pytest.raises(Exception, match="insufficient_stock"):
        await svc.apply_transaction(
            tenant_id=tenant_id,
            sku_id=uuid.uuid4(),
            from_location_id=uuid.uuid4(),
            from_status=InventoryStatus.available,
            to_location_id=uuid.uuid4(),
            to_status=InventoryStatus.reserved,
            quantity=9999,  # more than exists
            txn_type=TxnType.allocation,
            performed_by=uuid.uuid4(),
        )
    # Verify no partial writes
    # ledger row count unchanged
```

**Step 2: Create `backend/app/inventory/service.py`**
```python
import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from app.models.inventory import Inventory, InventoryTransaction, InventoryStatus, TxnType

class InventoryService:
    """THE ONLY class that writes to inventory or inventory_transactions."""

    def __init__(self, db: AsyncSession):
        self.db = db

    async def apply_transaction(
        self,
        *,
        tenant_id: uuid.UUID,
        sku_id: uuid.UUID,
        quantity: int,
        txn_type: TxnType,
        performed_by: uuid.UUID,
        task_id: uuid.UUID | None = None,
        from_location_id: uuid.UUID | None = None,
        from_status: InventoryStatus | None = None,
        to_location_id: uuid.UUID | None = None,
        to_status: InventoryStatus | None = None,
        batch_no: str | None = None,
        serial_no: str | None = None,
        reference_type: str | None = None,
        reference_id: uuid.UUID | None = None,
    ) -> InventoryTransaction:
        async with self.db.begin_nested():  # savepoint for atomicity
            # Step 1: Decrement source if moving FROM somewhere
            if from_location_id and from_status:
                row = await self._get_inventory_row(
                    tenant_id, sku_id, from_location_id, from_status, batch_no, serial_no
                )
                if row is None or row.quantity < quantity:
                    raise ValueError("insufficient_stock")
                row.quantity -= quantity
                if row.quantity == 0:
                    await self.db.delete(row)

            # Step 2: Increment destination if moving TO somewhere
            if to_location_id and to_status:
                row = await self._get_or_create_inventory_row(
                    tenant_id, sku_id, to_location_id, to_status, batch_no, serial_no
                )
                row.quantity += quantity

            # Step 3: Append ledger entry
            txn = InventoryTransaction(
                tenant_id=tenant_id,
                sku_id=sku_id,
                from_location_id=from_location_id,
                to_location_id=to_location_id,
                from_status=from_status,
                to_status=to_status,
                quantity=quantity,
                txn_type=txn_type,
                task_id=task_id,
                performed_by=performed_by,
                batch_no=batch_no,
                serial_no=serial_no,
                reference_type=reference_type,
                reference_id=reference_id,
            )
            self.db.add(txn)
            await self.db.flush()
            return txn

    async def _get_inventory_row(self, tenant_id, sku_id, location_id, status, batch_no, serial_no):
        result = await self.db.execute(
            select(Inventory).where(
                Inventory.tenant_id == tenant_id,
                Inventory.sku_id == sku_id,
                Inventory.location_id == location_id,
                Inventory.status == status,
                Inventory.batch_no == batch_no,
                Inventory.serial_no == serial_no,
            ).with_for_update()
        )
        return result.scalar_one_or_none()

    async def _get_or_create_inventory_row(self, tenant_id, sku_id, location_id, status, batch_no, serial_no):
        row = await self._get_inventory_row(tenant_id, sku_id, location_id, status, batch_no, serial_no)
        if row is None:
            row = Inventory(
                tenant_id=tenant_id,
                sku_id=sku_id,
                location_id=location_id,
                status=status,
                quantity=0,
                batch_no=batch_no,
                serial_no=serial_no,
            )
            self.db.add(row)
        return row
```

**Step 3: Run tests — expect PASS**

**Step 4: Commit**
```bash
git commit -m "feat: inventory service — only writer, atomic, append-only ledger"
```

### Task 2.3: Task engine

**Files:**
- Create: `backend/app/tasks/engine.py`
- Create: `backend/tests/test_task_engine.py`

**Step 1: Write failing tests**
```python
# backend/tests/test_task_engine.py
import pytest
import uuid
import asyncio
from app.tasks.engine import TaskEngine
from app.models.tasks import TaskStatus, TaskType

@pytest.mark.asyncio
async def test_complete_task_idempotent(db_session, seeded_task):
    engine = TaskEngine(db_session)
    client_uuid = uuid.uuid4()

    r1 = await engine.complete_task(seeded_task.id, client_uuid, {"scanned_location": "A-01", "quantity": 10})
    r2 = await engine.complete_task(seeded_task.id, client_uuid, {"scanned_location": "A-01", "quantity": 10})

    assert r1["id"] == r2["id"]  # same response
    # Verify only ONE transaction in ledger (not two)

@pytest.mark.asyncio
async def test_claim_next_task_no_duplicate(db_session, seeded_tasks_10):
    engine = TaskEngine(db_session)

    # Simulate 2 concurrent claims
    results = await asyncio.gather(
        engine.claim_next_task(uuid.uuid4(), [TaskType.pick]),
        engine.claim_next_task(uuid.uuid4(), [TaskType.pick]),
    )

    # Both get tasks but they must be DIFFERENT tasks
    task_ids = [r.id for r in results if r]
    assert len(task_ids) == len(set(task_ids)), "duplicate task claimed!"

@pytest.mark.asyncio
async def test_100_concurrent_completions_ledger_consistent(db_session, seeded_100_tasks):
    """The load-bearing test. Run 100 concurrent completions, verify ledger = map."""
    engine = TaskEngine(db_session)

    async def complete(task_id):
        return await engine.complete_task(task_id, uuid.uuid4(), {"quantity": 1})

    await asyncio.gather(*[complete(t.id) for t in seeded_100_tasks])

    # Sum all inventory_transactions = sum of inventory.quantity for same sku
    # Must be equal — ledger must match map
    # ... assertion logic here
```

**Step 2: Create `backend/app/tasks/engine.py`**
```python
import uuid
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models.tasks import Task, TaskStatus, TaskType
from app.inventory.service import InventoryService

class TaskEngine:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.inv = InventoryService(db)

    async def create_task(self, *, tenant_id, warehouse_id, task_type, **kwargs) -> Task:
        task = Task(tenant_id=tenant_id, warehouse_id=warehouse_id, task_type=task_type, **kwargs)
        self.db.add(task)
        await self.db.flush()
        return task

    async def claim_next_task(
        self, user_id: uuid.UUID, task_types: list[TaskType], zone: str | None = None
    ) -> Task | None:
        q = (
            select(Task)
            .where(Task.status == TaskStatus.created)
            .where(Task.task_type.in_(task_types))
            .order_by(Task.priority.desc(), Task.created_at.asc())
            .limit(1)
            .with_for_update(skip_locked=True)  # KEY: atomic claim, no duplicates
        )
        if zone:
            q = q.where(Task.zone == zone)

        result = await self.db.execute(q)
        task = result.scalar_one_or_none()
        if task:
            task.status = TaskStatus.assigned
            task.assigned_to = user_id
            from datetime import datetime
            task.assigned_at = datetime.utcnow()
            await self.db.flush()
        return task

    async def complete_task(
        self, task_id: uuid.UUID, client_uuid: uuid.UUID, scan_payload: dict
    ) -> dict:
        # Idempotency: if client_uuid already seen, return original response
        existing = await self.db.execute(
            select(Task).where(Task.client_uuid == client_uuid)
        )
        if row := existing.scalar_one_or_none():
            return {"id": str(row.id), "status": row.status.value, "idempotent": True}

        task = await self.db.get(Task, task_id)
        if not task:
            raise ValueError("task_not_found")
        if task.status in (TaskStatus.completed, TaskStatus.closed, TaskStatus.cancelled):
            raise ValueError("task_already_completed")

        # Call inventory service for the state transition
        await self._apply_task_inventory_transition(task, scan_payload)

        task.status = TaskStatus.completed
        task.client_uuid = client_uuid
        from datetime import datetime
        task.completed_at = datetime.utcnow()
        await self.db.flush()

        return {"id": str(task.id), "status": task.status.value, "idempotent": False}

    async def _apply_task_inventory_transition(self, task: Task, payload: dict):
        # Delegates to inventory service based on task type
        # Each task type maps to a specific inventory transition
        # See 01_ARCHITECTURE.md task engine section
        from app.models.inventory import TxnType, InventoryStatus
        type_map = {
            TaskType.putaway: (InventoryStatus.available, InventoryStatus.available, TxnType.putaway),
            TaskType.pick:    (InventoryStatus.reserved,  InventoryStatus.picked,    TxnType.pick),
            TaskType.pack:    (InventoryStatus.picked,    InventoryStatus.packed,    TxnType.pack),
            TaskType.ship:    (InventoryStatus.packed,    InventoryStatus.shipped,   TxnType.ship),
        }
        if task.task_type in type_map:
            from_s, to_s, txn = type_map[task.task_type]
            await self.inv.apply_transaction(
                tenant_id=task.tenant_id,
                sku_id=task.sku_id,
                quantity=payload.get("quantity", task.quantity),
                txn_type=txn,
                performed_by=task.assigned_to,
                task_id=task.id,
                from_location_id=task.from_location_id,
                from_status=from_s,
                to_location_id=task.to_location_id,
                to_status=to_s,
            )

    async def raise_exception(self, task_id: uuid.UUID, exc_type: str, note: str):
        task = await self.db.get(Task, task_id)
        task.payload = {**(task.payload or {}), "exception": {"type": exc_type, "note": note}}
        await self.db.flush()

    async def reassign_task(self, task_id: uuid.UUID, user_id: uuid.UUID):
        task = await self.db.get(Task, task_id)
        task.assigned_to = user_id
        await self.db.flush()

    async def cancel_task(self, task_id: uuid.UUID, reason: str):
        task = await self.db.get(Task, task_id)
        if task.status in (TaskStatus.completed, TaskStatus.closed):
            raise ValueError("cannot_cancel_terminal_task")
        task.status = TaskStatus.cancelled
        task.payload = {**(task.payload or {}), "cancel_reason": reason}
        await self.db.flush()
```

**Step 3: Run ALL phase 2 tests**
```bash
pytest tests/test_inventory_service.py tests/test_task_engine.py -v
```
Expected: ALL PASS

**Step 4: Run done-when gate — 100 concurrent completions**
```bash
pytest tests/test_task_engine.py::test_100_concurrent_completions_ledger_consistent -v -s
```
Must PASS before proceeding.

**Step 5: Commit**
```bash
git commit -m "feat: task engine — idempotent completion, SKIP LOCKED claim, 100-concurrent test passes"
```

---

## PHASE 3 — Inbound

**Done when:** PO→ASN→receive→putaway E2E via API. Stock visible at correct bin.
**Parallel agents:** inbound-api ‖ putaway-logic ‖ inbound-tests

### Task 3.1: PO + ASN endpoints

**Files:**
- Create: `backend/app/models/inbound.py` (PurchaseOrder, PoLine, Asn, Receiving)
- Create: `backend/app/inbound/router.py`
- Create: `backend/app/inbound/service.py`
- Create: `backend/app/inbound/schemas.py`
- Create: `backend/tests/test_inbound.py`

Follow `03_API.md` inbound endpoints exactly:
- `POST /purchase-orders` — creates PO + lines
- `GET /purchase-orders?status=&supplier=`
- `GET /purchase-orders/{id}` — with lines
- `POST /asns`
- `GET /asns?status=&supplier=&from_date=&to_date=`

**Step 1: Write failing E2E test**
```python
@pytest.mark.asyncio
async def test_po_to_putaway_e2e(client, auth_headers, seeded_warehouse, seeded_sku, seeded_staging_loc, seeded_bin):
    # 1. Create PO
    po = (await client.post("/purchase-orders", json={
        "po_number": "PO-001", "supplier_code": "SUPP-1",
        "lines": [{"sku_id": str(seeded_sku.id), "ordered_qty": 48}]
    }, headers=auth_headers)).json()

    # 2. Create ASN
    asn = (await client.post("/asns", json={
        "asn_number": "ASN-001", "po_id": po["id"], "supplier_code": "SUPP-1"
    }, headers=auth_headers)).json()

    # 3. Receive
    receipt = (await client.post("/receiving", json={
        "asn_id": asn["id"], "dock_id": "D-01",
        "lines": [{"sku_id": str(seeded_sku.id), "received_qty": 48, "discrepancy_qty": 0}]
    }, headers=auth_headers)).json()
    assert len(receipt["task_ids"]) > 0  # putaway tasks created

    # 4. Complete putaway task
    task_id = receipt["task_ids"][0]
    await client.post(f"/tasks/{task_id}/complete", json={
        "client_uuid": str(uuid.uuid4()),
        "scanned_location": seeded_bin.bin_code,
        "scanned_sku": seeded_sku.sku_code,
        "quantity": 48,
    }, headers=auth_headers)

    # 5. Verify stock at bin
    inv = (await client.get(f"/inventory/by-location/{seeded_bin.id}", headers=auth_headers)).json()
    assert inv["data"][0]["quantity"] == 48
```

**Step 2: Implement inbound service**
`receive()` method: writes receiving rows → calls inventory service (creates `available` rows at staging) → calls task engine (creates putaway tasks with `from_location=staging, to_location=suggested_bin`).

**Step 3: Putaway bin suggestion logic**
```python
async def suggest_putaway_bin(tenant_id, warehouse_id, sku_id, quantity, db) -> uuid.UUID:
    # Query locations with remaining capacity, matching SKU category zone, FIFO order
    # Falls back to default zone if no specific match
    ...
```

**Step 4: Run E2E test**
```bash
pytest tests/test_inbound.py::test_po_to_putaway_e2e -v
```
Expected: PASS

**Step 5: Commit**
```bash
git commit -m "feat: inbound flow — PO→ASN→receive→putaway E2E passing"
```

---

## PHASE 4 — Outbound

**Done when:** order→allocate→pick→pack→ship E2E. Mock ERP receives confirmation. Ledger correct.
**Parallel agents:** allocation-worker ‖ pick-pack-ship ‖ exception-flows

### Task 4.1: Sales orders + allocation ARQ worker

**Files:**
- Create: `backend/app/models/outbound.py` (SalesOrder, OrderLine, Allocation, Shipment)
- Create: `backend/app/outbound/router.py`
- Create: `backend/app/outbound/service.py`
- Create: `backend/app/workers/allocation.py`
- Create: `backend/tests/test_outbound.py`

**Allocation worker logic (exact):**
```python
# backend/app/workers/allocation.py
async def allocate_order(ctx, order_id: str):
    # 1. Get order lines
    # 2. For each line, query inventory WHERE status='available' ORDER BY received_at ASC (FIFO)
    # 3. Reserve stock line-by-line: inventory service writes available→reserved
    # 4. Create allocations rows
    # 5. Generate pick tasks per zone (task engine)
    # 6. Publish SSE event: order.allocated
    # 7. Update order status to 'allocated'
```

**Step 1: Write E2E test**
```python
@pytest.mark.asyncio
async def test_order_to_ship_e2e(client, auth_headers, seeded_available_inventory):
    # Create order → allocate → pick → pack → ship
    # Verify: order status = shipped, ledger shows available→reserved→picked→packed→shipped
    ...
```

**Step 2: Exception flows**
- Short pick: `complete_task` with `actual_quantity < task.quantity` → remaining qty generates re-pick task; if no stock, order line flagged `backordered`
- Damaged: inventory service writes `reserved→damaged`, re-allocation task generated
- Wrong scan: endpoint returns 422, no state change

**Step 3: Commit**
```bash
git commit -m "feat: outbound — allocation worker, pick/pack/ship, exception flows"
```

---

## PHASE 5 — UI

**Done when:** Live pick task visible on supervisor dashboard while worker completes in <10s.
**Parallel agents:** supervisor-screens ‖ worker-pwa ‖ sse-wiring

### Task 5.1: Port design tokens

**File:** `frontend/app/globals.css`

Copy `WMS/handoff/tokens.css` content verbatim. Add Tailwind directives above it:
```css
@tailwind base;
@tailwind components;
@tailwind utilities;

/* paste tokens.css content here */
```

### Task 5.2: Port supervisor shell + screens

Map each handoff file to Next.js component:

| Handoff file | Next.js component |
|---|---|
| `handoff/supervisor/shell.jsx` | `frontend/components/supervisor/Shell.tsx` |
| `handoff/supervisor/dashboard.jsx` | `frontend/components/supervisor/Dashboard.tsx` |
| `handoff/supervisor/tasks.jsx` | `frontend/components/supervisor/Tasks.tsx` |
| `handoff/supervisor/task-detail.jsx` | `frontend/components/supervisor/TaskDetail.tsx` |
| `handoff/supervisor/inventory.jsx` | `frontend/components/supervisor/Inventory.tsx` |
| `handoff/supervisor/order-detail.jsx` | `frontend/components/supervisor/OrderDetail.tsx` |
| `handoff/supervisor/receiving-detail.jsx` | `frontend/components/supervisor/ReceivingDetail.tsx` |
| `handoff/supervisor/exceptions.jsx` | `frontend/components/supervisor/Exceptions.tsx` |
| `handoff/supervisor/master-and-login.jsx` | `frontend/components/supervisor/MasterData.tsx` + `frontend/app/(supervisor)/login/page.tsx` |

**Porting rules (strict):**
- Convert JSX to TSX — add types, keep all inline styles exact
- Replace `window.X = X` exports with normal TS exports
- Replace mock data arrays with `useSWR` hooks calling real API endpoints
- SSE dashboard: `useEffect(() => { const es = new EventSource('/stream/dashboard'); ... })`
- `Icon` component from shell.jsx → `frontend/components/ui/Icon.tsx`

### Task 5.3: Port worker PWA screens

Map `handoff/worker/worker-screens.jsx` → split into individual files:

| Component | File |
|---|---|
| `WorkerLoginScreen` | `frontend/components/worker/LoginScreen.tsx` |
| `WorkerQueueScreen` | `frontend/components/worker/QueueScreen.tsx` |
| `WorkerPutawayScreen` | `frontend/components/worker/PutawayScreen.tsx` |
| `WorkerPickScreen` | `frontend/components/worker/PickScreen.tsx` |
| `WorkerPackScreen` | `frontend/components/worker/PackScreen.tsx` |
| `WorkerShipScreen` | `frontend/components/worker/ShipScreen.tsx` |
| `WorkerExceptionScreen` | `frontend/components/worker/ExceptionScreen.tsx` |
| `WorkerSuccessScreen` | `frontend/components/worker/SuccessScreen.tsx` |

`IOSDevice` frame → `frontend/components/worker/IOSFrame.tsx` (from `ios-frame.jsx`)

Worker app polling: `setInterval(fetchMyTasks, 5000)` while task screen open.
Stop polling when component unmounts.

### Task 5.4: Next.js routing

```
frontend/app/
  (supervisor)/
    layout.tsx          # SupervisorShell wrapper
    dashboard/page.tsx
    tasks/page.tsx
    tasks/[id]/page.tsx
    inventory/page.tsx
    orders/[id]/page.tsx
    receiving/[id]/page.tsx
    exceptions/page.tsx
    master/page.tsx
    login/page.tsx
  (worker)/
    layout.tsx          # mobile layout, PWA manifest
    queue/page.tsx
    task/[id]/putaway/page.tsx
    task/[id]/pick/page.tsx
    task/[id]/pack/page.tsx
    task/[id]/ship/page.tsx
    task/[id]/exception/page.tsx
    login/page.tsx
```

### Task 5.5: PWA manifest

**File:** `frontend/public/manifest.json`
```json
{
  "name": "Warden Worker",
  "short_name": "Warden",
  "start_url": "/queue",
  "display": "standalone",
  "background_color": "#f5f3ee",
  "theme_color": "#0f1113",
  "icons": [{ "src": "/icon-192.png", "sizes": "192x192", "type": "image/png" }]
}
```

**Step: Commit**
```bash
git commit -m "feat: UI — supervisor dashboard + worker PWA ported from handoff, wired to API"
```

---

## PHASE 6 — ERP integration

**Done when:** Mock ERP receives PO + shipment confirmation through system.
**Parallel agents:** inbound-webhooks ‖ outbound-client ‖ mock-erp

### Task 6.1: HMAC webhook verification

```python
# backend/app/integration/webhook.py
import hmac, hashlib
from fastapi import Request, HTTPException

async def verify_hmac(request: Request, secret: str):
    signature = request.headers.get("X-HMAC-Signature", "")
    body = await request.body()
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, expected):
        raise HTTPException(status_code=401, detail="invalid_signature")
```

### Task 6.2: Outbound ERP client with retry

```python
# backend/app/workers/erp_sync.py
import httpx, asyncio
from arq import Retry

async def send_to_erp(ctx, payload: dict, endpoint: str, attempt: int = 0):
    async with httpx.AsyncClient() as client:
        try:
            r = await client.post(endpoint, json=payload, timeout=10)
            r.raise_for_status()
        except Exception as e:
            if attempt < 5:
                raise Retry(defer=2 ** attempt)  # exponential backoff
            # Dead letter — log for manual intervention
            await ctx["db"].execute(
                "INSERT INTO dead_letter_queue (payload, endpoint, error) VALUES (:p, :e, :err)",
                {"p": str(payload), "e": endpoint, "err": str(e)}
            )
```

### Task 6.3: Mock ERP (separate FastAPI app)

**File:** `backend/app/mock_erp/main.py`
```python
from fastapi import FastAPI, Request
import logging

app = FastAPI(title="Mock ERP")
log = logging.getLogger("mock_erp")

@app.post("/inventory-update")
async def recv_inventory(r: Request):
    log.info(f"inventory-update: {await r.json()}")
    return {"ok": True}

@app.post("/shipment-confirmation")
async def recv_shipment(r: Request):
    log.info(f"shipment-confirmation: {await r.json()}")
    return {"ok": True}
```

---

## PHASE 7 — Returns + cycle count

**Done when:** RMA receive → inspect → restock generates putaway task. Cycle count variance → adjustment txn.
**Parallel agents:** rma-flow ‖ cycle-count

### Task 7.1: RMA models + endpoints

Follow `03_API.md` returns section. Models: `Rma`, `RmaLine` (from `02_SCHEMA.sql`).

`POST /rmas/{id}/inspect` with `disposition: 'restock' | 'scrap'`:
- `restock` → inventory service `quarantine→available` at receiving location → task engine creates putaway task
- `scrap` → inventory service `quarantine→damaged` at write-off bin → adjustment task

### Task 7.2: Cycle count

```python
async def generate_cycle_count_tasks(warehouse_id, zone, db, task_engine):
    # Query all locations in zone
    # Create one 'cycle_count' task per location
    # On completion: compare scanned qty vs inventory.quantity
    # Variance != 0 → apply_transaction with txn_type=cycle_count (adjustment)
```

---

## PHASE 8 — Offline PWA

**Done when:** Two workers offline, same bin pick. First sync wins. Second gets re-pick task.

### Task 8.1: Service worker + IndexedDB queue

**File:** `frontend/public/sw.js`
```javascript
const DB_NAME = 'warden-offline';
const STORE = 'action-queue';

// On fetch: if POST to /tasks/*/complete, queue in IndexedDB if offline
self.addEventListener('fetch', (event) => {
  if (event.request.method === 'POST' && event.request.url.includes('/complete')) {
    event.respondWith(handleTaskComplete(event.request));
  }
});

async function handleTaskComplete(request) {
  try {
    return await fetch(request.clone());
  } catch {
    // Offline: queue locally with client_uuid already in body
    const body = await request.clone().json();
    await queueAction({ url: request.url, body, timestamp: Date.now() });
    return new Response(JSON.stringify({ queued: true, client_uuid: body.client_uuid }), {
      status: 202, headers: { 'Content-Type': 'application/json' }
    });
  }
}
```

### Task 8.2: Background sync drain

```javascript
self.addEventListener('sync', (event) => {
  if (event.tag === 'drain-queue') {
    event.waitUntil(drainQueue());
  }
});

async function drainQueue() {
  const actions = await getAllQueued();
  for (const action of actions) {
    try {
      const r = await fetch(action.url, { method: 'POST', body: JSON.stringify(action.body) });
      if (r.status === 409) {
        // Conflict — inventory went to another worker first
        // Show "re-pick required" card to worker
        await notifyConflict(action);
      }
      await removeQueued(action.id);
    } catch {
      // Still offline — retry on next sync
    }
  }
}
```

### Task 8.3: Conflict UI

When server returns 409 on sync, worker sees:
Use `WorkerSuccessScreen` pattern but red background + "Re-pick required" message.
Backend must return a new task_id in the 409 body so worker can navigate to it.

---

## PHASE 9 — Hardening

**Ongoing — no done-when gate. Add as issues discovered.**

### Task 9.1: OpenTelemetry

```python
# backend/app/core/telemetry.py
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.exporter.otlp.proto.grpc.trace_exporter import OTLPSpanExporter

def setup_telemetry(app):
    provider = TracerProvider()
    provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter()))
    trace.set_tracer_provider(provider)
    FastAPIInstrumentor.instrument_app(app)
    SQLAlchemyInstrumentor().instrument()
```

### Task 9.2: Rate limiting per tenant

```python
# backend/app/core/ratelimit.py
# Use Redis sliding window counter keyed by tenant_id
# 1000 req/min per tenant default
```

### Task 9.3: Security checklist

- [ ] SQL injection: all queries use SQLAlchemy ORM params, no raw string interpolation
- [ ] Auth bypass: every route has `Depends(get_current_user)`, verify via test
- [ ] Tenant leakage: run cross-tenant read test for every resource type
- [ ] Idempotency replay: verify `client_uuid` uniqueness constraint blocks replay
- [ ] Webhook forgery: HMAC verify test with wrong signature → 401

---

## Execution handoff

Plan saved. Two options:

**1. Subagent-Driven (this session)** — dispatch fresh subagent per task, review between tasks
**2. Parallel Session (separate)** — open new session with executing-plans skill

Which approach?
