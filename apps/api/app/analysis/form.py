"""Form (son N maç, ev/deplasman ayrı) ve H2H özetleri. Futbol ve basketbol için ortak."""
from __future__ import annotations

from collections.abc import Sequence
from datetime import date

from .domain import akey, hkey


def _team_view(results: Sequence, team: str, before: date) -> list[dict]:
    rows = []
    for r in results:
        if r.date >= before or team not in (hkey(r), akey(r)):
            continue
        home = hkey(r) == team
        gf, ga = (r.home_score, r.away_score) if home else (r.away_score, r.home_score)
        rows.append({"date": r.date, "venue": "E" if home else "D", "opp": r.away if home else r.home,
                     "gf": gf, "ga": ga, "competition": r.competition,
                     "stats": r.stats, "home": home})
    rows.sort(key=lambda x: x["date"], reverse=True)
    return rows


def _summary(rows: list[dict], sport: str) -> dict | None:
    if not rows:
        return None
    n = len(rows)
    w = sum(r["gf"] > r["ga"] for r in rows)
    d = sum(r["gf"] == r["ga"] for r in rows)
    out = {
        "n": n, "W": w, "D": d, "L": n - w - d,
        "streak": "".join("G" if r["gf"] > r["ga"] else "B" if r["gf"] == r["ga"] else "M" for r in rows),
        "scored": round(sum(r["gf"] for r in rows) / n, 2),
        "conceded": round(sum(r["ga"] for r in rows) / n, 2),
        "last": [{"date": r["date"].isoformat(), "venue": r["venue"], "opp": r["opp"],
                  "score": f"{r['gf']}-{r['ga']}", "competition": r["competition"]} for r in rows[:5]],
    }
    if sport == "football":
        out["points_avg"] = round((3 * w + d) / n, 2)
        out["btts_pct"] = round(100 * sum(r["gf"] > 0 and r["ga"] > 0 for r in rows) / n)
        out["over25_pct"] = round(100 * sum(r["gf"] + r["ga"] > 2.5 for r in rows) / n)
        out["clean_sheet_pct"] = round(100 * sum(r["ga"] == 0 for r in rows) / n)
        for key, (hk, ak) in {"corners": ("HC", "AC"), "shots": ("HS", "AS"), "sot": ("HST", "AST")}.items():
            vals = [(r["stats"].get(hk if r["home"] else ak)) for r in rows if r["stats"]]
            vals = [v for v in vals if v is not None]
            if vals:
                out[key] = round(sum(vals) / len(vals), 2)
    return out


def team_form(results: Sequence, team: str, before: date, sport: str = "football", n: int = 10) -> dict | None:
    rows = _team_view(results, team, before)
    if not rows:
        return None
    return {
        "overall": _summary(rows[:n], sport),
        "home": _summary([r for r in rows if r["venue"] == "E"][:n], sport),
        "away": _summary([r for r in rows if r["venue"] == "D"][:n], sport),
    }


def head_to_head(results: Sequence, home: str, away: str, before: date, n: int = 10) -> list[dict]:
    rows = [r for r in results if r.date < before and {hkey(r), akey(r)} == {home, away}]
    rows.sort(key=lambda r: r.date, reverse=True)
    return [{"date": r.date.isoformat(), "home": r.home, "away": r.away,
             "score": f"{r.home_score}-{r.away_score}", "competition": r.competition} for r in rows[:n]]
