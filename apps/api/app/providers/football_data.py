"""football-data.co.uk: ~20 Avrupa liginin maç sonuçları + şut, isabetli şut, korner,
kart, hakem (yalnızca İngiltere) ve Avrupa bahis şirketlerinin oranları. Ücretsiz CSV.

Bu kaynak korner/kart/şut modellerinin girdisidir. Gol modeli tüm bülteni kapsayan
Maçkolik sonuçlarıyla kurulur; iki kaynak `pipeline.name_match` ile eşleştirilir.
"""
from __future__ import annotations

import csv
import io
from datetime import date, datetime

from ..analysis.domain import Result, Sport
from .base import HttpProvider

BASE = "https://www.football-data.co.uk/mmz4281/{season}/{code}.csv"

LEAGUES: dict[str, str] = {
    "T1": "Türkiye Süper Lig", "E0": "İngiltere Premier Lig", "E1": "İngiltere Championship",
    "E2": "İngiltere League One", "E3": "İngiltere League Two",
    "SP1": "İspanya La Liga", "SP2": "İspanya La Liga 2", "I1": "İtalya Serie A", "I2": "İtalya Serie B",
    "D1": "Almanya Bundesliga", "D2": "Almanya 2. Bundesliga", "F1": "Fransa Ligue 1", "F2": "Fransa Ligue 2",
    "N1": "Hollanda Eredivisie", "P1": "Portekiz Liga", "B1": "Belçika Pro League",
    "G1": "Yunanistan Süper Lig", "SC0": "İskoçya Premiership", "SC1": "İskoçya Championship",
}
STAT_COLS = ("HS", "AS", "HST", "AST", "HC", "AC", "HF", "AF", "HY", "AY", "HR", "AR")


def season_codes(today: date, n: int = 2) -> list[str]:
    y = today.year if today.month >= 7 else today.year - 1
    return [f"{(y - k) % 100:02d}{(y - k + 1) % 100:02d}" for k in range(n)]


def _num(x: str | None) -> float | None:
    try:
        return float(x) if x not in (None, "") else None
    except ValueError:
        return None


def _date(s: str) -> date | None:
    for fmt in ("%d/%m/%Y", "%d/%m/%y"):
        try:
            return datetime.strptime(s.strip(), fmt).date()
        except (ValueError, AttributeError):
            continue
    return None


def parse_csv(raw: bytes, code: str) -> list[Result]:
    text = None
    for enc in ("utf-8-sig", "latin-1"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if not text:
        return []
    out: list[Result] = []
    for row in csv.DictReader(io.StringIO(text)):
        row = {(k or "").strip(): v for k, v in row.items()}
        d = _date(row.get("Date", ""))
        hg, ag = _num(row.get("FTHG")), _num(row.get("FTAG"))
        if d is None or hg is None or ag is None or not row.get("HomeTeam") or not row.get("AwayTeam"):
            continue
        stats = {k: v for k in STAT_COLS if (v := _num(row.get(k))) is not None}
        # Kapanış öncesi Avrupa ortalama oranları (value testi için saklanır)
        for k in ("AvgH", "AvgD", "AvgA", "Avg>2.5", "Avg<2.5"):
            if (v := _num(row.get(k))) is not None:
                stats[f"odds_{k}"] = v
        out.append(Result(
            sport=Sport.football, date=d, competition=f"fd:{code}",
            home=row["HomeTeam"].strip(), away=row["AwayTeam"].strip(),
            home_score=int(hg), away_score=int(ag),
            ht_home=int(h) if (h := _num(row.get("HTHG"))) is not None else None,
            ht_away=int(a) if (a := _num(row.get("HTAG"))) is not None else None,
            stats=stats, referee=(row.get("Referee") or "").strip() or None,
        ))
    return out


class FootballDataProvider(HttpProvider):
    name = "football-data"
    min_interval = 1.5
    default_ttl = 6 * 3600

    def results(self, today: date, leagues: dict[str, str] | None = None, seasons: int = 2) -> list[Result]:
        out: list[Result] = []
        for code in (leagues or LEAGUES):
            for s in season_codes(today, seasons):
                raw = self.get(BASE.format(season=s, code=code))
                if raw:
                    out.extend(parse_csv(raw, code))
        return sorted(out, key=lambda r: r.date)
