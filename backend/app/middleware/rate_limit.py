"""Per-tenant in-process rate limiter using a sliding window counter.

For production use with multiple backend instances, replace the in-memory
store with a Redis-backed implementation.
"""
import time
from collections import defaultdict
from threading import Lock
from typing import Dict, List

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.types import ASGIApp


class TenantRateLimiter:
    """Thread-safe sliding-window rate limiter keyed by tenant_id string."""

    def __init__(self, max_requests: int = 300, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._store: Dict[str, List[float]] = defaultdict(list)
        self._lock = Lock()

    async def is_allowed(self, tenant_id: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            timestamps = self._store[tenant_id]
            # Evict timestamps outside window
            self._store[tenant_id] = [t for t in timestamps if t > cutoff]
            if len(self._store[tenant_id]) >= self.max_requests:
                return False
            self._store[tenant_id].append(now)
            return True

    def reset(self, tenant_id: str) -> None:
        with self._lock:
            self._store.pop(tenant_id, None)


# Global instance — shared across requests in a single process
_limiter = TenantRateLimiter(max_requests=300, window_seconds=60)


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Starlette middleware that enforces per-tenant rate limits.

    Reads `tenant_id` from the JWT payload embedded in the Authorization header.
    Requests without a valid JWT bypass the limiter (auth middleware handles them).
    """

    def __init__(self, app: ASGIApp, limiter: TenantRateLimiter | None = None) -> None:
        super().__init__(app)
        self.limiter = limiter or _limiter

    async def dispatch(self, request: Request, call_next) -> Response:
        tenant_id = _extract_tenant_id(request)
        if tenant_id is not None:
            allowed = await self.limiter.is_allowed(tenant_id)
            if not allowed:
                return Response(
                    content='{"detail":"rate_limit_exceeded"}',
                    status_code=429,
                    headers={
                        "Retry-After": str(self.limiter.window_seconds),
                        "Content-Type": "application/json",
                    },
                )
        return await call_next(request)


def _extract_tenant_id(request: Request) -> str | None:
    """Extract tenant_id claim from a Bearer JWT without full verification.

    We only need the claim for rate-limit keying — auth middleware does full
    signature verification downstream.  Returns None if token is absent or
    malformed.
    """
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        return None
    token = auth[len("Bearer "):]
    try:
        import jwt as _jwt

        # Decode without verification — rate limit key only
        payload = _jwt.decode(token, options={"verify_signature": False})
        return payload.get("tenant_id")
    except Exception:
        return None
