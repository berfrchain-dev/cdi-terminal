from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """All settings are optional; defaults run the API locally at zero cost.

    Reads backend/.env and, for convenience, the Next.js ../.env.local, so one
    file can configure both halves.
    """

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env.local"), env_file_encoding="utf-8", extra="ignore"
    )

    # Comma-separated browser origins allowed by CORS. The Next.js proxy calls the API
    # server-side, so CORS only matters if a browser calls the API directly.
    allowed_origins: str = "http://localhost:3000,http://localhost:3100"
    # Per-client limit (slowapi syntax). Polling clients use well under this.
    rate_limit: str = "120/minute"
    # Behind a proxy (Next.js, a load balancer) the client IP is in X-Forwarded-For.
    # Turn off if the API is exposed directly, or clients could spoof their IP.
    trust_proxy: bool = True

    # Copom meeting dates (YYYY-MM-DD, comma-separated, second day of each meeting). No public
    # API publishes them; copy once a year from bcb.gov.br. Empty: the Painel shows the meeting
    # code and Focus consensus without a date.
    copom_dates: str = ""

    # Optional paid source (B3 foreign flow). Without it that panel explains how to enable it.
    dados_de_mercado_token: str | None = None

    # The Brazil snapshot must answer inside this budget; slow sources fall back to cache.
    snapshot_deadline_seconds: float = 40
    # BCB throttles bursts; cap concurrent upstream calls per snapshot.
    upstream_concurrency: int = 5
    # Background refresh so users never wait for the slow BCB API. 0 disables it.
    warm_interval_seconds: int = 600
    # The Painel (first screen after login) is rebuilt in the background this often. 0 disables.
    painel_warm_seconds: int = 60

    # ---- Authentication
    # SQLite file holding users, sessions and the audit log. Keep it out of git.
    auth_db_path: str = "data/gi.db"
    # Secure cookies need HTTPS; browsers also accept them on http://localhost.
    # Only turn off for plain-HTTP setups that are not localhost.
    cookie_secure: bool = True
    # Login brute-force defence: per-IP request rate, then per-account lockout.
    login_rate_limit: str = "10/minute"
    # Cap on all login attempts together. Holds even if a client forges X-Forwarded-For to
    # dodge the per-IP limit (the Next.js dev proxy passes that header through).
    login_global_rate_limit: str = "120/minute"
    login_max_failures: int = 5
    login_lockout_minutes: int = 15
    # Session lifetimes. "Remember me" extends both.
    session_idle_minutes: int = 120
    session_absolute_hours: int = 12
    session_remember_days: int = 7
    # Interactive API docs at /docs. Turn off in production if you prefer not to expose them.
    docs_enabled: bool = True

    @property
    def origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
