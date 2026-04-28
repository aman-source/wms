from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://warden:warden@localhost:5432/warden"
    redis_url: str = "redis://localhost:6379"
    secret_key: str = "dev-secret-change-in-prod"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 480  # 8-hour shift

    cors_origins: list[str] = ["http://localhost:3000", "http://localhost:3100"]

    # ERP integration
    erp_webhook_url: str = "http://localhost:9000/wms"
    erp_hmac_secret: str = "dev-erp-secret-change-in-prod"


settings = Settings()
