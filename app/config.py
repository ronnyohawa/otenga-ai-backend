from functools import lru_cache
from typing import Literal

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_JWT_SECRET = "dev-only-insecure-secret-change-me-0123456789"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    port: int = 8000
    environment: Literal["development", "production", "test"] = "development"
    cors_origins: str = "http://localhost:3000,http://localhost:5173"
    # Optional regex for extra allowed origins, e.g. Vercel preview URLs:
    # ^https://otenga-[a-z0-9-]+\.vercel\.app$
    cors_origin_regex: str | None = None

    # Database (SQLite by default). A Postgres URL from Railway, Neon or Supabase also works:
    # postgres:// and postgresql:// are switched to the psycopg 3 driver automatically.
    database_url: str = "sqlite:///./otenga.db"

    # Auth
    jwt_secret: str = DEV_JWT_SECRET
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24  # 1 day

    # Claude
    anthropic_api_key: str | None = None
    claude_model: str = "claude-opus-5-5"
    claude_effort: Literal["low", "medium", "high", "xhigh", "max"] = "medium"
    claude_max_tokens: int = 16000

    # Climate data (Open-Meteo's free API is non-commercial; set a key to use the paid API)
    open_meteo_api_key: str | None = None

    # Farm file uploads
    storage_dir: str = "./storage"
    max_upload_mb: int = 10

    # AI farm analysis: "claude" (default, uses ANTHROPIC_API_KEY) or "ollama" for a
    # self-hosted open model such as Qwen3-VL on a GPU server
    analysis_provider: Literal["claude", "ollama"] = "claude"
    ollama_base_url: str = "http://localhost:11434"
    analysis_model: str = "qwen3-vl:4b"
    analysis_timeout_s: int = 600

    # SMS via Africa's Talking (username "sandbox" uses the sandbox API)
    at_username: str | None = None
    at_api_key: str | None = None
    at_sender_id: str | None = None  # approved alphanumeric sender ID or short code; blank = default
    sms_default_country_code: str = "254"  # used to turn 0712... into +254712...
    sms_send_analysis: bool = True  # text the farmer automatically when an analysis finishes
    sms_callback_token: str | None = None  # secret in the delivery-report URL

    # Outbreak alerts: SMS nearby farmers growing the same crop when someone reports a problem.
    # Off by default because every alert is a paid SMS.
    outbreak_sms_alerts: bool = False
    outbreak_alert_radius_km: float = 20

    # Daily alerts: check every farm's forecast each morning and text new warnings
    alerts_enabled: bool = True
    alerts_hour: int = 7  # local hour to run the daily check
    alerts_timezone: str = "Africa/Nairobi"
    alerts_max_sms_per_run: int = 500  # safety cap on paid SMS per daily run
    alerts_run_token: str | None = None  # lets a cron job trigger a run: POST /api/alerts/run

    @model_validator(mode="after")
    def _use_psycopg_driver(self) -> "Settings":
        url = self.database_url
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                self.database_url = "postgresql+psycopg://" + url[len(prefix):]
        return self

    @model_validator(mode="after")
    def _require_real_secret_in_production(self) -> "Settings":
        if self.environment == "production" and (
            self.jwt_secret == DEV_JWT_SECRET or len(self.jwt_secret) < 32
        ):
            raise ValueError("Set JWT_SECRET to a random string of 32+ characters in production")
        return self

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


SYSTEM_PROMPT = (
    "You are Otenga AI, a helpful, accurate and friendly assistant. "
    "Answer clearly and concisely. If you are unsure, say so."
)
