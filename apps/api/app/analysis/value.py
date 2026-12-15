"""Piyasa oranlarından olasılık çıkarma, value (edge) ve Kelly hesabı."""
from __future__ import annotations

import math
from collections.abc import Sequence

from scipy.optimize import brentq


def implied(odds: Sequence[float]) -> list[float]:
    return [1.0 / o for o in odds]


def overround(odds: Sequence[float]) -> float:
    """Bahis şirketinin marjı: ters oranların toplamı - 1."""
    return sum(implied(odds)) - 1.0


def devig(odds: Sequence[float], method: str = "power") -> list[float]:
    """Marjı temizlenmiş (adil) olasılıklar. Toplamları 1'dir.

    proportional: 1/oran değerleri toplamla bölünür. Basit ama favori/sürpriz
                  yanlılığını düzeltmez.
    power:        p_i = (1/o_i)^k, k toplam 1 olacak şekilde seçilir. Uzun oranlardaki
                  fazla marjı daha çok kırpar; pratikte proportional'dan isabetli.
    shin:         Shin (1993) modeli; içeriden bilgi payı z tahmin edilir.
    """
    if len(odds) < 2 or any(o <= 1.0 for o in odds):
        raise ValueError("En az iki geçerli (> 1.0) oran gerekli")
    q = implied(odds)
    s = sum(q)
    if method == "proportional" or s <= 1.0:
        return [x / s for x in q]
    if method == "power":
        def f(k):
            return sum(x ** k for x in q) - 1.0
        k = brentq(f, 1.0, 50.0)
        p = [x ** k for x in q]
        t = sum(p)
        return [x / t for x in p]
    if method == "shin":
        def probs(z: float) -> list[float]:
            return [(math.sqrt(z * z + 4 * (1 - z) * x * x / s) - z) / (2 * (1 - z)) for x in q]
        z = brentq(lambda z: sum(probs(z)) - 1.0, 0.0, 0.4)
        p = probs(z)
        t = sum(p)
        return [x / t for x in p]
    raise ValueError(f"Bilinmeyen yöntem: {method}")


def blend(p_model: float, p_market: float | None, model_weight: float) -> float:
    """Model ve piyasa olasılığının ağırlıklı ortalaması (piyasa yoksa model)."""
    if p_market is None:
        return p_model
    return model_weight * p_model + (1.0 - model_weight) * p_market


def edge(p: float, odds: float) -> float:
    """Beklenen getiri: 1 birim yatırımda ortalama kâr. > 0 ise value."""
    return p * odds - 1.0


def fair_odds(p: float) -> float:
    return 1.0 / max(p, 1e-9)


def kelly(p: float, odds: float, fraction: float = 0.25, cap: float = 0.03) -> float:
    """Kesirli Kelly: banka yüzdesi olarak stake.

    Tam Kelly f* = (b·p − q) / b, b = oran − 1. Tahmin hatası yüzünden tam Kelly
    pratikte çok agresiftir; varsayılan çeyrek Kelly ve üst sınır uygulanır.
    Negatif ya da sıfır edge'de 0 döner.
    """
    b = odds - 1.0
    if b <= 0:
        return 0.0
    f = (b * p - (1.0 - p)) / b
    if f <= 0:
        return 0.0
    return round(min(f * fraction, cap), 4)
