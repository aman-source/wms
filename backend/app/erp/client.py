"""Outbound ERP client with exponential backoff retry and Redis dead-letter queue."""
import asyncio
import hashlib
import hmac
import json
import logging
from typing import Any

import httpx

logger = logging.getLogger(__name__)

DLQ_KEY = "erp:dlq"
DEFAULT_RETRIES = 3
BASE_DELAY = 1.0  # seconds; doubled each attempt


class ERPClient:
    def __init__(
        self,
        webhook_url: str,
        secret: str,
        max_retries: int = DEFAULT_RETRIES,
        redis: Any = None,
    ) -> None:
        self.webhook_url = webhook_url
        self.secret = secret
        self.max_retries = max_retries
        self.redis = redis

    def _sign(self, body: bytes) -> str:
        digest = hmac.new(self.secret.encode(), body, hashlib.sha256).hexdigest()
        return f"sha256={digest}"

    async def send(self, event_type: str, payload: dict) -> bool:
        """POST event to ERP webhook. Returns True on success, False on exhausted retries.

        On failure after all retries: push to Redis DLQ (erp:dlq) if redis is set.
        """
        data = json.dumps({"event_type": event_type, **payload}).encode()
        sig = self._sign(data)
        headers = {
            "Content-Type": "application/json",
            "X-WMS-Signature": sig,
            "X-Event-Type": event_type,
        }

        for attempt in range(self.max_retries):
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.post(self.webhook_url, content=data, headers=headers)
                    resp.raise_for_status()
                    logger.info("ERP event sent: %s attempt=%d", event_type, attempt + 1)
                    return True
            except httpx.HTTPError as exc:
                delay = BASE_DELAY * (2 ** attempt)
                logger.warning(
                    "ERP send failed: %s attempt=%d/%d delay=%.1fs err=%s",
                    event_type, attempt + 1, self.max_retries, delay, exc,
                )
                if attempt < self.max_retries - 1:
                    await asyncio.sleep(delay)

        # All retries exhausted — push to DLQ
        if self.redis is not None:
            entry = json.dumps({"event_type": event_type, "payload": payload})
            await self.redis.rpush(DLQ_KEY, entry)
            logger.error("ERP event pushed to DLQ: %s", event_type)

        return False


async def drain_dlq(redis: Any, webhook_url: str, secret: str) -> int:
    """Pop and resend all entries in the dead-letter queue. Returns count of successes."""
    client = ERPClient(webhook_url=webhook_url, secret=secret, max_retries=1, redis=None)
    succeeded = 0
    while True:
        entry = await redis.lpop(DLQ_KEY)
        if entry is None:
            break
        try:
            data = json.loads(entry)
            ok = await client.send(data["event_type"], data.get("payload", {}))
            if ok:
                succeeded += 1
            else:
                # Re-queue at back
                await redis.rpush(DLQ_KEY, entry)
        except Exception as exc:
            logger.error("DLQ drain error: %s", exc)
            await redis.rpush(DLQ_KEY, entry)
    return succeeded
