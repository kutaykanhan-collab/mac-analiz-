"""Canlı (maç içi) gol modeli.

Maç öncesi gol beklentisi (λ_ev, λ_dep) kalan süreye dağıtılır ve maçta olanlarla güncellenir.
Literatürdeki "durum bağımlı Poisson süreci" yaklaşımı (Dixon & Robinson 1998):
  - Zaman profili: gol hızı maç ilerledikçe artar (g), uzatma dakikaları eklenir.
  - Skor durumu: geride olan takım tempo artırır (trail), önde olan düşürür (lead).
  - Kırmızı kart: eksik kalanın temposu düşer (red_self), rakibinki artar (red_opp).
  - Tempo (xG ya da şut): şu ana kadar üretilen xG, maç öncesi beklentiyle harmanlanır.
    T0 = maç öncesi beklentinin kaç dakikalık gözlem değerinde olduğu. Büyük T0 = tempoya az güven.
    Canlıda gerçek xG yoksa şut sayısından yaklaşık xG kullanılır (xg_per_shot × şut).

Bu dosya web arayüzündeki apps/web/lib/live/model.ts ile birebir aynı formülü uygular
(tests/test_live.py iki sürümü karşılaştırır).
"""
from __future__ import annotations

import math
from dataclasses import asdict, dataclass


@dataclass
class LiveParams:
    T0: float = 300.0          # tempo önseli (dakika)
    trail: float = 1.15
    lead: float = 0.95
    red_self: float = 0.70
    red_opp: float = 1.15
    stoppage1: float = 2.0
    stoppage2: float = 5.0
    window: float = 10.0
    g: float = 0.4             # zamanla artış
    scale: float = 1.0         # maç öncesi beklenti ölçeği
    xg_per_shot: float = 0.108 # şuttan yaklaşık xG
    use_tempo: bool = True

    def to_dict(self) -> dict:
        return asdict(self)


def _W(u: float, total: float, g: float) -> float:
    """0..u dakikalarının birikmiş ağırlığı; gol hızı (1 + g·(u/total − 0.5)) ile artar."""
    return u + g * (u * u / (2 * total) - 0.5 * u)


def remaining_minutes(minute: float, half: int, p: LiveParams) -> float:
    if half == 1:
        return max(0.5, 45 - minute) + p.stoppage1 * (1 if minute < 45 else 0.5) + 45 + p.stoppage2
    return max(0.5, 90 - minute) + (p.stoppage2 if minute < 90 else p.stoppage2 / 2)


def elapsed_minutes(minute: float, half: int, p: LiveParams) -> float:
    return max(minute, 0.5) if half == 1 else minute + p.stoppage1


def rates(lh: float, la: float, minute: float, half: int, xg_h: float | None, xg_a: float | None,
          gh: int, ga: int, red_h: int, red_a: int, p: LiveParams) -> dict:
    """Kalan süre ve sonraki `window` dakika için ev/dep gol beklentileri."""
    total = 90 + p.stoppage1 + p.stoppage2
    bh, ba = p.scale * lh / total, p.scale * la / total
    e = elapsed_minutes(minute, half, p)
    R = remaining_minutes(minute, half, p)
    so_far = _W(e, total, p.g)
    fh = fa = 1.0
    if p.use_tempo and xg_h is not None and xg_a is not None:
        fh = (p.T0 * bh + xg_h) / (p.T0 * bh + bh * so_far)
        fa = (p.T0 * ba + xg_a) / (p.T0 * ba + ba * so_far)
    rh, ra = bh * fh, ba * fa
    d = gh - ga
    if d < 0:
        rh, ra = rh * p.trail, ra * p.lead
    elif d > 0:
        rh, ra = rh * p.lead, ra * p.trail
    rh *= p.red_self ** red_h * p.red_opp ** red_a
    ra *= p.red_self ** red_a * p.red_opp ** red_h
    w = min(p.window, R)
    W_next = _W(e + w, total, p.g) - so_far
    W_all = _W(e + R, total, p.g) - so_far
    return {"rem_h": rh * W_all, "rem_a": ra * W_all, "next_h": rh * W_next, "next_a": ra * W_next, "R": R}


def _pois(k: int, lam: float) -> float:
    return math.exp(-lam) * lam ** k / math.factorial(k)


def outputs(r: dict, gh: int, ga: int) -> dict:
    """Canlı marketler: yeni gol, sonraki 10 dk, sonraki golü kim atar, maç sonucu, Alt/Üst, skor."""
    lam = r["rem_h"] + r["rem_a"]
    p_goal = 1 - math.exp(-lam)
    share = r["rem_h"] / lam if lam > 0 else 0.5
    res = {"1": 0.0, "X": 0.0, "2": 0.0}
    tot: dict[int, float] = {}
    scores: dict[str, float] = {}
    for i in range(11):
        pi = _pois(i, r["rem_h"])
        for j in range(11):
            pr = pi * _pois(j, r["rem_a"])
            fh, fa = gh + i, ga + j
            res["1" if fh > fa else ("X" if fh == fa else "2")] += pr
            tot[fh + fa] = tot.get(fh + fa, 0.0) + pr
            scores[f"{fh}-{fa}"] = pr
    cur = gh + ga
    over = {cur + k + 0.5: sum(v for t, v in tot.items() if t > cur + k + 0.5) for k in range(3)}
    top = sorted(scores.items(), key=lambda kv: -kv[1])[:5]
    return {
        "p_goal": p_goal, "p_no_goal": 1 - p_goal,
        "p_next10": 1 - math.exp(-(r["next_h"] + r["next_a"])),
        "next_home": p_goal * share, "next_away": p_goal * (1 - share),
        "result": res, "over": over, "top_scores": top,
        "exp_rem_home": r["rem_h"], "exp_rem_away": r["rem_a"],
    }
