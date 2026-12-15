"""Uygulama ayarları (ortam değişkenlerinden). Örnek: kök dizindeki .env.example."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    env: str = "development"
    database_url: str = "postgresql+psycopg://spor:spor@localhost:5432/spor"
    redis_url: str = "redis://localhost:6379/0"
    timezone: str = "Europe/Istanbul"

    # Admin paneli: basit token (tek kullanıcı). Üretimde uzun rastgele değer verin.
    admin_token: str = Field("degistir-beni", min_length=8)
    # API anahtarlarını veritabanında şifrelemek için (Fernet). `python -m app.core.security` üretir.
    secret_key: str = ""
    cors_origins: list[str] = ["http://localhost:3000"]

    # Veri kaynakları
    mackolik_enabled: bool = True
    football_data_enabled: bool = True
    weather_enabled: bool = True
    odds_api_key: str = ""            # opsiyonel (basketbol oranları)
    openweather_api_key: str = ""     # opsiyonel (Open-Meteo yeterli)
    archive_dir: Path = Path("data/raw")
    history_days: int = 400

    # Zamanlama (İstanbul saati)
    bulletin_hour: int = 6
    analysis_hour: int = 10
    settle_hour: int = 2


@lru_cache
def get_settings() -> Settings:
    return Settings()
