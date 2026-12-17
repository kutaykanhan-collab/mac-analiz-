"""Kasa planları: rolling (zincir) ve piramit.

Rolling (zincir): Her gün tek bir düşük-orta oranlı seçim oynanır; kazanınca bütün dönüş
ertesi günün seçimine yatırılır. Hedef adım sayısına ulaşınca zincir kapanır, bir kayıpta
zincir biter ve baştan başlanır.

Piramit: Zincirle aynı, ama her kazançta kârın bir kısmı (ör. %50) kasaya ayrılır, kalanı
devreder. Bir kayıpta yalnızca masadaki para gider; kasaya ayrılan kalır. Zincirin tamamı
tutmasa da para kazanılabilir; karşılığında hepsi tutarsa dönüş daha düşüktür.

Hesaplar kesindir: zincir ilk kayıpta bittiği için N adımlık zincirin N+1 olası sonu vardır.
Not: Hiçbir kasa planı seçimlerin beklenen değerini değiştirmez; yalnızca sonuçların
dağılımını değiştirir. Adım başına beklenen dönüş p×oran'dır ve zincirde çarpılarak büyür
ya da küçülür.
"""
from __future__ import annotations

import math


def plan(odds: list[float], probs: list[float], stake: float = 100.0, bank_frac: float = 0.0) -> dict:
    """Zincirin olası sonları, beklenen dönüş ve adım tablosu.

    bank_frac=0 → saf rolling; 0<bank_frac<1 → piramit (kârın bu kadarı kasaya ayrılır).
    """
    if len(odds) != len(probs) or not odds:
        raise ValueError("Adım sayısı uyuşmuyor")
    if not 0 <= bank_frac < 1:
        raise ValueError("bank_frac 0 ile 1 arasında olmalı")
    balance, banked, reach = stake, 0.0, 1.0
    steps, ends = [], []
    for i, (o, p) in enumerate(zip(odds, probs, strict=True)):
        # bu adımda kayıp: masadaki para gider, kasa kalır
        ends.append({"end": f"{i + 1}. adımda kayıp", "steps_won": i, "probability": reach * (1 - p),
                     "return": banked})
        profit = balance * (o - 1)
        banked += profit * bank_frac
        balance += profit * (1 - bank_frac)
        reach *= p
        steps.append({"step": i + 1, "odds": o, "p": p, "reach": reach, "on_table": balance, "banked": banked,
                      "total_if_stop": balance + banked})
    ends.append({"end": "zincir tamamlandı", "steps_won": len(odds), "probability": reach,
                 "return": balance + banked})
    ev = sum(e["probability"] * e["return"] for e in ends)
    return {
        "stake": stake, "bank_frac": bank_frac, "steps": steps, "ends": ends,
        "p_complete": reach, "max_return": balance + banked,
        "expected_return": ev, "roi": ev / stake - 1,
        "p_profit": sum(e["probability"] for e in ends if e["return"] > stake),
        "p_any_return": sum(e["probability"] for e in ends if e["return"] > 0),
    }


def steps_for_target(odds: float, target_multiple: float) -> int:
    """Sabit oranla hedef katsayıya ulaşmak için gereken adım sayısı."""
    return max(1, math.ceil(math.log(target_multiple) / math.log(odds)))


def pick_rolling_leg(coupons: list[dict], now_iso: str, lo: float = 1.40, hi: float = 1.85,
                     min_p: float = 0.60) -> dict | None:
    """Günün seçimleri arasından zincire uygun tek seçim: güç önce, sonra olasılık.

    Tekli önerilerden başlanır; yoksa güvenli/dengeli kupon ayaklarından aranır. Maç başlamış
    olmamalı (ISO saat karşılaştırması aynı saat diliminde yapılır).
    """
    cands = []
    for c in coupons:
        if c.get("legs") and c["legs"][0].get("sport", "football") != "football":
            continue
        for l in c.get("legs", []):
            if not (lo <= l["odds"] <= hi) or l["p"] < min_p or l.get("odds_estimated") or l["kickoff"] <= now_iso:
                continue
            prio = 1 if c.get("kind") == "tekli" else 0
            cands.append(((l.get("strength") or 0, prio, l["p"]), l))
    if not cands:
        return None
    cands.sort(key=lambda x: x[0], reverse=True)
    return cands[0][1]


# ------------------------------------------------------------------ Kelly ve kasa riski
def kelly_fraction(p: float, odds: float) -> float:
    """Tek bahis için tam Kelly: f* = (p·o − 1)/(o − 1); negatifse 0."""
    if odds <= 1:
        return 0.0
    return max(0.0, (p * odds - 1) / (odds - 1))


def simultaneous_kelly(bets: list[tuple[float, float]], iters: int = 400, max_total: float = 0.95) -> list[float]:
    """Aynı anda oynanan bağımsız bahisler için beklenen log-büyümeyi en çoklayan oranlar.

    Tek tek Kelly'leri toplamak aşırı büyük toplam risk verir; burada 2^n sonucun hepsi
    üzerinden E[log(1 + Σ f_i·r_i)] koordinat koordinat (Newton adımlarıyla) en çoklanır.
    n ≤ 12 için kesin. bets: (olasılık, oran) çiftleri.
    """
    from itertools import product as _product

    n = len(bets)
    if n == 0:
        return []
    if n > 12:
        raise ValueError("En fazla 12 bahis")
    f = [kelly_fraction(p, o) / n for p, o in bets]
    outcomes = []
    for w in _product((0, 1), repeat=n):
        pr = math.prod(bets[i][0] if w[i] else 1 - bets[i][0] for i in range(n))
        r = [(bets[i][1] - 1) if w[i] else -1.0 for i in range(n)]
        outcomes.append((pr, r))
    for _ in range(iters):
        moved = 0.0
        for i in range(n):
            if kelly_fraction(*bets[i]) == 0:
                f[i] = 0.0
                continue
            g = h = 0.0
            for pr, r in outcomes:
                w = 1 + sum(f[j] * r[j] for j in range(n))
                g += pr * r[i] / w
                h -= pr * r[i] ** 2 / w ** 2
            new = min(max(f[i] - g / h, 0.0), 0.99)
            others = sum(f) - f[i]
            new = min(new, max(0.0, max_total - others))
            moved = max(moved, abs(new - f[i]))
            f[i] = new
        if moved < 1e-9:
            break
    return f


def drawdown_probability(fraction_of_kelly: float, keep: float) -> float:
    """Kesirli Kelly ile kasanın bir gün başlangıcın `keep` katına (ör. 0.5) düşme olasılığı.

    Sürekli yaklaşımla P = keep^(2/c − 1) (Thorp). Tam Kelly'de yarıya düşme olasılığı %50,
    yarım Kelly'de %12.5, çeyrek Kelly'de %0.8. Model olasılıkları doğruysa geçerlidir.
    """
    c = fraction_of_kelly
    if c <= 0:
        return 0.0
    if c >= 2:
        return 1.0
    return keep ** (2 / c - 1)


def growth_rate(p: float, odds: float, f: float) -> float:
    """Bahis başına beklenen log-büyüme: p·ln(1+f(o−1)) + (1−p)·ln(1−f)."""
    if f >= 1:
        return -math.inf
    return p * math.log1p(f * (odds - 1)) + (1 - p) * math.log1p(-f)
