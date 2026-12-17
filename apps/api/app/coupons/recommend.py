"""Maç sayfası için öneriler: bu maçta form ve istatistiklere göre en mantıklı seçenekler + kısa maç notları.

"En mantıklı" = istatistik desteği güçlü (güç ≥3), olasılığı makul (≥%45) ve oranı oynamaya değer
(≥1.45; 1.10 gibi oranlar önerilmez). Sıralama: güç, olasılık ve oran birlikte.
Öneriler farklı market türlerinden seçilir (ör. biri maç sonucu, biri gol, biri korner).
"""
from __future__ import annotations

import math

from ..analysis.domain import MatchAnalysis
from ..analysis.teamstats import SideStats
from .engine import _match_margin, _to_leg
from .picks import Pick, picks_for

MIN_ODDS = 1.45


def _score(p: Pick) -> float:
    return p.strength + 2.0 * math.log(max(p.p, 1e-6)) + 1.2 * math.log(p.odds) + (0.3 if not p.odds_estimated else 0)


def recommendations(a: MatchAnalysis, n: int = 3) -> list[dict]:
    picks = [p for p in picks_for(a, margin=_match_margin(a))
             if p.odds >= MIN_ODDS and p.strength >= 3 and p.p >= 0.45]
    picks.sort(key=_score, reverse=True)
    out, fams = [], set()
    for p in picks:
        if p.family in fams:
            continue
        fams.add(p.family)
        leg = _to_leg(a, p)
        out.append({"label": leg.label, "market": p.market, "selection": p.selection, "line": p.line,
                    "family": p.family, "odds": p.odds, "odds_estimated": p.odds_estimated, "p": round(p.p, 4),
                    "fair_odds": round(1 / max(p.p, 1e-6), 2), "strength": p.strength,
                    "reasons": p.reasons[:4], "against": p.against[:2]})
        if len(out) >= n:
            break
    return out


def _form_word(s: SideStats | None) -> str | None:
    if s is None or s.points is None:
        return None
    return "çok iyi" if s.points >= 2.2 else "iyi" if s.points >= 1.7 else "orta" if s.points >= 1.1 else "kötü"


def insights(a: MatchAnalysis) -> list[str]:
    """Maç öncesi en dikkat çekici 4-6 bilgi, düz cümleler."""
    prof = a.profiles or {}
    if not prof:
        return []
    h = SideStats.model_validate(prof["home"]["venue"])
    w = SideStats.model_validate(prof["away"]["venue"])
    ho = SideStats.model_validate(prof["home"]["overall"])
    wo = SideStats.model_validate(prof["away"]["overall"])
    home, away = a.fixture.home, a.fixture.away
    out: list[str] = []
    for name, s, where in ((home, h, "iç sahada"), (away, w, "deplasmanda")):
        if s.n >= 4 and s.win_pct is not None:
            wins = round(s.win_pct * s.n)
            out.append(f"{name} {where} son {s.n} maçta {wins} galibiyet aldı; maç başı {s.goals_for:.1f} gol atıp "
                       f"{s.goals_against:.1f} gol yedi.")
    for name, s in ((home, ho), (away, wo)):
        fw = _form_word(s)
        if fw and s.n >= 5:
            out.append(f"{name} genel formu {fw}: son {s.n} maçta maç başı {s.points:.1f} puan.")
    if h.over25_pct is not None and w.over25_pct is not None:
        avg = (h.over25_pct + w.over25_pct) / 2
        if avg >= 0.6:
            out.append(f"İki takımın maçları bol gollü: 2.5 Üst oranı {home} {round(h.over25_pct * 100)}%, "
                       f"{away} {round(w.over25_pct * 100)}%.")
        elif avg <= 0.4:
            out.append(f"İki takımın maçları az gollü: 2.5 Alt oranı {home} {round((1 - h.over25_pct) * 100)}%, "
                       f"{away} {round((1 - w.over25_pct) * 100)}%.")
    if h.corners_for is not None and w.corners_for is not None:
        out.append(f"Korner ortalaması: {home} iç sahada {h.corners_for:.1f}, {away} deplasmanda {w.corners_for:.1f} kullanıyor.")
    if h.cards_for is not None and w.cards_for is not None and h.cards_for + w.cards_for >= 4.5:
        out.append(f"Sert geçmesi muhtemel: iki takım maç başı toplam {h.cards_for + w.cards_for:.1f} kart görüyor.")
    if any(f.name == "Derbi" for f in a.factors):
        out.append("Derbi maçı: tempo ve kart sayısı normalden farklı olabilir.")
    return out[:6]
