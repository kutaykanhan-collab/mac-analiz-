"""Takım güç puanları.

PoissonRatings (futbol):
    log λ_ev  = μ + g_c + H + hücum_ev − savunma_dep
    log λ_dep = μ + g_c     + hücum_dep − savunma_ev
    g_c: turnuvanın gol seviyesi (ligler arası fark). Hücum/savunma değerleri ridge
    cezasıyla 0'a (ortalamaya) çekilir; az maçlı takım ortalamaya yakın kalır.
    Yakın maçlar exp(−decay·gün) ağırlığıyla daha etkilidir.

LinearRatings (basketbol):
    sayı_ev  = μ + g_c + H + hücum_ev − savunma_dep + ε
    sayı_dep = μ + g_c     + hücum_dep − savunma_ev + ε
    Ağırlıklı ridge en küçük kareler. Fark ve toplamın standart sapması turnuva
    bazında artıklardan ölçülür.
"""
from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date

import numpy as np
from scipy.optimize import minimize, minimize_scalar
from scipy.sparse import csr_matrix, vstack
from scipy.sparse.linalg import lsqr

from .domain import akey, hkey


def time_weights(dates: Sequence[date], ref: date, decay: float) -> np.ndarray:
    days = np.array([max((ref - d).days, 0) for d in dates], float)
    return np.exp(-decay * days)


def dc_tau(x: int, y: int, lh: float, la: float, rho: float) -> float:
    """Dixon-Coles düşük skor düzeltmesi."""
    if x == 0 and y == 0:
        return 1 - lh * la * rho
    if x == 0 and y == 1:
        return 1 + lh * rho
    if x == 1 and y == 0:
        return 1 + la * rho
    if x == 1 and y == 1:
        return 1 - rho
    return 1.0


@dataclass
class _Index:
    teams: list[str]
    comps: list[str]
    t: dict[str, int] = field(init=False)
    c: dict[str, int] = field(init=False)

    def __post_init__(self) -> None:
        self.t = {k: i for i, k in enumerate(self.teams)}
        self.c = {k: i for i, k in enumerate(self.comps)}


class _TeamBook:
    """Takım başına maç sayısı ve en çok oynadığı turnuva (kupa maçında seviye için)."""

    def __init__(self) -> None:
        self.n: dict[str, int] = defaultdict(int)
        self.comp_n: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))

    def add(self, team: str, comp: str) -> None:
        self.n[team] += 1
        self.comp_n[team][comp] += 1

    def home_comp(self, team: str) -> str | None:
        d = self.comp_n.get(team)
        return max(d, key=d.get) if d else None


class PoissonRatings:
    def __init__(self, results: Sequence, ref: date, decay: float = 0.003, ridge: float = 3.0,
                 rho_bounds: tuple[float, float] = (-0.2, 0.2), goals_override: Sequence[tuple[float, float]] | None = None):
        """results: Result benzeri nesneler (home, away, home_score, away_score, date, competition).
        goals_override: model girdisi olarak gerçek gol yerine kullanılacak (ör. gol+xG karışımı)."""
        rs = [r for r in results if r.date < ref]
        self.ref = ref
        self.book = _TeamBook()
        for r in rs:
            self.book.add(hkey(r), r.competition)
            self.book.add(akey(r), r.competition)
        self.idx = _Index(sorted(self.book.n), sorted({r.competition for r in rs}))
        self.n_matches = len(rs)
        if not rs:
            self.att, self.de, self.g = {}, {}, {}
            self.mu, self.home, self.rho = math.log(1.35), 0.25, 0.0
            return
        n, nc = len(self.idx.teams), len(self.idx.comps)
        hi = np.array([self.idx.t[hkey(r)] for r in rs])
        ai = np.array([self.idx.t[akey(r)] for r in rs])
        ci = np.array([self.idx.c[r.competition] for r in rs])
        hg_real = np.array([r.home_score for r in rs], float)
        ag_real = np.array([r.away_score for r in rs], float)
        if goals_override is not None:
            hg = np.array([g[0] for g in goals_override], float)
            ag = np.array([g[1] for g in goals_override], float)
        else:
            hg, ag = hg_real, ag_real
        w = time_weights([r.date for r in rs], ref, decay)
        # Turnuva seviyesi için hafif ceza (tek maçlık kupa turları uçmasın)
        comp_ridge = 0.5

        def nll(p: np.ndarray):
            att, de = p[:n], p[n:2 * n]
            g = p[2 * n:2 * n + nc]
            home, mu = p[-2], p[-1]
            llh = mu + g[ci] + home + att[hi] - de[ai]
            lla = mu + g[ci] + att[ai] - de[hi]
            lh, la = np.exp(llh), np.exp(lla)
            f = np.sum(w * (lh - hg * llh + la - ag * lla)) + ridge * (att @ att + de @ de) + comp_ridge * (g @ g)
            rh, ra = w * (lh - hg), w * (la - ag)
            grad = np.zeros_like(p)
            np.add.at(grad[:n], hi, rh)
            np.add.at(grad[:n], ai, ra)
            np.add.at(grad[n:2 * n], ai, -rh)
            np.add.at(grad[n:2 * n], hi, -ra)
            grad[:n] += 2 * ridge * att
            grad[n:2 * n] += 2 * ridge * de
            gg = np.zeros(nc)
            np.add.at(gg, ci, rh + ra)
            grad[2 * n:2 * n + nc] = gg + 2 * comp_ridge * g
            grad[-2] = rh.sum()
            grad[-1] = rh.sum() + ra.sum()
            return f, grad

        x0 = np.zeros(2 * n + nc + 2)
        x0[-1] = math.log(max(float(np.average(hg + ag, weights=w)) / 2, 0.3))
        res = minimize(nll, x0, jac=True, method="L-BFGS-B", options={"maxiter": 500})
        p = res.x
        self.att = dict(zip(self.idx.teams, p[:n], strict=False))
        self.de = dict(zip(self.idx.teams, p[n:2 * n], strict=False))
        self.g = dict(zip(self.idx.comps, p[2 * n:2 * n + nc], strict=False))
        self.home, self.mu = float(p[-2]), float(p[-1])

        lh = np.exp(self.mu + p[2 * n:2 * n + nc][ci] + self.home + p[:n][hi] - p[n:2 * n][ai])
        la = np.exp(self.mu + p[2 * n:2 * n + nc][ci] + p[:n][ai] - p[n:2 * n][hi])
        low = (hg_real <= 1) & (ag_real <= 1)
        if low.any():
            xs, ys, lhs, las, ws = hg_real[low].astype(int), ag_real[low].astype(int), lh[low], la[low], w[low]

            def rho_nll(rho: float) -> float:
                s = 0.0
                for x, y, a, b, ww in zip(xs, ys, lhs, las, ws, strict=False):
                    t = dc_tau(x, y, a, b, rho)
                    if t <= 0:
                        return 1e12
                    s -= ww * math.log(t)
                # τ'nun normalize olmamasından gelen terim (−log Σ τ·P), yaklaşık olarak ihmal edilir
                return s

            self.rho = float(minimize_scalar(rho_nll, bounds=rho_bounds, method="bounded").x)
        else:
            self.rho = 0.0

        # İlk yarı / maç sonu gol oranı
        ht = [(r.ht_home, r.ht_away, r.home_score, r.away_score, ww) for r, ww in zip(rs, w, strict=False)
              if r.ht_home is not None and r.ht_away is not None]
        if len(ht) > 50:
            num_h = sum(x[0] * x[4] for x in ht)
            num_a = sum(x[1] * x[4] for x in ht)
            den_h = sum(x[2] * x[4] for x in ht) or 1
            den_a = sum(x[3] * x[4] for x in ht) or 1
            self.ht_ratio = (min(max(num_h / den_h, 0.3), 0.6), min(max(num_a / den_a, 0.3), 0.6))
        else:
            self.ht_ratio = (0.44, 0.44)

    # ------------------------------------------------------------------
    def matches_of(self, team: str) -> int:
        return self.book.n.get(team, 0)

    def has(self, team: str, min_matches: int = 1) -> bool:
        return self.matches_of(team) >= min_matches

    def comp_level(self, competition: str, home: str, away: str) -> float:
        """Turnuva bilinmiyorsa (yeni kupa turu) takımların kendi liglerinin ortalaması."""
        if competition in self.g and self.book_count(competition) >= 10:
            return self.g[competition]
        vals = [self.g[c] for c in (self.book.home_comp(home), self.book.home_comp(away)) if c in self.g]
        return float(np.mean(vals)) if vals else 0.0

    def book_count(self, competition: str) -> int:
        return sum(d.get(competition, 0) for d in self.book.comp_n.values()) // 2

    def lambdas(self, home: str, away: str, competition: str, neutral: bool = False) -> tuple[float, float]:
        g = self.comp_level(competition, home, away)
        h = 0.0 if neutral else self.home
        lh = math.exp(self.mu + g + h + self.att.get(home, 0.0) - self.de.get(away, 0.0))
        la = math.exp(self.mu + g + self.att.get(away, 0.0) - self.de.get(home, 0.0))
        return lh, la


class LinearRatings:
    def __init__(self, results: Sequence, ref: date, decay: float = 0.006, ridge: float = 2.0,
                 default_margin_sd: float = 12.0, default_total_sd: float = 18.0):
        rs = [r for r in results if r.date < ref]
        self.ref = ref
        self.book = _TeamBook()
        for r in rs:
            self.book.add(hkey(r), r.competition)
            self.book.add(akey(r), r.competition)
        self.idx = _Index(sorted(self.book.n), sorted({r.competition for r in rs}))
        self.n_matches = len(rs)
        self.default_margin_sd, self.default_total_sd = default_margin_sd, default_total_sd
        self.margin_sd: dict[str, float] = {}
        self.total_sd: dict[str, float] = {}
        if not rs:
            self.off, self.de, self.g, self.mu, self.home = {}, {}, {}, 80.0, 2.5
            return
        n, nc = len(self.idx.teams), len(self.idx.comps)
        m = len(rs)
        # Sütunlar: off[0..n) de[n..2n) g[2n..2n+nc) home mu
        ncol = 2 * n + nc + 2
        rows, cols, vals, y = [], [], [], []
        w = time_weights([r.date for r in rs], ref, decay)
        sw = np.sqrt(w)
        for k, r in enumerate(rs):
            h, a, c = self.idx.t[hkey(r)], self.idx.t[akey(r)], self.idx.c[r.competition]
            for row, (o, d, is_home, pts) in enumerate(((h, a, 1, r.home_score), (a, h, 0, r.away_score))):
                i = 2 * k + row
                entries = [(o, 1.0), (n + d, -1.0), (2 * n + nc + 1, 1.0), (2 * n + c, 1.0)]
                if is_home:
                    entries.append((2 * n + nc, 1.0))
                for col, v in entries:
                    rows.append(i)
                    cols.append(col)
                    vals.append(v * sw[k])
                y.append(pts * sw[k])
        A = csr_matrix((vals, (rows, cols)), shape=(2 * m, ncol))
        # Ridge: takım parametreleri 'ridge', turnuva seviyeleri hafif ceza
        pen = np.zeros(ncol)
        pen[:2 * n] = math.sqrt(ridge)
        pen[2 * n:2 * n + nc] = math.sqrt(0.5)
        P = csr_matrix((pen[pen > 0], (np.arange((pen > 0).sum()), np.where(pen > 0)[0])), shape=((pen > 0).sum(), ncol))
        A2 = vstack([A, P]).tocsr()
        y2 = np.concatenate([np.array(y), np.zeros(P.shape[0])])
        x = lsqr(A2, y2, atol=1e-10, btol=1e-10, iter_lim=5000)[0]
        self.off = dict(zip(self.idx.teams, x[:n], strict=False))
        self.de = dict(zip(self.idx.teams, x[n:2 * n], strict=False))
        self.g = dict(zip(self.idx.comps, x[2 * n:2 * n + nc], strict=False))
        self.home, self.mu = float(x[2 * n + nc]), float(x[2 * n + nc + 1])

        # Turnuva bazında artık saçılımı
        res_m: dict[str, list[tuple[float, float, float]]] = defaultdict(list)
        for r, ww in zip(rs, w, strict=False):
            eh, ea = self.expected(hkey(r), akey(r), r.competition)
            res_m[r.competition].append(((r.home_score - r.away_score) - (eh - ea), (r.home_score + r.away_score) - (eh + ea), ww))
        all_m = [x for v in res_m.values() for x in v]
        glob_m = self._wsd([x[0] for x in all_m], [x[2] for x in all_m]) or default_margin_sd
        glob_t = self._wsd([x[1] for x in all_m], [x[2] for x in all_m]) or default_total_sd
        for c, v in res_m.items():
            k = len(v)
            sm = self._wsd([x[0] for x in v], [x[2] for x in v]) or glob_m
            st = self._wsd([x[1] for x in v], [x[2] for x in v]) or glob_t
            # Az maçlı turnuvada genel değere çek
            a = k / (k + 30)
            self.margin_sd[c] = a * sm + (1 - a) * glob_m
            self.total_sd[c] = a * st + (1 - a) * glob_t
        self.glob_margin_sd, self.glob_total_sd = glob_m, glob_t

    @staticmethod
    def _wsd(x: list[float], w: list[float]) -> float | None:
        if len(x) < 5:
            return None
        x, w = np.array(x), np.array(w)
        return float(math.sqrt(np.average(x ** 2, weights=w)))

    def matches_of(self, team: str) -> int:
        return self.book.n.get(team, 0)

    def has(self, team: str, min_matches: int = 1) -> bool:
        return self.matches_of(team) >= min_matches

    def comp_level(self, competition: str, home: str, away: str) -> float:
        if competition in self.g:
            return self.g[competition]
        vals = [self.g[c] for c in (self.book.home_comp(home), self.book.home_comp(away)) if c in self.g]
        return float(np.mean(vals)) if vals else 0.0

    def expected(self, home: str, away: str, competition: str, neutral: bool = False) -> tuple[float, float]:
        g = self.comp_level(competition, home, away)
        h = 0.0 if neutral else self.home
        eh = self.mu + g + h + self.off.get(home, 0.0) - self.de.get(away, 0.0)
        ea = self.mu + g + self.off.get(away, 0.0) - self.de.get(home, 0.0)
        return eh, ea

    def sds(self, competition: str) -> tuple[float, float]:
        return (self.margin_sd.get(competition, getattr(self, "glob_margin_sd", self.default_margin_sd)),
                self.total_sd.get(competition, getattr(self, "glob_total_sd", self.default_total_sd)))
