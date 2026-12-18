"""Takım sayfaları ve lig eğilimleri (statik site için).

Takım: son 15 maç (skor, ilk yarı, rakip), genel/iç saha/deplasman özetleri, gol eğilimleri
(1.5/2.5 Üst, KG, gol yememe, gol atamama, ilk yarı golleri) ve takım profili (korner, kart, şut).
Lig: son 150 günün sonuçlarından gol ortalaması, Alt/Üst ve KG yüzdeleri, ev/beraberlik/deplasman
oranları, ilk yarı gol ortalaması ve bu sonuçlardan hesaplanan puan durumu.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from ..analysis.domain import MatchAnalysis, Result, akey, hkey
from ..analysis.form import _summary, _team_view


def _pct(xs: list[bool]) -> int | None:
    return round(100 * sum(xs) / len(xs)) if xs else None


def team_page(results: list[Result], key: str, name: str, before: date, profile: dict | None,
              upcoming: dict | None, comp_names: dict[str, str]) -> dict | None:
    rows = _team_view(results, key, before)
    if len(rows) < 3:
        return None
    by_id = {}
    for r in results:
        if key in (hkey(r), akey(r)) and r.date < before:
            by_id[(r.date, r.home, r.away)] = r
    last = []
    for x in rows[:15]:
        r = by_id.get((x["date"], x["opp"] if x["venue"] == "D" else name, name if x["venue"] == "D" else x["opp"]))
        ht = None
        if r is not None and r.ht_home is not None and r.ht_away is not None:
            ht = f"{r.ht_home}-{r.ht_away}" if x["venue"] == "E" else f"{r.ht_away}-{r.ht_home}"
        last.append({"date": x["date"].isoformat(), "venue": x["venue"], "opp": x["opp"], "gf": x["gf"], "ga": x["ga"],
                     "ht": ht, "res": "G" if x["gf"] > x["ga"] else "B" if x["gf"] == x["ga"] else "M",
                     "competition": comp_names.get(x["competition"], "")})
    r10 = rows[:10]
    ht_goals = []
    for x in last[:10]:
        if x["ht"]:
            a, b = x["ht"].split("-")
            ht_goals.append(int(a) + int(b))
    trends = {
        "over15": _pct([x["gf"] + x["ga"] > 1.5 for x in r10]),
        "over25": _pct([x["gf"] + x["ga"] > 2.5 for x in r10]),
        "over35": _pct([x["gf"] + x["ga"] > 3.5 for x in r10]),
        "btts": _pct([x["gf"] > 0 and x["ga"] > 0 for x in r10]),
        "clean_sheet": _pct([x["ga"] == 0 for x in r10]),
        "failed_to_score": _pct([x["gf"] == 0 for x in r10]),
        "ht_goals_avg": round(sum(ht_goals) / len(ht_goals), 2) if ht_goals else None,
        "n": len(r10),
    }
    return {
        "id": key, "name": name, "upcoming": upcoming, "last": last, "trends": trends, "profile": profile,
        "overall": _summary(rows[:10], "football"),
        "home": _summary([x for x in rows if x["venue"] == "E"][:10], "football"),
        "away": _summary([x for x in rows if x["venue"] == "D"][:10], "football"),
    }


def league_trends(results: list[Result], comp: str, name: str, today: date, days: int = 150) -> dict | None:
    rs = [r for r in results if r.competition == comp and today - timedelta(days=days) <= r.date < today]
    if len(rs) < 8:
        return None
    n = len(rs)
    goals = [r.home_score + r.away_score for r in rs]
    ht = [r.ht_home + r.ht_away for r in rs if r.ht_home is not None and r.ht_away is not None]
    table: dict[str, dict] = defaultdict(lambda: {"p": 0, "w": 0, "d": 0, "l": 0, "gf": 0, "ga": 0, "pts": 0})
    names: dict[str, str] = {}
    for r in rs:
        for k, nm, gf, ga in ((hkey(r), r.home, r.home_score, r.away_score), (akey(r), r.away, r.away_score, r.home_score)):
            names[k] = nm
            t = table[k]
            t["p"] += 1
            t["gf"] += gf
            t["ga"] += ga
            if gf > ga:
                t["w"] += 1
                t["pts"] += 3
            elif gf == ga:
                t["d"] += 1
                t["pts"] += 1
            else:
                t["l"] += 1
    rows = sorted(({"id": k, "name": names[k], **v} for k, v in table.items()),
                  key=lambda x: (-x["pts"], -(x["gf"] - x["ga"]), -x["gf"]))
    return {
        "key": comp, "name": name, "n": n, "since": (today - timedelta(days=days)).isoformat(),
        "avg_goals": round(sum(goals) / n, 2),
        "over15": _pct([g > 1.5 for g in goals]), "over25": _pct([g > 2.5 for g in goals]),
        "over35": _pct([g > 3.5 for g in goals]),
        "btts": _pct([r.home_score > 0 and r.away_score > 0 for r in rs]),
        "home_win": _pct([r.home_score > r.away_score for r in rs]),
        "draw": _pct([r.home_score == r.away_score for r in rs]),
        "away_win": _pct([r.home_score < r.away_score for r in rs]),
        "ht_goals_avg": round(sum(ht) / len(ht), 2) if ht else None,
        "table": rows[:24],
    }


def build_teams_and_leagues(results: list[Result], analyses: list[MatchAnalysis], today: date) -> tuple[dict, list]:
    fb = [r for r in results if r.sport.value == "football"]
    comp_names = {a.fixture.competition: a.fixture.competition_name or a.fixture.competition for a in analyses}
    teams: dict[str, dict] = {}
    for a in analyses:
        fx = a.fixture
        if fx.sport.value != "football" or a.data_quality == "none":
            continue
        for side, key, name in (("home", hkey(fx), fx.home), ("away", akey(fx), fx.away)):
            prof = (a.profiles or {}).get(side)
            up = {"match_id": fx.external_id, "home": fx.home, "away": fx.away, "kickoff": fx.kickoff.isoformat(),
                  "competition": comp_names.get(fx.competition)}
            t = team_page(fb, key, name, today, prof, up, comp_names)
            if t:
                t["competition_key"] = fx.competition
                teams[key] = t
    leagues = []
    for comp, nm in comp_names.items():
        lt = league_trends(fb, comp, nm, today)
        if lt:
            lt["today"] = sum(1 for a in analyses if a.fixture.competition == comp)
            leagues.append(lt)
    leagues.sort(key=lambda x: (-x["today"], x["name"]))
    return teams, leagues
