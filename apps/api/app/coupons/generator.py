"""Günlük kupon üretici.

1. Her maç analizinden aday seçimler (ayaklar) çıkarılır.
2. Her strateji için filtre uygulanır; beam search ile en iyi kombinasyon bulunur.
   - Aynı maçtan tek ayak (ayaklar arası korelasyonu önler; tutma olasılığı
     bağımsızlık varsayımıyla çarpım olarak hesaplanabilsin diye).
   - Bir ligden en fazla N ayak.
3. Toplam oran, tahmini tutma olasılığı, beklenen değer, Kelly stake ve gerekçe yazılır.

Oranı olmayan marketlerde (korner, kart, basketbol) 'tahmini oran' kullanılır:
adil oran, aynı maçtaki iddaa marjı (yoksa %8) kadar düşürülür. Bu kuponlar
`odds_estimated=True` ile işaretlenir; arayüzde 'oranı kontrol et' uyarısı çıkar.
"""
from __future__ import annotations

import math
from collections import Counter
from datetime import date, datetime

from pydantic import BaseModel, Field

from ..analysis.domain import MatchAnalysis
from ..analysis.params import CouponParams
from ..analysis.value import kelly, overround
from .strategies import STRATEGIES, Strategy

DEFAULT_MARGIN = 0.08

MARKET_LABEL = {
    "1X2": "Maç Sonucu", "DC": "Çifte Şans", "OU": "Alt/Üst", "BTTS": "Karşılıklı Gol", "DNB": "Beraberlikte İade",
    "HT_OU": "İY Alt/Üst", "ML": "Maç Sonucu", "SPREAD": "Handikap", "TOTAL": "Toplam Sayı",
    "CORNERS_OU": "Korner Alt/Üst", "EH": "Handikap", "CARDS_OU": "Kart Alt/Üst", "SHOTS_OU": "Şut Alt/Üst",
    "SOT_OU": "İsabetli Şut Alt/Üst",
}


class Leg(BaseModel):
    fixture_id: str
    sport: str
    competition: str
    competition_name: str | None = None
    kickoff: datetime
    home: str
    away: str
    market: str
    selection: str
    line: float | None = None
    odds: float
    odds_estimated: bool
    fair_odds: float
    p: float
    p_market: float | None = None
    edge: float
    data_quality: str
    strength: int | None = None        # 1-5 güç göstergesi (form + istatistik)
    family: str | None = None          # result, goals, btts, corners, cards, shots, first_half, handicap
    reasons: list[str] = Field(default_factory=list)

    @property
    def lift(self) -> float | None:
        return None if self.p_market is None else self.p - self.p_market

    @property
    def label(self) -> str:
        sel = self.selection
        if self.market in ("1X2", "ML"):
            sel = {"1": f"{self.home} kazanır", "X": "Beraberlik", "2": f"{self.away} kazanır"}[sel]
        elif self.market == "DC":
            sel = {"1X": f"{self.home} kaybetmez", "X2": f"{self.away} kaybetmez", "12": "Beraberlik olmaz"}[sel]
        elif self.market == "EH":
            side = self.home if sel == "1" else self.away if sel == "2" else "Beraberlik"
            sel = f"{side} {self.line:+g}" if sel != "X" else f"Handikaplı beraberlik ({self.line:+g})"
        elif self.market == "SPREAD":
            side = self.home if sel == "1" else self.away
            ln = self.line if sel == "1" else -(self.line or 0)
            sel = f"{side} {ln:+g}"
        elif self.line is not None:
            sel = f"{self.line:g} {sel}"
        return f"{MARKET_LABEL.get(self.market, self.market)}: {sel}"


class Coupon(BaseModel):
    date: date
    strategy: str
    name: str
    risk: str
    legs: list[Leg]
    total_odds: float
    p_hit: float
    expected_value: float
    stake_pct: float
    odds_estimated: bool
    rationale: list[str] = Field(default_factory=list)
    model_version: str = ""
    kind: str = "normal"               # normal | mac_kombi | tekli
    strength: float | None = None      # ayakların ortalama güç göstergesi
    same_match: bool = False           # aynı maçtan birden fazla seçim içeriyor


def _match_margin(a: MatchAnalysis) -> float:
    ps = [o.price for o in a.fixture.odds if o.market == "1X2"]
    if len(ps) == 3:
        return max(min(overround(ps) / 3 * 2, 0.2), 0.03)  # tek seçim marjı ~ toplam marjın 2/3'ü
    return DEFAULT_MARGIN


def candidates(analyses: list[MatchAnalysis], p: CouponParams, now: datetime | None = None) -> list[Leg]:
    out: list[Leg] = []
    for a in analyses:
        if a.data_quality == "none":
            continue
        fx = a.fixture
        if now and fx.kickoff <= now:
            continue
        margin = _match_margin(a)
        for m in a.markets:
            if m.market == "CS":
                continue
            if m.p_final < p.min_leg_prob:
                continue
            if m.has_odds and m.odds:
                odds, est = m.odds, False
            else:
                odds, est = round(m.fair_odds / (1 + margin), 2), True
            if odds < p.min_odds:
                continue
            out.append(Leg(fixture_id=fx.external_id, sport=fx.sport.value, competition=fx.competition,
                           competition_name=fx.competition_name, kickoff=fx.kickoff, home=fx.home, away=fx.away,
                           market=m.market, selection=m.selection, line=m.line, odds=odds, odds_estimated=est,
                           fair_odds=m.fair_odds, p=m.p_final, p_market=m.p_market, edge=round(m.p_final * odds - 1, 4),
                           data_quality=a.data_quality))
    return out


def _filter(legs: list[Leg], s: Strategy) -> list[Leg]:
    out = []
    for l in legs:
        if s.sports and l.sport not in s.sports:
            continue
        if s.markets and l.market not in s.markets:
            continue
        if s.real_odds_only and l.odds_estimated:
            continue
        if l.p < s.leg_p_min or not (s.leg_odds_min <= l.odds <= s.leg_odds_max):
            continue
        if s.min_edge is not None and not l.odds_estimated and l.edge < s.min_edge:
            continue
        if s.min_lift is not None and (l.lift is None or l.lift < s.min_lift):
            if not (l.lift is None and l.odds_estimated):
                continue
        if l.odds_estimated and l.market in ("TOTAL", "SPREAD", "TEAM_HOME_TOTAL", "TEAM_AWAY_TOTAL"):
            continue  # gerçek çizgi bilinmeden toplam/handikap önerilmez (bayi çizgisi farklı olabilir)
        if l.data_quality == "odds_only":
            continue  # yalnızca piyasadan türetilmiş olasılık: modelin katkısı yok, kupona alınmaz
        out.append(l)
    return out


def _score(legs: tuple[Leg, ...], lam: float) -> float:
    return sum(math.log(l.p) + lam * math.log(l.odds) for l in legs)


def best_combination(legs: list[Leg], s: Strategy, p: CouponParams,
                     used_penalty: Counter | None = None) -> tuple[Leg, ...] | None:
    """Beam search. Arama, farklı oran ağırlıklarıyla tekrarlanır: yalnızca olasılığa göre
    sıralanan bir beam düşük oranlı ayaklarla dolup hedef oran aralığına ulaşamayabilir.
    Bulunan adaylar her zaman stratejinin kendi amaç fonksiyonuyla karşılaştırılır."""
    lam = s.objective_odds_weight
    used_penalty = used_penalty or Counter()
    best: tuple[float, tuple[Leg, ...]] | None = None
    for rank_lam in sorted({lam, (lam + 1) / 2, 1.0, 1.5}):
        found = _beam(legs, s, p, used_penalty, rank_lam)
        for legs_c in found:
            real = _score(legs_c, lam) - 0.15 * sum(used_penalty[l.fixture_id] for l in legs_c)
            if best is None or real > best[0]:
                best = (real, legs_c)
        if best is not None and rank_lam >= lam:
            break  # stratejinin kendi ağırlığıyla (ya da en yakın genişletmeyle) çözüm bulundu
    return best[1] if best else None


def _beam(legs: list[Leg], s: Strategy, p: CouponParams, used_penalty: Counter, rank_lam: float) -> list[tuple[Leg, ...]]:
    def leg_score(l: Leg) -> float:
        return math.log(l.p) + rank_lam * math.log(l.odds) - 0.15 * used_penalty[l.fixture_id]

    # Her maçtan en iyi birkaç ayak; ardından en iyi adaylar
    per_fx: dict[str, list[Leg]] = {}
    for l in sorted(legs, key=leg_score, reverse=True):
        per_fx.setdefault(l.fixture_id, [])
        if len(per_fx[l.fixture_id]) < 3:
            per_fx[l.fixture_id].append(l)
    pool = sorted((l for v in per_fx.values() for l in v), key=leg_score, reverse=True)[:120]

    beam: list[tuple[float, tuple[int, ...]]] = [(0.0, ())]
    found: list[tuple[Leg, ...]] = []
    for _ in range(s.legs_max):
        nxt: list[tuple[float, tuple[int, ...]]] = []
        for sc, combo in beam:
            used_fx = {pool[i].fixture_id for i in combo}
            leagues = Counter(pool[i].competition for i in combo)
            tot = math.prod(pool[i].odds for i in combo) if combo else 1.0
            start = combo[-1] + 1 if combo else 0
            for j in range(start, len(pool)):
                l = pool[j]
                if l.fixture_id in used_fx or leagues[l.competition] >= p.max_legs_per_league:
                    continue
                if tot * l.odds > s.total_odds_max:
                    continue
                nxt.append((sc + leg_score(l), combo + (j,)))
        if not nxt:
            break
        nxt.sort(key=lambda t: -t[0])
        beam = nxt[: p.beam_width]
        for _sc, combo in beam:
            if len(combo) < s.legs_min:
                continue
            legs_c = tuple(pool[i] for i in combo)
            tot = math.prod(l.odds for l in legs_c)
            if not (s.total_odds_min <= tot <= s.total_odds_max):
                continue
            if s.require_both_sports and len({l.sport for l in legs_c}) < 2:
                continue
            found.append(legs_c)
    return found


def _rationale(c_legs: tuple[Leg, ...], s: Strategy, p_hit: float, ev: float, stake: float,
               analyses_by_id: dict[str, MatchAnalysis]) -> list[str]:
    out = [s.description]
    for l in c_legs:
        a = analyses_by_id.get(l.fixture_id)
        bits = [f"{l.home} - {l.away} → {l.label} @ {l.odds:.2f}{' (tahmini)' if l.odds_estimated else ''}",
                f"olasılık %{l.p * 100:.0f}"]
        if not l.odds_estimated:
            bits.append(f"adil oran {l.fair_odds:.2f}")
        if a is not None and a.exp_home is not None and l.sport == "football":
            bits.append(f"gol beklentisi {a.exp_home:.2f}-{a.exp_away:.2f}")
        if a is not None and a.factors:
            bits.append("etkenler: " + ", ".join(f.name for f in a.factors[:3]))
        out.append("; ".join(bits))
    out.append(f"Tahmini tutma olasılığı %{p_hit * 100:.1f} (ayaklar bağımsız varsayıldı).")
    if any(l.odds_estimated for l in c_legs):
        out.append(f"Oranlar tahmini (bu marketlerde bültende oran yok). Kuponun model açısından value olması için "
                   f"toplam oranın en az {1 / p_hit:.2f} olması gerekir; oynamadan önce gerçek oranı kontrol et.")
    elif ev > 0:
        out.append(f"Model bu kuponda pozitif beklenen değer görüyor (+%{ev * 100:.1f}). Çeyrek Kelly: bankanın %{stake * 100:.2f}'i.")
    else:
        out.append(f"Beklenen değer negatif (%{ev * 100:.1f}): piyasa marjı model avantajından büyük. "
                   "Kelly'ye göre stake 0; oynanacaksa yalnızca eğlence bütçesinden, sembolik miktarla.")
    return out


def generate(analyses: list[MatchAnalysis], day: date, params: CouponParams | None = None,
             strategies: list[Strategy] | None = None, now: datetime | None = None,
             model_version: str = "") -> list[Coupon]:
    p = params or CouponParams()
    legs = candidates(analyses, p, now)
    by_id = {a.fixture.external_id: a for a in analyses}
    coupons: list[Coupon] = []
    used: Counter = Counter()
    for s in strategies or STRATEGIES:
        combo = best_combination(_filter(legs, s), s, p, used)
        if not combo:
            continue
        combo = tuple(sorted(combo, key=lambda l: l.kickoff))
        tot = math.prod(l.odds for l in combo)
        p_hit = math.prod(l.p for l in combo)
        ev = p_hit * tot - 1
        est = any(l.odds_estimated for l in combo)
        stake = 0.0 if est else kelly(p_hit, tot, p.kelly_fraction, p.max_stake_combo)
        for l in combo:
            used[l.fixture_id] += 1
        coupons.append(Coupon(date=day, strategy=s.key, name=s.name, risk=s.risk, legs=list(combo),
                              total_odds=round(tot, 2), p_hit=round(p_hit, 4), expected_value=round(ev, 4),
                              stake_pct=stake, odds_estimated=est, model_version=model_version,
                              rationale=_rationale(combo, s, p_hit, ev, stake, by_id)))
    return coupons
