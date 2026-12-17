"""Sistem kuponları (iddaa "sistem 2-3-4" gibi).

n maç seçilir; seçilen boyutlardaki bütün kombinasyonlar (kolonlar) ayrı ayrı oynanır.
Ör. 4 maç, sistem 2-3-4: 6 ikili + 4 üçlü + 1 dörtlü = 11 kolon. Bir maç yatsa da
diğerleri tutarsa bazı kolonlar kazanır.

Hesaplar kesindir: ayaklar bağımsız varsayılarak 2^n sonucun hepsi gezilir; her sonuç
için kazanan kolonların getirisi toplanır. Böylece beklenen getiri, kâr etme olasılığı
ve "kaç maç tutarsa ne kadar döner" tablosu çıkar.

Önemli: Sistem, her kolonun beklenen değerini değiştirmez; yalnızca sonuç dağılımını
(varyansı) değiştirir. Ayaklar negatif beklenen değerliyse sistem de negatiftir.

iddaa kuralı: Bir kolondaki maç sayısı, o kolondaki her maçın MBS'sinden (minimum bahis
sayısı) küçük olamaz. Bu yüzden 2'li kolon içeren sistemlerde MBS'si 2'den büyük maç seçilmez.
"""
from __future__ import annotations

import math
from collections import Counter
from datetime import date
from itertools import combinations, product

from pydantic import BaseModel, Field

from ..analysis.domain import MatchAnalysis
from ..analysis.params import CouponParams
from .generator import Leg, candidates
from .strategies import Strategy


class SystemOutcomeRow(BaseModel):
    correct: int            # tutan maç sayısı
    probability: float      # bu kadar maçın tutma olasılığı
    return_min: float       # 1 birim/kolon ile en düşük dönüş
    return_max: float       # en yüksek dönüş
    winning_columns: int    # kazanan kolon sayısı


class SystemCoupon(BaseModel):
    date: date
    key: str
    name: str
    target_odds: float
    sizes: list[int]
    legs: list[Leg]
    total_odds: float              # bütün maçların çarpımı (en büyük kolon)
    columns: int                   # kolon sayısı = 1 birimlik toplam stake
    expected_return: float         # birim stake başına beklenen dönüş (1.0 = başa baş)
    p_any_return: float            # en az bir kolon kazanır
    p_profit: float                # dönüş > yatırılan
    p_all: float                   # bütün maçlar tutar
    max_return: float              # hepsi tutarsa toplam dönüş (birim/kolon)
    table: list[SystemOutcomeRow]
    rationale: list[str] = Field(default_factory=list)
    model_version: str = ""


def evaluate(odds: list[float], probs: list[float], sizes: list[int]) -> dict:
    """Kolon başına 1 birim stake ile sistemin kesin dağılımı."""
    n = len(odds)
    cols = [c for k in sizes for c in combinations(range(n), k)]
    if not cols:
        raise ValueError("Geçersiz sistem")
    col_odds = [math.prod(odds[i] for i in c) for c in cols]
    stake = len(cols)
    by_k: dict[int, list[tuple[float, float, int]]] = {k: [] for k in range(n + 1)}
    ev = p_any = p_profit = 0.0
    for outcome in product((0, 1), repeat=n):
        pr = math.prod(probs[i] if w else 1 - probs[i] for i, w in enumerate(outcome))
        won = [j for j, c in enumerate(cols) if all(outcome[i] for i in c)]
        ret = sum(col_odds[j] for j in won)
        ev += pr * ret
        if ret > 0:
            p_any += pr
        if ret > stake:
            p_profit += pr
        by_k[sum(outcome)].append((pr, ret, len(won)))
    table = []
    for k, rows in by_k.items():
        if not rows:
            continue
        table.append(SystemOutcomeRow(correct=k, probability=round(sum(r[0] for r in rows), 4),
                                      return_min=round(min(r[1] for r in rows) / stake, 3),
                                      return_max=round(max(r[1] for r in rows) / stake, 3),
                                      winning_columns=max(r[2] for r in rows)))
    return {"columns": stake, "expected_return": ev / stake, "p_any": p_any, "p_profit": p_profit,
            "p_all": math.prod(probs), "max_return": sum(col_odds) / stake, "table": table}


# Varsayılan sistemler: hedef toplam oran -> (maç sayısı, kolon boyutları)
DEFAULT_SYSTEMS: list[tuple[float, int, list[int]]] = [
    (20.0, 4, [2, 3, 4]),
    (30.0, 4, [2, 3, 4]),
    (40.0, 4, [2, 3, 4]),
]


def search(pool: list[Leg], s: Strategy, max_per_league: int, penalty: Counter, max_fixtures: int = 20) -> tuple[Leg, ...] | None:
    """Tam arama: hedef oran penceresinde, maç başına tek seçimle en iyi n'li kombinasyon.
    (Beam search düşük oranlı ayakları tercih ettiği için yüksek hedef oranda sonuç bulamayabilir.)"""
    lam = s.objective_odds_weight

    def score(l: Leg) -> float:
        return math.log(l.p) + lam * math.log(l.odds) - 0.15 * penalty[l.fixture_id]

    per_fx: dict[str, list[Leg]] = {}
    for l in sorted(pool, key=score, reverse=True):
        lst = per_fx.setdefault(l.fixture_id, [])
        if len(lst) < 2:
            lst.append(l)
    fxs = sorted(per_fx, key=lambda f: score(per_fx[f][0]), reverse=True)[:max_fixtures]
    n = s.legs_min
    best: tuple[float, tuple[Leg, ...]] | None = None
    for fc in combinations(fxs, n):
        for choice in product(*(per_fx[f] for f in fc)):
            tot = math.prod(l.odds for l in choice)
            if not (s.total_odds_min <= tot <= s.total_odds_max):
                continue
            if max(Counter(l.competition for l in choice).values()) > max_per_league:
                continue
            sc = sum(score(l) for l in choice)
            if best is None or sc > best[0]:
                best = (sc, choice)
    return best[1] if best else None


def _strategy(target: float, n: int, sizes: list[int]) -> Strategy:
    per_leg = target ** (1 / n)
    return Strategy(
        key=f"sistem_{int(target)}", name=f"Sistem {'-'.join(map(str, sizes))} · {int(target)} oran",
        risk="high", description="", legs_min=n, legs_max=n,
        total_odds_min=target * 0.85, total_odds_max=target * 1.18,
        leg_p_min=0.28, leg_odds_min=max(1.45, per_leg * 0.65), leg_odds_max=min(4.2, per_leg * 1.6),
        markets=["1X2", "DC", "OU", "BTTS"], real_odds_only=True,
        # Geri testte yüksek olasılıklı seçimler daha az kaybettirdi (favori-sürpriz yanlılığı);
        # bu yüzden amaç fonksiyonu olasılığa ağırlık verir.
        objective_odds_weight=0.4,
    )


def build_systems(analyses: list[MatchAnalysis], day: date, params: CouponParams | None = None,
                  systems: list[tuple[float, int, list[int]]] | None = None, now=None,
                  model_version: str = "", mbs: dict[str, int] | None = None) -> list[SystemCoupon]:
    p = params or CouponParams()
    legs = candidates(analyses, p, now)
    mbs = mbs or {}
    out: list[SystemCoupon] = []
    used: Counter = Counter()
    for target, n, sizes in systems or DEFAULT_SYSTEMS:
        s = _strategy(target, n, sizes)
        min_size = min(sizes)
        pool = [l for l in legs
                if l.data_quality in ("rich", "thin") and not l.odds_estimated
                and s.markets and l.market in s.markets
                and s.leg_odds_min <= l.odds <= s.leg_odds_max and l.p >= s.leg_p_min
                and mbs.get(l.fixture_id, 1) <= min_size]
        combo = search(pool, s, p.max_legs_per_league, used)
        if not combo:
            continue
        combo = tuple(sorted(combo, key=lambda l: l.kickoff))
        for l in combo:
            used[l.fixture_id] += 2  # sonraki sistemler mümkünse farklı maç seçsin
        ev = evaluate([l.odds for l in combo], [l.p for l in combo], sizes)
        tot = math.prod(l.odds for l in combo)
        rationale = [
            f"{n} maç, sistem {'-'.join(map(str, sizes))}: {ev['columns']} kolon. Her kolona 1 birim yatırılırsa "
            f"toplam {ev['columns']} birim.",
            f"Hepsi tutarsa toplam {ev['max_return'] * ev['columns']:.1f} birim döner (yatırımın {ev['max_return']:.1f} katı).",
            f"En az bir kolonun kazanma olasılığı %{ev['p_any'] * 100:.0f}; yatırılanı aşma olasılığı "
            f"%{ev['p_profit'] * 100:.0f}.",
            f"Beklenen dönüş yatırımın %{ev['expected_return'] * 100:.0f}'i "
            + ("(model pozitif değer görüyor)." if ev["expected_return"] > 1 else
               "— iddaa marjı (~%23) her kolonda birikir; uzun vadede kayıp beklenir."),
        ]
        if any(mbs.get(l.fixture_id) for l in combo):
            rationale.append("Seçilen maçların MBS'si sistemin en küçük kolonuna uygun.")
        out.append(SystemCoupon(
            date=day, key=s.key, name=s.name, target_odds=target, sizes=sizes, legs=list(combo),
            total_odds=round(tot, 2), columns=ev["columns"], expected_return=round(ev["expected_return"], 4),
            p_any_return=round(ev["p_any"], 4), p_profit=round(ev["p_profit"], 4), p_all=round(ev["p_all"], 4),
            max_return=round(ev["max_return"], 3), table=ev["table"], rationale=rationale, model_version=model_version,
        ))
    return out


def settle_system(odds: list[float], outcomes: list[str], sizes: list[int]) -> tuple[str, float | None]:
    """Sistem kuponunun sonucu: (durum, yatırılan 1 birim başına dönüş).
    İade (void) ayak kolon içinde 1.00 sayılır. Ayaklardan biri bekliyorsa sonuç bekler."""
    if any(o == "pending" for o in outcomes):
        return "pending", None
    cols = [c for k in sizes for c in combinations(range(len(odds)), k)]
    ret = 0.0
    for c in cols:
        if any(outcomes[i] == "lost" for i in c):
            continue
        ret += math.prod(odds[i] if outcomes[i] == "won" else 1.0 for i in c)
    r = ret / len(cols)
    return ("won" if r > 1 else "lost" if r == 0 else "partial"), round(r, 4)
