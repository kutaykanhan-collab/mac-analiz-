"""Kupon stratejileri. Her strateji ayak sayısı, oran aralığı ve ayak filtresiyle tanımlanır.

objective_odds_weight (λ): kombinasyon puanı = Σ log p + λ · Σ log oran
  λ = 0  -> tutma olasılığını maksimize et (oran aralığı içinde)
  λ = 1  -> beklenen değeri (p × oran) maksimize et
"""
from __future__ import annotations

from pydantic import BaseModel


class Strategy(BaseModel):
    key: str
    name: str
    risk: str                     # low | medium | high
    description: str
    legs_min: int
    legs_max: int
    total_odds_min: float
    total_odds_max: float
    leg_p_min: float
    leg_odds_min: float = 1.15
    leg_odds_max: float = 6.0
    min_edge: float | None = None  # ayak başına en az edge = p·oran − 1 (None: kontrol yok)
    # Modelin piyasadan ne kadar iyimser olduğu: p_final − p_piyasa (marjı temizlenmiş).
    # iddaa marjı yüksek (1X2'de ~%15-20) olduğundan edge çoğu zaman negatiftir; ayak
    # seçiminde asıl sinyal modelin piyasadan ayrıştığı yönlerdir.
    min_lift: float | None = None
    sports: list[str] | None = None
    markets: list[str] | None = None
    real_odds_only: bool = True
    require_both_sports: bool = False
    objective_odds_weight: float = 0.0


# Geri test notu (45 gün, ~24.800 iddaa seçimi): modelin piyasadan iyimser olduğu seçimleri
# ("lift") tercih etmek getiriyi iyileştirmedi, olasılığı yüksek seçimler en az kaybettirdi
# (favori-sürpriz yanlılığı). Bu yüzden yalnızca Güvenli stratejide hafif bir lift koşulu kaldı
# ve amaç fonksiyonları olasılığa ağırlık verir. Bkz. docs/BACKTEST.md
GOAL_MARKETS = ["1X2", "DC", "OU", "BTTS", "DNB", "HT_OU", "ML", "SPREAD", "TOTAL"]

STRATEGIES: list[Strategy] = [
    Strategy(key="guvenli", name="Güvenli", risk="low",
             description="Yüksek olasılıklı 2-3 seçim, düşük toplam oran.",
             legs_min=2, legs_max=3, total_odds_min=1.6, total_odds_max=2.8, leg_p_min=0.66,
             leg_odds_max=1.75, min_lift=-0.005, markets=GOAL_MARKETS, objective_odds_weight=0.3),
    Strategy(key="dengeli", name="Dengeli", risk="medium",
             description="Olasılık ve getiri dengesi, 3-4 seçim.",
             legs_min=3, legs_max=4, total_odds_min=3.0, total_odds_max=7.5, leg_p_min=0.45,
             leg_odds_max=2.6, markets=GOAL_MARKETS, objective_odds_weight=0.4),
    Strategy(key="yuksek", name="Yüksek getiri", risk="high",
             description="Model ile piyasanın en çok ayrıştığı seçimler, 4-6 ayak.",
             legs_min=4, legs_max=6, total_odds_min=8.0, total_odds_max=35.0, leg_p_min=0.28,
             leg_odds_max=4.5, markets=GOAL_MARKETS, objective_odds_weight=0.6),
    Strategy(key="futbol", name="Sadece futbol", risk="medium",
             description="Futbol, 3 seçim, gol marketleri.", sports=["football"],
             legs_min=3, legs_max=3, total_odds_min=2.5, total_odds_max=6.0, leg_p_min=0.50,
             leg_odds_max=2.4, markets=["1X2", "DC", "OU", "BTTS"], objective_odds_weight=0.4),
    Strategy(key="basketbol", name="Sadece basketbol", risk="medium",
             description="Basketbol maç sonucu / toplam sayı. Oran yoksa adil oran gösterilir.",
             sports=["basketball"], legs_min=2, legs_max=3, total_odds_min=1.8, total_odds_max=6.0,
             leg_p_min=0.60, leg_odds_max=2.2, markets=["ML", "SPREAD", "TOTAL"], real_odds_only=False,
             objective_odds_weight=0.3),
    Strategy(key="karisik", name="Karışık", risk="medium",
             description="Futbol + basketbol karışık 3-4 seçim.", require_both_sports=True,
             legs_min=3, legs_max=4, total_odds_min=2.5, total_odds_max=8.0, leg_p_min=0.55,
             leg_odds_max=2.2, markets=GOAL_MARKETS, real_odds_only=False, objective_odds_weight=0.5),
    Strategy(key="korner_kart", name="Korner & kart", risk="medium",
             description="Korner ve kart Alt/Üst. iddaa'da bu marketler için oranı kendin kontrol et.",
             sports=["football"], legs_min=2, legs_max=3, total_odds_min=2.0, total_odds_max=6.0, leg_p_min=0.58,
             leg_odds_max=2.3, markets=["CORNERS_OU", "CARDS_OU"], real_odds_only=False, objective_odds_weight=0.3),
]

STRATEGY_BY_KEY = {s.key: s for s in STRATEGIES}
