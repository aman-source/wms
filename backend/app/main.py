from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.routers import auth as auth_router
from app.master_data.router import router as master_data_router
from app.inbound.router import router as inbound_router
from app.outbound.router import router as outbound_router
from app.routers.tasks import router as tasks_router
from app.routers.inventory import router as inventory_router
from app.routers.admin import router as admin_router
from app.erp.router import erp_router
from app.returns.router import router as returns_router
from app.cycle_count.router import router as cycle_count_router
from app.middleware.rate_limit import RateLimitMiddleware
from app.core.telemetry import configure_telemetry
from app.core.config import settings
from app.core.database import get_db


@asynccontextmanager
async def lifespan(app: FastAPI):
    # startup
    yield
    # shutdown
    from app.core.database import engine as db_engine
    await db_engine.dispose()


app = FastAPI(title="Warden WMS", version="0.1.0", lifespan=lifespan)

# Telemetry — no-ops if OTEL packages absent or OTEL_ENABLED=false
configure_telemetry(app)

# Middleware (added after app creation so route registration works)
# RateLimitMiddleware added first = innermost
app.add_middleware(RateLimitMiddleware)
# CORSMiddleware added last = outermost — ensures CORS headers on ALL responses including 500s
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-ERP-Signature"],
)

app.include_router(auth_router.router)
app.include_router(master_data_router)
app.include_router(inbound_router)
app.include_router(outbound_router)
app.include_router(tasks_router)
app.include_router(inventory_router)
app.include_router(admin_router)
app.include_router(erp_router)
app.include_router(returns_router)
app.include_router(cycle_count_router)


@app.get("/healthz")
async def health(db: AsyncSession = Depends(get_db)) -> dict:
    try:
        await db.execute(text("SELECT 1"))
        return {"status": "ok"}
    except Exception:
        raise HTTPException(status_code=503, detail="db_unavailable")
