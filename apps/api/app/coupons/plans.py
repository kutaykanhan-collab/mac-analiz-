"""Gün içi kasa planları: Rolling, Piramit ve Paroli.

Her plan, aynı gün art arda oynanan adımlardan oluşur. Bir adım tek seçim ya da aynı maçtan
iki seçimlik küçük bir kombidir. Adımlar zamana göre sıralanır ve bir adımın maçı bitmeden
sonraki başlamaz (başlama saatleri arasında en az 115 dakika). Böylece sabah/öğlen başlayan
bir zincir akşama kadar ilerler: 1. adım tutarsa bütün dönüş 2. adıma yatırılır, ...

Planlar:
  Rolling  – düşük-orta oranlı (1.35–1.80), olasılığı yüksek adımlar; toplam ≈3+ kat hedeflenir.
  Piramit  – biraz daha yüksek oranlı adımlar (1.55–2.20); her kazançta kârın yarısı kasaya.
  Paroli   – klasik 3 adım, ~2.00 oranlar; yalnızca 1 birim riske edilir.

Seçim dinamik programlamayla yapılır: zaman kısıtına uyan zincirler içinde, istenen toplam
orana ulaşan ve hepsinin tutma olasılığı en yüksek olan zincir seçilir. Planlar birbirinden
farklı maçlar kullanmaya çalışır.
"""
from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from itertools import combinations

from ..analysis.domain import MatchAnalysis
from .bankroll import plan as bank_plan
from .engine import _compatible, _to_leg, joint_probability
from .generator import _match_margin
from .picks import Pick, picks_for

GAP = timedelta(minutes=115)


@dataclass
class PlanSpec:
    key: str
    name: str
    short: str
    lo: float               # adım oranı alt sınırı
    hi: float               # adım oranı üst sınırı
    min_p: float            # adım olasılığı alt sınırı
    min_strength: int
    min_steps: int
    max_steps: int
    target: float           # hedef toplam oran
    bank_frac: float
    stake_units: float      # önerilen başlangıç (kasanın %'si)
    description: str
    rules: list[str] = field(default_factory=list)


SPECS = [
    PlanSpec("rolling", "Rolling (gün içi zincir)", "Rolling", 1.35, 1.80, 0.62, 3, 2, 5, 3.0, 0.0, 2.0,
             "Gün içinde art arda oynanan güçlü seçimler. Her adım tutarsa bütün dönüş bir sonrakine geçer.",
             ["1. adımı kasanın %2'si ile oyna.", "Tutarsa bütün dönüşü bir sonraki adıma yatır.",
              "Bir adım yatarsa zincir biter; o gün yeni zincire başlama."]),
    PlanSpec("piramit", "Piramit", "Piramit", 1.55, 2.20, 0.52, 3, 2, 4, 5.0, 0.5, 2.0,
             "Biraz daha yüksek oranlı adımlar. Her kazançta kârın yarısı cebe, yarısı sonraki adıma.",
             ["1. adımı kasanın %2'si ile oyna.", "Kazanınca kârın yarısını ayır, kalanı (yatırdığınla birlikte) "
              "bir sonraki adıma yatır.", "Zincir koparsa ayırdığın kâr senin kalır."]),
    PlanSpec("paroli", "Paroli (3 adım)", "Paroli", 1.75, 2.40, 0.45, 3, 3, 3, 5.5, 0.0, 1.0,
             "Klasik Paroli: üç adım, her biri ~2.00 oran. Yalnızca 1 birim riske edilir, üçü tutarsa ~8 kat.",
             ["1. adımı kasanın %1'i ile oyna.", "Kazanınca dönüşün tamamını sonraki adıma yatır.",
              "Üç adım tamamlanınca ya da ilk kayıpta 1 birime dön."]),
]


@dataclass
class Step:
    fixture_id: str
    kickoff: datetime
    picks: list[Pick]
    odds: float
    p: float
    estimated: bool
    rich: bool = False

    @property
    def strength(self) -> float:
        return sum(x.strength for x in self.picks) / len(self.picks)


YOUTH = re.compile(r"\b(u ?1[5-9]|u ?2[0-3]|reserves?|rezerv|gençler|youth|kadın|women|bayan)\b", re.I)
GOAL_MARKETS = {"1X2", "DC", "OU", "BTTS", "DNB"}


def playable(a: MatchAnalysis) -> bool:
    """Planlara yalnızca bültende gerçek oranı olan, alt yaş/rezerv/kadın olmayan maçlar girer."""
    fx = a.fixture
    if not any(o.market == "1X2" for o in fx.odds):
        return False
    text = f"{fx.home} {fx.away} {fx.competition_name or ''}"
    return not YOUTH.search(text)


def _steps_for(a: MatchAnalysis, pool: list[Pick], spec: PlanSpec) -> list[Step]:
    out = []
    if not playable(a):
        return out
    # Gol/sonuç seçimlerinde gerçek iddaa oranı şart; korner/kart/şut oranları bültende olmadığından tahmini
    ok = [x for x in pool if x.strength >= spec.min_strength and x.p >= 0.5
          and not (x.market in GOAL_MARKETS and x.odds_estimated)]
    for x in ok:
        if spec.lo <= x.odds <= spec.hi and x.p >= spec.min_p:
            out.append(Step(a.fixture.external_id, a.fixture.kickoff, [x], x.odds, x.p, x.odds_estimated,
                            a.data_quality == "rich"))
    # Oranı tek başına düşük kalan güçlü seçimlerden aynı maç ikilisi (ör. 1.5 Üst + 8.5 Korner Üst)
    strong = sorted([x for x in ok if x.odds < spec.lo and x.p >= 0.72], key=lambda x: -x.p)[:6]
    for g in combinations(strong, 2):
        g = list(g)
        if not _compatible(g):
            continue
        o = math.prod(x.odds for x in g)
        if not spec.lo <= o <= spec.hi:
            continue
        pj = joint_probability(a, g)
        if pj >= spec.min_p:
            out.append(Step(a.fixture.external_id, a.fixture.kickoff, g, round(o, 2), pj,
                            any(x.odds_estimated for x in g), a.data_quality == "rich"))
    return out


def _weight(s: Step) -> float:
    # Ağırlıklı olarak olasılık; güç göstergesi, gerçek oran ve zengin veri küçük öncelik verir
    return math.log(s.p) + 0.03 * s.strength - (0.08 if s.estimated else 0.0) + (0.05 if s.rich else 0.0)


def _best_chain(steps: list[Step], spec: PlanSpec) -> list[Step] | None:
    steps = sorted(steps, key=lambda s: s.kickoff)
    n, kmax = len(steps), spec.max_steps
    if n == 0:
        return None
    neg = -1e18
    best = [[neg] * (kmax + 1) for _ in range(n)]
    prev: list[list[int]] = [[-1] * (kmax + 1) for _ in range(n)]
    logo = [[0.0] * (kmax + 1) for _ in range(n)]
    for i, s in enumerate(steps):
        best[i][1] = _weight(s)
        logo[i][1] = math.log(s.odds)
        for j in range(i):
            t = steps[j]
            if t.fixture_id == s.fixture_id or t.kickoff + GAP > s.kickoff:
                continue
            for k in range(2, kmax + 1):
                if best[j][k - 1] == neg:
                    continue
                v = best[j][k - 1] + _weight(s)
                if v > best[i][k]:
                    best[i][k], prev[i][k] = v, j
                    logo[i][k] = logo[j][k - 1] + math.log(s.odds)

    def chain(i: int, k: int) -> list[Step]:
        out = []
        while i >= 0 and k >= 1:
            out.append(steps[i])
            i, k = prev[i][k], k - 1
        return out[::-1]

    cands: list[tuple[float, list[Step]]] = []
    for i in range(n):
        for k in range(spec.min_steps, kmax + 1):
            if best[i][k] == neg:
                continue
            c = chain(i, k)
            tot = math.prod(s.odds for s in c)
            reach = tot >= spec.target
            # Hedefe ulaşan zincirler önce; aralarında tutma olasılığı en yüksek olan
            cands.append(((1 if reach else 0, best[i][k] if reach else math.log(tot)), c))
    if not cands:
        return None
    cands.sort(key=lambda t: t[0], reverse=True)
    return cands[0][1]


def _confidence(chain: list[Step]) -> tuple[str, str]:
    mn = min(s.strength for s in chain)
    avg_p = sum(s.p for s in chain) / len(chain)
    if mn >= 4 and avg_p >= 0.68:
        return "yuksek", "Yüksek güven"
    if mn >= 3 and avg_p >= 0.58:
        return "orta", "Orta güven"
    return "dusuk", "Düşük güven"


def _label(p: Pick, a: MatchAnalysis) -> str:
    return _to_leg(a, p).label


def build_plans(analyses: list[MatchAnalysis], now: datetime | None = None) -> list[dict]:
    by_id = {a.fixture.external_id: a for a in analyses}
    pools: dict[str, list[Pick]] = {}
    for a in analyses:
        if now and a.fixture.kickoff <= now:
            continue
        ps = picks_for(a, margin=_match_margin(a))
        if ps:
            pools[a.fixture.external_id] = ps
    used: set[str] = set()
    out = []
    for spec in SPECS:
        steps = [s for fid, ps in pools.items() for s in _steps_for(by_id[fid], ps, spec)]
        fresh = [s for s in steps if s.fixture_id not in used]
        chain = _best_chain(fresh, spec) or _best_chain(steps, spec)
        if not chain:
            continue
        used |= {s.fixture_id for s in chain}
        tot = math.prod(s.odds for s in chain)
        bp = bank_plan([s.odds for s in chain], [s.p for s in chain], 100.0, spec.bank_frac)
        lvl, lvl_name = _confidence(chain)
        out.append({
            "key": spec.key, "name": spec.name, "short": spec.short, "description": spec.description,
            "rules": spec.rules, "bank_frac": spec.bank_frac, "stake_pct": spec.stake_units,
            "confidence": lvl, "confidence_label": lvl_name, "total_odds": round(tot, 2),
            "p_complete": round(bp["p_complete"], 4), "expected_return": round(bp["expected_return"], 2),
            "p_profit": round(bp["p_profit"], 4), "max_return": round(bp["max_return"], 2),
            "ladder": [{"step": s["step"], "on_table": round(s["on_table"], 2), "banked": round(s["banked"], 2),
                        "reach": round(s["reach"], 4)} for s in bp["steps"]],
            "status": "pending",
            "steps": [_step_dict(by_id[s.fixture_id], s, i) for i, s in enumerate(chain)],
        })
    return out


def _step_dict(a: MatchAnalysis, s: Step, i: int) -> dict:
    fx = a.fixture
    legs = [{"match_id": fx.external_id, "home": fx.home, "away": fx.away, "sport": "football",
             "competition": fx.competition_name or fx.competition, "kickoff": fx.kickoff.isoformat(),
             "market": p.market, "selection": p.selection, "line": p.line, "label": _label(p, a),
             "odds": p.odds, "odds_estimated": p.odds_estimated, "p": round(p.p, 4), "strength": p.strength,
             "family": p.family, "reasons": p.reasons[:3], "against": p.against[:1], "outcome": "pending"}
            for p in s.picks]
    return {"step": i + 1, "match_id": fx.external_id, "home": fx.home, "away": fx.away,
            "competition": fx.competition_name or fx.competition, "kickoff": fx.kickoff.isoformat(),
            "odds": s.odds, "p": round(s.p, 4), "strength": round(s.strength, 1), "estimated": s.estimated,
            "exp": [a.exp_home, a.exp_away] if a.exp_home is not None else None,
            "legs": legs, "outcome": "pending"}


def pick_pool(analyses: list[MatchAnalysis], now: datetime | None = None, max_per_match: int = 4) -> list[dict]:
    """Kupon sihirbazı için günün seçim havuzu (sitede tarayıcıda kombine edilir)."""
    out = []
    for a in analyses:
        if (now and a.fixture.kickoff <= now) or not playable(a):
            continue
        ps = [x for x in picks_for(a, margin=_match_margin(a))
              if x.strength >= 3 and x.p >= 0.5 and x.odds >= 1.25
              and not (x.market in GOAL_MARKETS and x.odds_estimated)]
        ps.sort(key=lambda x: (x.strength, x.p), reverse=True)
        fx = a.fixture
        for x in ps[:max_per_match]:
            out.append({"match_id": fx.external_id, "home": fx.home, "away": fx.away,
                        "competition": fx.competition_name or fx.competition, "kickoff": fx.kickoff.isoformat(),
                        "market": x.market, "selection": x.selection, "line": x.line, "label": _label(x, a),
                        "family": x.family, "odds": x.odds, "odds_estimated": x.odds_estimated, "p": round(x.p, 4),
                        "strength": x.strength, "reason": x.reasons[0] if x.reasons else None})
    return out
