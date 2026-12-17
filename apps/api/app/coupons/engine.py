"""Kupon motoru (v2): form + istatistik temelli seçim, market çeşitliliği, maç içi kombiler.

Kupon türleri ve sayıları (yüksek riskli kupon sayısı bilerek sınırlı):
  Güvenli ×2       2 seçim, farklı maçlar, her seçim güç ≥4 ve olasılık ≥%68
  Dengeli ×2       3 seçim, en az 2 farklı market türü, aynı maçtan en çok 2 seçim
  Yüksek getiri ×1 4 seçim, en az 3 farklı market türü
  Maç kombisi ×2   aynı maçtan 2-3 seçim (ör. MS 1 + 2.5 Üst + 8.5 Korner Üst)
  Tekli öneriler   kupona girmeyen ya da girse de tek başına güçlü seçimler

Seçimler önce form sinyalleriyle süzülür (picks.py), sıralamada güç göstergesi olasılıktan
önce gelir. Aynı maçtaki seçimlerin ortak olasılığı skor matrisinden hesaplanır (MS, Alt/Üst,
KG, handikap birbirine bağlıdır); korner ve kart gol sonucundan bağımsız kabul edilir.
"""
from __future__ import annotations

import math
from collections import Counter, defaultdict
from datetime import date, datetime
from itertools import combinations

import numpy as np

from ..analysis.domain import MatchAnalysis
from ..analysis.params import CouponParams
from ..analysis.value import kelly
from .generator import MARKET_LABEL, Coupon, Leg, _match_margin
from .picks import GOAL_FAMILY, Pick, picks_for

FAMILY_LABEL = {"result": "maç sonucu", "goals": "gol", "btts": "karşılıklı gol", "corners": "korner",
                "cards": "kart", "shots": "şut", "first_half": "ilk yarı", "handicap": "handikap"}


# ------------------------------------------------------------------ ortak olasılık
def _mask(pk: Pick, n: int) -> np.ndarray | None:
    i, j = np.indices((n, n))
    if pk.market == "1X2":
        return {"1": i > j, "X": i == j, "2": i < j}[pk.selection]
    if pk.market == "OU" and pk.line is not None:
        return (i + j > pk.line) if pk.selection == "Üst" else (i + j < pk.line)
    if pk.market == "BTTS":
        both = (i > 0) & (j > 0)
        return both if pk.selection == "Var" else ~both
    if pk.market == "EH" and pk.line is not None:
        d = i - j + pk.line
        return {"1": d > 0, "X": d == 0, "2": d < 0}[pk.selection]
    return None


def joint_probability(a: MatchAnalysis | None, picks: list[Pick]) -> float:
    """Aynı maçtaki seçimlerin birlikte tutma olasılığı."""
    if len(picks) == 1:
        return picks[0].p
    goal = [p for p in picks if p.family in GOAL_FAMILY]
    other = [p for p in picks if p.family not in GOAL_FAMILY]
    pr = 1.0
    if goal:
        if a is None or not a.score_matrix or len(goal) == 1:
            pr = math.prod(p.p for p in goal)
        else:
            m = np.array(a.score_matrix, float)
            m = m / m.sum()
            mask = np.ones_like(m, dtype=bool)
            for p in goal:
                mk = _mask(p, m.shape[0])
                if mk is None:
                    return math.prod(x.p for x in picks)
                mask &= mk
            pr = float(m[mask].sum())
            # Ortak olasılık ham matristen; seçimlerin kalibrasyon düzeltmesi oransal uygulanır
            pr *= math.prod(p.p / p.p_raw for p in goal if p.p_raw)
    return pr * math.prod(p.p for p in other)


# ------------------------------------------------------------------ yardımcılar
def _compatible(group: list[Pick]) -> bool:
    """Aynı maçta: aynı market türünden iki seçim olmaz; ilk yarı goller tam maç golleriyle birleşmez."""
    fams = [p.family for p in group]
    if len(set(fams)) < len(fams):
        return False
    if "first_half" in fams and any(f in GOAL_FAMILY for f in fams):
        return False
    return True


def _score(picks: list[Pick], p_joint: float) -> float:
    """Sıralama: önce güç göstergesi (form + istatistik), sonra olasılık.
    Gerçek iddaa oranı olan seçimler küçük bir öncelik alır (tahmini oran belirsizlik taşır)."""
    real = sum(1 for p in picks if not p.odds_estimated)
    return sum(p.strength for p in picks) + 2.0 * math.log(max(p_joint, 1e-6)) + 0.4 * real


class _State:
    def __init__(self, analyses: list[MatchAnalysis], params: CouponParams, now: datetime | None):
        self.by_id = {a.fixture.external_id: a for a in analyses}
        self.picks: list[Pick] = []
        for a in analyses:
            if now and a.fixture.kickoff <= now:
                continue
            self.picks.extend(picks_for(a, margin=_match_margin(a)))
        self.used_fx: Counter = Counter()
        self.used_pick: Counter = Counter()

    def joint(self, group: list[Pick]) -> float:
        by_fx: dict[str, list[Pick]] = defaultdict(list)
        for p in group:
            by_fx[p.fixture_id].append(p)
        return math.prod(joint_probability(self.by_id.get(f), ps) for f, ps in by_fx.items())

    def penalty(self, group: list[Pick]) -> float:
        return sum(2.0 * self.used_pick[_key(p)] + 0.3 * self.used_fx[p.fixture_id] for p in group)

    def mark(self, group: list[Pick]) -> None:
        for p in group:
            self.used_pick[_key(p)] += 1
            self.used_fx[p.fixture_id] += 1


def _key(p: Pick) -> tuple:
    return (p.fixture_id, p.market, p.selection, p.line)


def _search(st: _State, pool: list[Pick], k: int, odds_lo: float, odds_hi: float, min_families: int,
            max_per_match: int, require_special: bool, top: int) -> list[Pick] | None:
    pool = sorted(pool, key=lambda p: (p.strength, p.p), reverse=True)
    # Maç başına en iyi 3 seçim, ardından en iyi `top` aday
    per: dict[str, int] = Counter()
    cand = []
    for p in pool:
        if per[p.fixture_id] < 3:
            cand.append(p)
            per[p.fixture_id] += 1
        if len(cand) >= top:
            break
    best: tuple[float, list[Pick]] | None = None
    specials = {"corners", "cards", "btts", "shots", "handicap"}
    for combo in combinations(cand, k):
        group = list(combo)
        fx = Counter(p.fixture_id for p in group)
        if max(fx.values()) > max_per_match:
            continue
        if any(not _compatible([p for p in group if p.fixture_id == f]) for f, c in fx.items() if c > 1):
            continue
        fams = {p.family for p in group}
        if len(fams) < min_families:
            continue
        if require_special and not fams & specials:
            continue
        tot = math.prod(p.odds for p in group)
        if not (odds_lo <= tot <= odds_hi):
            continue
        pj = st.joint(group)
        sc = _score(group, pj) - st.penalty(group)
        if best is None or sc > best[0]:
            best = (sc, group)
    return best[1] if best else None


def _to_leg(a: MatchAnalysis, p: Pick) -> Leg:
    fx = a.fixture
    return Leg(fixture_id=fx.external_id, sport=fx.sport.value, competition=fx.competition,
               competition_name=fx.competition_name, kickoff=fx.kickoff, home=fx.home, away=fx.away,
               market=p.market, selection=p.selection, line=p.line, odds=p.odds, odds_estimated=p.odds_estimated,
               fair_odds=round(1 / max(p.p, 1e-6), 2), p=p.p, edge=round(p.p * p.odds - 1, 4),
               data_quality=a.data_quality, strength=p.strength, family=p.family, reasons=p.reasons[:3])


def _rationale(st: _State, group: list[Pick], kind: str, p_hit: float, tot: float, est: bool) -> list[str]:
    out = []
    for p in group:
        a = st.by_id[p.fixture_id]
        leg = _to_leg(a, p)
        why = "; ".join(p.reasons[:2]) if p.reasons else "form verisi sınırlı"
        out.append(f"{a.fixture.home} - {a.fixture.away} → {leg.label}: {why}.")
    if any(c > 1 for c in Counter(p.fixture_id for p in group).values()):
        out.append("Aynı maçtaki seçimlerin birlikte tutma olasılığı skor matrisinden hesaplandı (birbirine bağlılar). "
                   "iddaa aynı maçtan iki ayrı tahmini tek kupona almayabilir; 'MS ve Alt/Üst', 'MS ve KG' gibi "
                   "hazır kombine marketler ya da maç içi kombine sunan bir platform gerekir.")
    if est:
        out.append(f"Bazı oranlar tahmini (bültende bu marketlerin oranı yok). Kuponun model açısından değerli olması "
                   f"için toplam oranın en az {1 / max(p_hit, 1e-6):.2f} olması gerekir.")
    out.append(f"Tahmini tutma olasılığı %{p_hit * 100:.1f}.")
    return out


def _make(st: _State, group: list[Pick], day: date, key: str, name: str, risk: str, kind: str,
          p: CouponParams, version: str) -> Coupon:
    group = sorted(group, key=lambda x: (st.by_id[x.fixture_id].fixture.kickoff, x.fixture_id))
    legs = [_to_leg(st.by_id[x.fixture_id], x) for x in group]
    tot = math.prod(l.odds for l in legs)
    p_hit = st.joint(group)
    est = any(l.odds_estimated for l in legs)
    ev = p_hit * tot - 1
    stake = 0.0 if est else kelly(p_hit, tot, p.kelly_fraction, p.max_stake_combo if len(legs) > 1 else p.max_stake_single)
    st.mark(group)
    return Coupon(date=day, strategy=key, name=name, risk=risk, legs=legs, total_odds=round(tot, 2),
                  p_hit=round(p_hit, 4), expected_value=round(ev, 4), stake_pct=stake, odds_estimated=est,
                  rationale=_rationale(st, group, kind, p_hit, tot, est), model_version=version, kind=kind,
                  strength=round(sum(x.strength for x in group) / len(group), 1),
                  same_match=len({x.fixture_id for x in group}) < len(group))


def build(analyses: list[MatchAnalysis], day: date, params: CouponParams | None = None,
          now: datetime | None = None, version: str = "") -> tuple[list[Coupon], list[Coupon]]:
    """(kuponlar, tekli öneriler)."""
    p = params or CouponParams()
    st = _State(analyses, p, now)
    pk = st.picks
    out: list[Coupon] = []

    def add(group, key, name, risk, kind="normal"):
        if group:
            out.append(_make(st, group, day, key, name, risk, kind, p, version))

    # Güvenli ×2: 2 seçim, farklı maçlar
    # Oran tabanları: 1.10-1.20 gibi oranlar önerilmez; kuponun oynamaya değer bir toplam oranı olmalı.
    safe_pool = [x for x in pk if x.strength >= 4 and x.p >= 0.62 and x.odds >= 1.30]
    for i in range(2):
        add(_search(st, safe_pool, 2, 1.75, 3.0, 1, 1, False, 30), "guvenli", f"Güvenli {i + 1}", "low")
    # Dengeli ×2: 3 seçim, ≥2 market türü, korner/kart/KG/şut'tan en az biri (varsa)
    mid_pool = [x for x in pk if x.strength >= 3 and x.p >= 0.5 and x.odds >= 1.40]
    for i in range(2):
        g = _search(st, mid_pool, 3, 3.0, 8.0, 2, 2, True, 34) or _search(st, mid_pool, 3, 3.0, 8.0, 2, 2, False, 34)
        add(g, "dengeli", f"Dengeli {i + 1}", "medium")
    # Yüksek getiri ×1: 4 seçim, ≥3 market türü
    hi_pool = [x for x in pk if x.strength >= 3 and x.p >= 0.42 and x.odds >= 1.45]
    add(_search(st, hi_pool, 4, 5.0, 25.0, 3, 2, True, 26) or _search(st, hi_pool, 4, 5.0, 25.0, 2, 2, False, 26),
        "yuksek", "Yüksek getiri", "high")

    # Maç kombisi ×2: aynı maçtan 2-3 seçim
    by_fx: dict[str, list[Pick]] = defaultdict(list)
    for x in pk:
        if x.strength >= 3 and x.p >= 0.5 and x.odds >= 1.30:
            by_fx[x.fixture_id].append(x)
    combos: list[tuple[float, list[Pick]]] = []
    for fid, lst in by_fx.items():
        lst = sorted(lst, key=lambda x: (x.strength, x.p), reverse=True)[:8]
        for k in (3, 2):
            for g in combinations(lst, k):
                g = list(g)
                if not _compatible(g):
                    continue
                fams = {x.family for x in g}
                if not fams & {"corners", "cards", "btts"} and k == 2:
                    continue  # ikili kombide en az bir korner/kart/KG olsun (MS + Üst zaten hazır market)
                pj = joint_probability(st.by_id[fid], g)
                tot = math.prod(x.odds for x in g)
                if pj < 0.25 or tot < 2.5:
                    continue
                combos.append((_score(g, pj) + (0.5 if k == 3 else 0), g))
    combos.sort(key=lambda t: -t[0])
    seen_fx: set[str] = set()
    n_combo = 0
    for _, g in combos:
        if g[0].fixture_id in seen_fx:
            continue
        seen_fx.add(g[0].fixture_id)
        a = st.by_id[g[0].fixture_id]
        add(g, "mac_kombi", f"Maç kombisi: {a.fixture.home} - {a.fixture.away}", "medium" if len(g) == 2 else "high",
            "mac_kombi")
        n_combo += 1
        if n_combo >= 2:
            break

    # Tekli öneriler: farklı maçlardan en güçlü seçimler
    singles: list[Coupon] = []
    taken: set[str] = set()
    for x in sorted(pk, key=lambda x: (x.strength, x.p), reverse=True):
        if x.strength < 4 or x.p < 0.58 or x.fixture_id in taken or x.odds < 1.45:
            continue
        taken.add(x.fixture_id)
        singles.append(_make(st, [x], day, "tekli", "Tekli öneri", "low", "tekli", p, version))
        if len(singles) >= 6:
            break
    return out, singles


def market_title(market: str) -> str:
    return MARKET_LABEL.get(market, market)
