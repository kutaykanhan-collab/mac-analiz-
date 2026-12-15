"""Kupon sonuçlandırma: her ayağın sonucu maç skorundan (ve varsa istatistiklerden) hesaplanır."""
from __future__ import annotations

from enum import StrEnum

from ..analysis.domain import Result


class Outcome(StrEnum):
    won = "won"
    lost = "lost"
    void = "void"        # iade (ör. beraberlikte iade)
    pending = "pending"  # sonuç ya da gerekli istatistik yok


def _ou(value: float, sel: str, line: float) -> Outcome:
    if value == line:
        return Outcome.void
    over = value > line
    return Outcome.won if (over if sel == "Üst" else not over) else Outcome.lost


STAT_TOTAL = {"CORNERS_OU": ("HC", "AC"), "SHOTS_OU": ("HS", "AS"), "SOT_OU": ("HST", "AST")}


def settle_leg(market: str, selection: str, line: float | None, r: Result | None) -> Outcome:
    if r is None:
        return Outcome.pending
    h, a = r.home_score, r.away_score
    if market in ("1X2", "ML"):
        res = "1" if h > a else "2" if h < a else "X"
        return Outcome.won if res == selection else Outcome.lost
    if market == "DC":
        res = "1" if h > a else "2" if h < a else "X"
        return Outcome.won if res in selection else Outcome.lost
    if market == "DNB":
        if h == a:
            return Outcome.void
        return Outcome.won if (h > a) == (selection == "1") else Outcome.lost
    if market in ("OU", "TOTAL"):
        return _ou(h + a, selection, line or 0)
    if market == "HOME_OU":
        return _ou(h, selection, line or 0)
    if market == "AWAY_OU":
        return _ou(a, selection, line or 0)
    if market == "BTTS":
        both = h > 0 and a > 0
        return Outcome.won if both == (selection == "Var") else Outcome.lost
    if market == "SPREAD":
        diff = (h - a) + (line or 0)  # ev sahibine uygulanan handikap
        if diff == 0:
            return Outcome.void
        return Outcome.won if (diff > 0) == (selection == "1") else Outcome.lost
    if market == "EH":
        diff = (h - a) + (line or 0)
        res = "1" if diff > 0 else "2" if diff < 0 else "X"
        return Outcome.won if res == selection else Outcome.lost
    if market in ("HT_OU", "HT_1X2"):
        if r.ht_home is None or r.ht_away is None:
            return Outcome.pending
        if market == "HT_OU":
            return _ou(r.ht_home + r.ht_away, selection, line or 0)
        res = "1" if r.ht_home > r.ht_away else "2" if r.ht_home < r.ht_away else "X"
        return Outcome.won if res == selection else Outcome.lost
    if market == "CS":
        return Outcome.won if f"{h}-{a}" == selection else Outcome.lost
    if market in STAT_TOTAL:
        k1, k2 = STAT_TOTAL[market]
        if k1 not in r.stats or k2 not in r.stats:
            return Outcome.pending
        return _ou(r.stats[k1] + r.stats[k2], selection, line or 0)
    if market == "CARDS_OU":
        if "HY" not in r.stats or "AY" not in r.stats:
            return Outcome.pending
        tot = r.stats["HY"] + r.stats["AY"] + r.stats.get("HR", 0) + r.stats.get("AR", 0)
        return _ou(tot, selection, line or 0)
    return Outcome.pending


def settle_coupon(leg_outcomes: list[Outcome], leg_odds: list[float]) -> tuple[Outcome, float]:
    """Kupon sonucu ve gerçekleşen toplam oran (iade ayaklar 1.00 sayılır)."""
    if any(o == Outcome.lost for o in leg_outcomes):
        return Outcome.lost, 0.0
    if any(o == Outcome.pending for o in leg_outcomes):
        return Outcome.pending, 0.0
    tot = 1.0
    for o, od in zip(leg_outcomes, leg_odds, strict=False):
        if o == Outcome.won:
            tot *= od
    if all(o == Outcome.void for o in leg_outcomes):
        return Outcome.void, 1.0
    return Outcome.won, round(tot, 3)
