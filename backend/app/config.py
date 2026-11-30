"""Runtime configuration — all env-driven, 12-factor style."""
from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    database_path: str = "data/copilot.db"
    bootstrap_admin_key: str = ""      # if empty, generated on first boot
    llm_provider: str = ""            # "", anthropic, openai, openrouter
    llm_model: str = ""
    cors_origins: tuple = ("*",)
    static_dir: str = "web/dist"
    max_concurrent_runs: int = 8
    webhook_url: str = ""
    webhook_secret: str = ""
    rate_limit_per_min: int = 240

    @staticmethod
    def from_env() -> "Settings":
        return Settings(
            database_path=os.environ.get(
                "DATABASE_PATH", "data/copilot.db"),
            bootstrap_admin_key=os.environ.get("BOOTSTRAP_ADMIN_KEY", ""),
            llm_provider=os.environ.get("LLM_PROVIDER", ""),
            llm_model=os.environ.get("LLM_MODEL", ""),
            cors_origins=tuple(
                o.strip() for o in os.environ.get(
                    "CORS_ORIGINS", "*").split(",") if o.strip()),
            static_dir=os.environ.get("STATIC_DIR", "web/dist"),
            max_concurrent_runs=int(os.environ.get(
                "MAX_CONCURRENT_RUNS", "8")),
            webhook_url=os.environ.get("WEBHOOK_URL", ""),
            webhook_secret=os.environ.get("WEBHOOK_SECRET", ""),
            rate_limit_per_min=int(os.environ.get(
                "RATE_LIMIT_PER_MIN", "240")),
        )
