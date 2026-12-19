"""Runtime configuration for the AquaSense Intelligence Sidecar."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _load_dotenv_if_present() -> None:
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv_if_present()


@dataclass(frozen=True)
class Settings:
    web_api_url: str
    internal_api_secret: str
    gemini_api_key: str | None
    gemini_model: str
    gemini_system2_model: str
    gemini_system2_thinking_level: str
    gemini_system2_timeout_seconds: float
    system2_max_neighbors: int
    system2_history_hours: int
    system1_latency_budget_ms: float
    sampling_lag_max_hours: float
    baseline_established_min_samples: int
    seasonal_bucket_min_samples: int
    telemetry_freshness_multiplier: float
    http_timeout_seconds: float


def get_settings() -> Settings:
    return Settings(
        web_api_url=os.getenv("WEB_API_URL", "http://localhost:3000").rstrip("/"),
        internal_api_secret=os.getenv("INTERNAL_API_SECRET", "dev-internal-secret"),
        gemini_api_key=os.getenv("GEMINI_API_KEY") or None,
        gemini_model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"),
        gemini_system2_model=os.getenv("GEMINI_SYSTEM2_MODEL", "gemini-3.5-flash-lite"),
        gemini_system2_thinking_level=os.getenv(
            "GEMINI_SYSTEM2_THINKING_LEVEL", "ADAPTIVE"
        ).upper(),
        gemini_system2_timeout_seconds=float(
            os.getenv("GEMINI_SYSTEM2_TIMEOUT_SECONDS", "30.0")
        ),
        system2_max_neighbors=int(os.getenv("SYSTEM2_MAX_NEIGHBORS", "6")),
        system2_history_hours=int(os.getenv("SYSTEM2_HISTORY_HOURS", "72")),
        system1_latency_budget_ms=float(os.getenv("SYSTEM1_LATENCY_BUDGET_MS", "250.0")),
        sampling_lag_max_hours=float(os.getenv("SAMPLING_LAG_MAX_HOURS", "12.0")),
        baseline_established_min_samples=int(os.getenv("BASELINE_ESTABLISHED_MIN_SAMPLES", "24")),
        seasonal_bucket_min_samples=int(os.getenv("SEASONAL_BUCKET_MIN_SAMPLES", "12")),
        telemetry_freshness_multiplier=float(os.getenv("TELEMETRY_FRESHNESS_MULTIPLIER", "4.0")),
        http_timeout_seconds=float(os.getenv("HTTP_TIMEOUT_SECONDS", "5.0")),
    )
