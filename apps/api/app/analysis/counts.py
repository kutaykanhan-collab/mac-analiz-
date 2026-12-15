"""Korner, kart, şut ve isabetli şut modeli.

Beklenen (ev) = turnuva ev ortalaması × ev takımının üretme katsayısı × deplasmanın izin verme katsayısı
Katsayılar zaman ağırlıklı ve az maçlı takımlar için 1'e (ortalamaya) çekilir.
Toplam dağılımı: saçılım/ortalama oranı (φ) ≈ 1 ise Poisson, büyükse Negatif Binom.
"""
from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Callable, Sequence
from datetime import date

import numpy as np
from scipy.stats import nbinom, poisson

from .domain import akey, hkey
from .ratings import time_weights

# istatistik adı -> (ev değeri, deplasman değeri) çıkarıcı
STAT_KEYS: dict[str, Callable[[dict], tuple[float, float] | None]] = {
    "corners": lambda s: (s["HC"], s["AC"]) if "HC" in s and "AC" in s else None,
    "cards": lambda s: (s["HY"] + s.get("HR", 0), s["AY"] + s.get("AR", 0)) if "HY" in s and "AY" in s else None,
    "shots": lambda s: (s["HS"], s["AS"]) if "HS" in s and "AS" in s else None,
    "sot": lambda s: (s["HST"], s["AST"]) if "HST" in s and "AST" in s else None,
}

DEFAULT_LINES = {
    "corners": (7.5, 8.5, 9.5, 10.5, 11.5),
    "cards": (2.5, 3.5, 4.5, 5.5),
    "shots": (20.5, 22.5, 24.5, 26.5),
    "sot": (6.5, 7.5, 8.5, 9.5),
}
TEAM_LINES = {"corners": (3.5, 4.5, 5.5), "shots": (9.5, 11.5, 13.5), "sot": (3.5, 4.5, 5.5), "cards": (1.5, 2.5)}


class CountModel:
    def __init__(self, stat: str, results: Sequence, ref: date, decay: float = 0.003,
                 shrink_k: float = 6.0, referee_shrink_k: float = 8.0):
        self.stat = stat
        get = STAT_KEYS[stat]
        rows = []
        for r in results:
            if r.date >= ref:
                continue
            v = get(r.stats)
            if v is None or any(x is None or (isinstance(x, float) and math.isnan(x)) for x in v):
                continue
            rows.append((r, float(v[0]), float(v[1])))
        self.ok = len(rows) >= 30
        self.f: dict[str, float] = {}
        self.a: dict[str, float] = {}
        self.ref_factor: dict[str, tuple[float, int]] = {}
        self.comp_base: dict[str, tuple[float, float]] = {}
        if not self.ok:
            return
        w = time_weights([r.date for r, _, _ in rows], ref, decay)
        hv = np.array([x[1] for x in rows])
        av = np.array([x[2] for x in rows])
        self.lh = float(np.average(hv, weights=w))
        self.la = float(np.average(av, weights=w))
        tot = hv + av
        mean = float(np.average(tot, weights=w))
        var = float(np.average((tot - mean) ** 2, weights=w))
        self.mean_total = mean
        self.phi = max(var / mean, 1.0) if mean > 0 else 1.0

        # Turnuva ev/deplasman ortalamaları
        by_c: dict[str, list] = defaultdict(list)
        for (r, h, a), ww in zip(rows, w, strict=False):
            by_c[r.competition].append((h, a, ww))
        for c, v in by_c.items():
            ws = sum(x[2] for x in v)
            k = len(v)
            ch = sum(x[0] * x[2] for x in v) / ws
            ca = sum(x[1] * x[2] for x in v) / ws
            s = k / (k + 20)
            self.comp_base[c] = (s * ch + (1 - s) * self.lh, s * ca + (1 - s) * self.la)

        acc: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0])
        for (r, h, a), ww in zip(rows, w, strict=False):
            bh, ba = self.comp_base[r.competition]
            for team, made, allowed, b_for, b_against in ((hkey(r), h, a, bh, ba), (akey(r), a, h, ba, bh)):
                x = acc[team]
                x[0] += ww * (made / b_for if b_for else 1)
                x[1] += ww * (allowed / b_against if b_against else 1)
                x[2] += ww
        for t, (s1, s2, n) in acc.items():
            self.f[t] = (s1 + shrink_k) / (n + shrink_k)
            self.a[t] = (s2 + shrink_k) / (n + shrink_k)

        if stat == "cards":
            rr: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0, 0])
            for (r, h, a), ww in zip(rows, w, strict=False):
                if r.referee:
                    x = rr[r.referee.strip()]
                    bh, ba = self.comp_base[r.competition]
                    x[0] += ww * (h + a) / max(bh + ba, 1e-9)
                    x[1] += ww
                    x[2] += 1
            for ref_name, (v, ws, n) in rr.items():
                self.ref_factor[ref_name] = ((v + referee_shrink_k) / (ws + referee_shrink_k), n)

    def has(self, team: str) -> bool:
        return team in self.f

    def expect(self, home: str, away: str, competition: str, factor: float = 1.0,
               neutral: bool = False, referee: str | None = None) -> tuple[float, float, str | None]:
        bh, ba = self.comp_base.get(competition, (self.lh, self.la))
        if neutral:
            bh = ba = (bh + ba) / 2
        note = None
        if referee and referee.strip() in self.ref_factor:
            rf, n = self.ref_factor[referee.strip()]
            factor *= rf
            note = f"Hakem {referee} ({n} maç) katsayısı {rf:.2f}"
        eh = bh * self.f.get(home, 1.0) * self.a.get(away, 1.0) * factor
        ea = ba * self.f.get(away, 1.0) * self.a.get(home, 1.0) * factor
        return eh, ea, note

    def dist(self, mean: float):
        if self.phi <= 1.05:
            return poisson(mean)
        n = mean / (self.phi - 1)
        return nbinom(n, 1 / self.phi)

    def p_over(self, mean: float, line: float) -> float:
        return float(1 - self.dist(mean).cdf(math.floor(line)))

    def interval(self, mean: float, lo: float = 0.2, hi: float = 0.8) -> tuple[int, int]:
        d = self.dist(mean)
        return int(d.ppf(lo)), int(d.ppf(hi))

    def pmf(self, mean: float, upto: int | None = None) -> list[float]:
        upto = upto or int(mean * 2.5) + 3
        d = self.dist(mean)
        return [round(float(d.pmf(k)), 5) for k in range(upto + 1)]
