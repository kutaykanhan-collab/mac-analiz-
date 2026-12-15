"""Hava durumu: Open-Meteo (ücretsiz, anahtarsız). OPENWEATHER_API_KEY verilirse
OpenWeatherMap da kullanılabilir. Stadyum koordinatı bilinmiyorsa Open-Meteo'nun
ücretsiz geocoding servisiyle ev sahibi takımın şehri aranır (en iyi çaba)."""
from __future__ import annotations

import json
import re
from datetime import UTC, datetime

from ..analysis.domain import Weather
from .base import HttpProvider

FORECAST = "https://api.open-meteo.com/v1/forecast"
GEOCODE = "https://geocoding-api.open-meteo.com/v1/search"
_STRIP = re.compile(r"\b(fc|fk|sk|cf|ac|as|sc|afc|spor|kulübü|belediyespor|bld\.?|1\.|u19|u21|u23|\(k\))\b", re.I)


class OpenMeteoProvider(HttpProvider):
    name = "open-meteo"
    min_interval = 0.5
    default_ttl = 3 * 3600

    def geocode(self, query: str, country: str | None = None) -> tuple[float, float] | None:
        q = _STRIP.sub(" ", query).strip()
        if len(q) < 3:
            return None
        raw = self.get(GEOCODE, params={"name": q, "count": 1, "language": "tr"}, ttl=30 * 86400)
        if not raw:
            return None
        res = json.loads(raw).get("results") or []
        if not res:
            return None
        return float(res[0]["latitude"]), float(res[0]["longitude"])

    def at(self, lat: float, lon: float, when: datetime) -> Weather | None:
        raw = self.get(FORECAST, params={
            "latitude": round(lat, 3), "longitude": round(lon, 3),
            "hourly": "temperature_2m,precipitation,snowfall,wind_speed_10m,weather_code",
            "timezone": "UTC", "forecast_days": 7,
        })
        if not raw:
            return None
        return pick_hour(json.loads(raw), when)


def pick_hour(data: dict, when: datetime) -> Weather | None:
    h = data.get("hourly") or {}
    times = h.get("time") or []
    if not times:
        return None
    target = when.astimezone(UTC).replace(tzinfo=None) if when.tzinfo else when
    best, bd = None, None
    for i, t in enumerate(times):
        dt = datetime.fromisoformat(t)
        d = abs((dt - target).total_seconds())
        if bd is None or d < bd:
            best, bd = i, d
    if best is None or bd > 3 * 3600:
        return None
    # Maç süresi (~2 saat) boyunca toplam yağış
    rng = range(best, min(best + 2, len(times)))
    def g(k):
        return h.get(k) or [0] * len(times)
    return Weather(
        temp_c=g("temperature_2m")[best],
        precip_mm=float(sum(g("precipitation")[i] or 0 for i in rng)),
        snow_cm=float(sum(g("snowfall")[i] or 0 for i in rng)),
        wind_kmh=float(max(g("wind_speed_10m")[i] or 0 for i in rng)),
        description=f"WMO {g('weather_code')[best]}",
    )
