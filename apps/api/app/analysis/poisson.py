"""Skor matrisi ve gol marketleri (Dixon-Coles düzeltmeli Poisson)."""
from __future__ import annotations

import math

import numpy as np
from scipy.optimize import minimize
from scipy.stats import poisson

from .ratings import dc_tau

OU_LINES = (0.5, 1.5, 2.5, 3.5, 4.5)


def score_matrix(lh: float, la: float, rho: float = 0.0, max_goals: int = 10) -> np.ndarray:
    k = np.arange(max_goals + 1)
    m = np.outer(poisson.pmf(k, lh), poisson.pmf(k, la))
    for x in (0, 1):
        for y in (0, 1):
            m[x, y] *= max(dc_tau(x, y, lh, la, rho), 0.0)
    return m / m.sum()


def goal_probs(m: np.ndarray) -> dict[str, float]:
    """Skor matrisinden market olasılıkları. Anahtar: 'MARKET|SEÇİM|ÇİZGİ'."""
    i, j = np.indices(m.shape)
    tot = i + j
    p1, px, p2 = m[i > j].sum(), m[i == j].sum(), m[i < j].sum()
    btts = m[(i > 0) & (j > 0)].sum()
    out = {
        "1X2|1|": p1, "1X2|X|": px, "1X2|2|": p2,
        "DC|1X|": p1 + px, "DC|X2|": px + p2, "DC|12|": p1 + p2,
        "BTTS|Var|": btts, "BTTS|Yok|": 1 - btts,
        "DNB|1|": p1 / max(p1 + p2, 1e-12), "DNB|2|": p2 / max(p1 + p2, 1e-12),
    }
    for line in OU_LINES:
        over = m[tot > line].sum()
        out[f"OU|Üst|{line}"] = over
        out[f"OU|Alt|{line}"] = 1 - over
    for line in (0.5, 1.5, 2.5):
        oh, oa = m[i > line].sum(), m[j > line].sum()
        out[f"HOME_OU|Üst|{line}"] = oh
        out[f"HOME_OU|Alt|{line}"] = 1 - oh
        out[f"AWAY_OU|Üst|{line}"] = oa
        out[f"AWAY_OU|Alt|{line}"] = 1 - oa
    # Handikap (Avrupa tipi, -1 / +1): ev -1 kazanır = en az 2 fark
    out["EH|1|-1"] = m[i - j >= 2].sum()
    out["EH|X|-1"] = m[i - j == 1].sum()
    out["EH|2|-1"] = m[i - j <= 0].sum()
    out["BTTS_OU|Var-Üst|2.5"] = m[(i > 0) & (j > 0) & (tot > 2.5)].sum()
    out["1X2_OU|1-Üst|2.5"] = m[(i > j) & (tot > 2.5)].sum()
    out["1X2_OU|2-Üst|2.5"] = m[(i < j) & (tot > 2.5)].sum()
    return {k: float(v) for k, v in out.items()}


def exact_scores(m: np.ndarray, top: int = 8) -> list[tuple[str, float]]:
    n = min(m.shape[0], 7)
    flat = [(f"{a}-{b}", float(m[a, b])) for a in range(n) for b in range(n)]
    flat.sort(key=lambda t: -t[1])
    return flat[:top]


def fit_lambdas_to_targets(lh0: float, la0: float, rho: float, sup: float | None = None,
                           over25: float | None = None, max_goals: int = 10) -> tuple[float, float]:
    """Gol beklentilerini hedef olasılıklara oturtur.

    sup = P(1) − P(2), over25 = P(2.5 Üst). Model+piyasa karışımı 1X2 ve Alt/Üst
    olasılıkları hedeflenir; böylece KG, skor, handikap gibi türev marketler de
    karışımla tutarlı olur. Hedef yoksa toplam gol modeldeki gibi kalır.
    """
    def loss(x: np.ndarray) -> float:
        lh, la = math.exp(x[0]), math.exp(x[1])
        m = score_matrix(lh, la, rho, max_goals)
        i, j = np.indices(m.shape)
        e = 0.0
        if sup is not None:
            e += ((m[i > j].sum() - m[i < j].sum()) - sup) ** 2
        if over25 is not None:
            e += (m[(i + j) > 2.5].sum() - over25) ** 2
        else:
            e += 0.02 * ((lh + la) - (lh0 + la0)) ** 2
        if sup is None:
            e += 0.02 * ((lh - la) - (lh0 - la0)) ** 2
        return e

    r = minimize(loss, [math.log(max(lh0, 0.05)), math.log(max(la0, 0.05))], method="Nelder-Mead",
                 options={"xatol": 1e-4, "fatol": 1e-9, "maxiter": 400})
    return math.exp(r.x[0]), math.exp(r.x[1])
