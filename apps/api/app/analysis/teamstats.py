"""Takım istatistik profili: son maçlardaki gol, korner, kart, şut ve şut temelli xG ortalamaları.

Gol verisi bültendeki bütün liglerden (Maçkolik sonuçları), korner/kart/şut verisi yalnızca
football-data'nın kapsadığı liglerden gelir. Kupon motoru bu profilleri "form sinyali" olarak
kullanır: bir seçimin arkasında kaç somut istatistiğin durduğu güç göstergesini belirler.

xG: Ücretsiz kaynaklarda maç bazında xG yok; şut sayısından tahmin edilir (şut başına ≈ 0.108 xG,
1.100 maçlık FotMob arşivinde ölçüldü). Bu yüzden arayüzde "şut temelli xG" diye geçer.
"""
from __future__ import annotations

from collections.abc import Sequence
from datetime import date

from pydantic import BaseModel

from .domain import akey, hkey

XG_PER_SHOT = 0.108


class SideStats(BaseModel):
    n: int = 0
    goals_for: float | None = None
    goals_against: float | None = None
    total_goals: float | None = None
    over15_pct: float | None = None
    over25_pct: float | None = None
    over35_pct: float | None = None
    btts_pct: float | None = None
    scored_pct: float | None = None       # gol attığı maç oranı
    conceded_pct: float | None = None     # gol yediği maç oranı
    win_pct: float | None = None
    points: float | None = None
    ht_goals: float | None = None         # ilk yarı toplam gol ortalaması
    # football-data (varsa)
    n_stats: int = 0
    corners_for: float | None = None
    corners_against: float | None = None
    cards_for: float | None = None
    cards_against: float | None = None
    shots_for: float | None = None
    shots_against: float | None = None
    sot_for: float | None = None
    sot_against: float | None = None
    xg_for: float | None = None
    xga: float | None = None


class TeamProfile(BaseModel):
    team: str
    overall: SideStats
    venue: SideStats      # bu maçtaki konumuna göre: ev sahibiyse iç saha, değilse deplasman maçları


def _avg(xs: list[float]) -> float | None:
    return round(sum(xs) / len(xs), 2) if xs else None


def _pct(xs: list[bool]) -> float | None:
    return round(sum(xs) / len(xs), 3) if xs else None


def _side(rows: list[tuple], stat_rows: list[tuple]) -> SideStats:
    """rows: (gf, ga, ht_total|None); stat_rows: (stats dict, is_home)."""
    s = SideStats(n=len(rows))
    if rows:
        gf = [r[0] for r in rows]
        ga = [r[1] for r in rows]
        tot = [a + b for a, b in zip(gf, ga, strict=True)]
        s.goals_for, s.goals_against, s.total_goals = _avg(gf), _avg(ga), _avg(tot)
        s.over15_pct = _pct([t > 1.5 for t in tot])
        s.over25_pct = _pct([t > 2.5 for t in tot])
        s.over35_pct = _pct([t > 3.5 for t in tot])
        s.btts_pct = _pct([a > 0 and b > 0 for a, b in zip(gf, ga, strict=True)])
        s.scored_pct = _pct([a > 0 for a in gf])
        s.conceded_pct = _pct([b > 0 for b in ga])
        s.win_pct = _pct([a > b for a, b in zip(gf, ga, strict=True)])
        s.points = _avg([3 if a > b else 1 if a == b else 0 for a, b in zip(gf, ga, strict=True)])
        ht = [r[2] for r in rows if r[2] is not None]
        s.ht_goals = _avg(ht)
    if stat_rows:
        def pick(k_home: str, k_away: str, own: bool) -> list[float]:
            out = []
            for st, is_home in stat_rows:
                key = (k_home if is_home else k_away) if own else (k_away if is_home else k_home)
                if key in st:
                    out.append(float(st[key]))
            return out

        def cards(own: bool) -> list[float]:
            out = []
            for st, is_home in stat_rows:
                y, r = ("HY", "HR") if is_home == own else ("AY", "AR")
                if y in st:
                    out.append(float(st[y]) + float(st.get(r, 0)))
            return out

        s.n_stats = len(stat_rows)
        s.corners_for, s.corners_against = _avg(pick("HC", "AC", True)), _avg(pick("HC", "AC", False))
        s.cards_for, s.cards_against = _avg(cards(True)), _avg(cards(False))
        s.shots_for, s.shots_against = _avg(pick("HS", "AS", True)), _avg(pick("HS", "AS", False))
        s.sot_for, s.sot_against = _avg(pick("HST", "AST", True)), _avg(pick("HST", "AST", False))
        s.xg_for = round(s.shots_for * XG_PER_SHOT, 2) if s.shots_for is not None else None
        s.xga = round(s.shots_against * XG_PER_SHOT, 2) if s.shots_against is not None else None
    return s


class ProfileBuilder:
    """Gün başında bir kez kurulur; takım başına son maçları hızlı bulmak için indeksler."""

    def __init__(self, results: Sequence, detailed: Sequence, name_map: dict[str, str], before: date, n: int = 10):
        self.n = n
        self.by_team: dict[str, list] = {}
        for r in sorted((r for r in results if r.date < before), key=lambda r: r.date, reverse=True):
            for k in (hkey(r), akey(r)):
                self.by_team.setdefault(k, []).append(r)
        self.by_name: dict[str, list] = {}
        for r in sorted((r for r in detailed if r.date < before and r.stats), key=lambda r: r.date, reverse=True):
            for k in (r.home, r.away):
                self.by_name.setdefault(k, []).append(r)
        self.name_map = name_map

    def profile(self, team_key: str, team_name: str, is_home: bool) -> TeamProfile | None:
        rs = self.by_team.get(team_key, [])
        if not rs:
            return None

        def rows(lst):
            out = []
            for r in lst:
                home = hkey(r) == team_key
                gf, ga = (r.home_score, r.away_score) if home else (r.away_score, r.home_score)
                ht = (r.ht_home + r.ht_away) if r.ht_home is not None and r.ht_away is not None else None
                out.append((gf, ga, ht))
            return out

        venue = [r for r in rs if (hkey(r) == team_key) == is_home]
        fd_name = self.name_map.get(team_key)
        st = self.by_name.get(fd_name, []) if fd_name else []
        st_rows = [(r.stats, r.home == fd_name) for r in st]
        st_venue = [(r.stats, r.home == fd_name) for r in st if (r.home == fd_name) == is_home]
        return TeamProfile(
            team=team_name,
            overall=_side(rows(rs[: self.n]), st_rows[: self.n]),
            venue=_side(rows(venue[: self.n]), st_venue[: self.n]),
        )
