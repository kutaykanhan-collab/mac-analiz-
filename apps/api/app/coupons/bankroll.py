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
