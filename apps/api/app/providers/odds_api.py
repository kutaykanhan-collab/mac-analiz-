"""The Odds API (the-odds-api.com): ücretsiz anahtarla aylık sınırlı istek.

Basketbolda Maçkolik bülteni oran vermez; anahtar girilirse NBA ve EuroLeague maç
sonucu, handikap ve toplam sayı oranları buradan alınır. Futbolda iddaa oranları
zaten bültende olduğundan kullanılmaz (kotayı korumak için).
"""
from __future__ import annotations

import json
from datetime import datetime

from ..analysis.domain import Odds
from .base import HttpProvider

BASE = "https://api.the-odds-api.com/v4/sports/{sport}/odds"
SPORTS = {"basketball_nba": "NBA", "basketball_euroleague": "EuroLeague"}


class OddsApiProvider(HttpProvider):
    name = "the-odds-api"
    min_interval = 1.0
    default_ttl = 2 * 3600
    daily_quota = 15  # ücretsiz planı ay boyunca yaymak için

    def __init__(self, api_key: str, **kw) -> None:
        super().__init__(**kw)
        self.api_key = api_key

    def events(self, sport: str) -> list[dict]:
        raw = self.get(BASE.format(sport=sport), params={
            "apiKey": self.api_key, "regions": "eu", "markets": "h2h,spreads,totals", "oddsFormat": "decimal"})
        return json.loads(raw) if raw else []


def to_odds(event: dict) -> tuple[str, str, datetime, list[Odds]]:
    """Bir etkinliği (ev, dep, başlama, oranlar) olarak döndürür; şirketlerin ortalaması alınır."""
    home, away = event["home_team"], event["away_team"]
    acc: dict[tuple[str, str, float | None], list[float]] = {}
    for bm in event.get("bookmakers", []):
        for mk in bm.get("markets", []):
            for o in mk.get("outcomes", []):
                if mk["key"] == "h2h":
                    key = ("ML", "1" if o["name"] == home else "2", None)
                elif mk["key"] == "spreads" and o["name"] == home:
                    key = ("SPREAD", "1", float(o["point"]))
                elif mk["key"] == "spreads":
                    key = ("SPREAD", "2", -float(o["point"]))
                elif mk["key"] == "totals":
                    key = ("TOTAL", "Üst" if o["name"] == "Over" else "Alt", float(o["point"]))
                else:
                    continue
                acc.setdefault(key, []).append(float(o["price"]))
    odds = [Odds(market=k[0], selection=k[1], line=k[2], price=round(sum(v) / len(v), 3), bookmaker="avg-eu")
            for k, v in acc.items() if v]
    return home, away, datetime.fromisoformat(event["commence_time"].replace("Z", "+00:00")), odds
