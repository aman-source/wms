from arq import cron
from arq.connections import RedisSettings

from app.core.config import settings


async def drain_erp_dlq(ctx: dict) -> dict:
    """ARQ task: drain the ERP dead-letter queue and resend failed events."""
    from app.erp.client import drain_dlq

    redis = ctx["redis"]
    count = await drain_dlq(
        redis=redis,
        webhook_url=settings.erp_webhook_url,
        secret=settings.erp_hmac_secret,
    )
    return {"drained": count}


class WorkerSettings:
    functions = [drain_erp_dlq]
    cron_jobs = [
        cron(drain_erp_dlq, minute={0, 15, 30, 45}),  # every 15 minutes
    ]
    redis_settings = RedisSettings.from_dsn(settings.redis_url)
