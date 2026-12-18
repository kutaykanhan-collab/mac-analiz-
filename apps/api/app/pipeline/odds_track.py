"""Oran hareketi ve kapanış oranı değeri (CLV).

Günlük analiz günde 5 kez çalışır. Her çalıştırmada bültendeki maç öncesi oranların bir
anlık görüntüsü saklanır (yalnızca değiştiğinde): data/odds/YYYY-MM-DD.json

  {"mk:123": [["2026-12-18T09:17+03:00", {"1": 1.85, "X": 3.4, "2": 4.1, "U": 1.9, "O": 1.8}], ...]}

Bunlardan:
  * Oran hareketleri: maç öncesi en çok düşen/yükselen oranlar (ima edilen olasılık puanı olarak).
    Düşen oran genellikle o tarafa para girdiğini gösterir; model de aynı taraftaysa "piyasa onayı".
  * CLV: önerilen oran / maç başlamadan önceki son oran − 1. Uzun vadede kapanış oranını yenmek,
    tahminlerin piyasadan önce doğru bilgiyi yakaladığının en güvenilir göstergelerinden biridir.
"""
from __future__ import annotations

import json
from datetime import date, datetime
from pathlib import Path

from ..analysis.domain import Fixture, MatchAnalysis

KEYS = {("1X2", "1", None): "1", ("1X2", "X", None): "X", ("1X2", "2", None): "2",
        ("OU", "Alt", 2.5): "U", ("OU", "Üst", 2.5): "O"}
REV = {v: k for k, v in KEYS.items()}


def leg_key(market: str, selection: str, line: float | None) -> str | None:
    return KEYS.get((market, selection, line if market == "OU" else None))


def snapshot(fx: Fixture) -> dict[str, float]:
    out = {}
    for o in fx.odds:
        k = leg_key(o.market, o.selection, o.line)
        if k and o.price > 1:
            out[k] = round(o.price, 2)
    return out


def _path(root: Path, d: date) -> Path:
    return root / "odds" / f"{d.isoformat()}.json"


def load(root: Path, d: date) -> dict[str, list]:
    p = _path(root, d)
    return json.loads(p.read_text()) if p.exists() else {}


def record(root: Path, d: date, fixtures: list[Fixture], now: datetime) -> dict[str, list]:
    hist = load(root, d)
    t = now.isoformat(timespec="minutes")
    for fx in fixtures:
        if fx.kickoff <= now:
            continue
        snap = snapshot(fx)
        if not snap:
            continue
        rows = hist.setdefault(fx.external_id, [])
        if not rows or rows[-1][1] != snap:
            rows.append([t, snap])
    p = _path(root, d)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(hist, ensure_ascii=False, separators=(",", ":")))
    return hist


def closing(hist: dict[str, list], match_id: str, key: str, kickoff_iso: str) -> float | None:
    """Maç başlamadan önceki son görüntüdeki oran."""
    last = None
    for t, snap in hist.get(match_id, []):
        if t < kickoff_iso[:16] and key in snap:
            last = snap[key]
    return last


def opening(hist: dict[str, list], match_id: str, key: str) -> float | None:
    for _, snap in hist.get(match_id, []):
        if key in snap:
            return snap[key]
    return None


def history_points(hist: dict[str, list], match_id: str) -> list[dict]:
    """Maç sayfasındaki oran grafiği için (OddsPoint biçimi)."""
    out = []
    for t, snap in hist.get(match_id, []):
        for k, price in snap.items():
            m, s, line = REV[k]
            out.append({"market": m, "selection": s, "line": line, "price": price, "bookmaker": "iddaa",
                        "captured_at": t})
    return out


LABEL = {"1": "MS 1", "X": "MS X", "2": "MS 2", "U": "2.5 Alt", "O": "2.5 Üst"}


def moves(hist: dict[str, list], analyses: list[MatchAnalysis], min_pts: float = 0.03, top: int = 20) -> list[dict]:
    """Açılıştan bu yana ima edilen olasılığı en çok değişen oranlar."""
    by_id = {a.fixture.external_id: a for a in analyses}
    out = []
    for mid, rows in hist.items():
        a = by_id.get(mid)
        if a is None or len(rows) < 2:
            continue
        first, last = rows[0][1], rows[-1][1]
        best = None
        for k in first:
            if k not in last:
                continue
            ch = 1 / last[k] - 1 / first[k]
            if abs(ch) >= min_pts and (best is None or abs(ch) > abs(best[1])):
                best = (k, ch)
        if best is None:
            continue
        k, ch = best
        m, s, line = REV[k]
        model_p = next((x.p_model for x in a.markets if x.market == m and x.selection == s
                        and (m != "OU" or x.line == line)), None)
        agrees = None
        if model_p is not None:
            # Oran düştüyse (olasılık arttıysa) model açılış olasılığından yüksek mi görüyordu?
            agrees = (model_p > 1 / first[k]) if ch > 0 else (model_p < 1 / first[k])
        fx = a.fixture
        out.append({"match_id": mid, "home": fx.home, "away": fx.away, "competition": fx.competition_name or fx.competition,
                    "kickoff": fx.kickoff.isoformat(), "key": k, "label": LABEL[k].replace("MS 1", f"{fx.home} kazanır")
                    .replace("MS 2", f"{fx.away} kazanır").replace("MS X", "Beraberlik"),
                    "open": first[k], "now": last[k], "change_pts": round(ch, 4), "model_p": model_p,
                    "model_agrees": agrees, "snapshots": len(rows)})
    out.sort(key=lambda x: -abs(x["change_pts"]))
    return out[:top]
