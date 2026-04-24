from arq import cron


class WorkerSettings:
    functions = []
    cron_jobs = []
    redis_settings = None  # set via env at startup
