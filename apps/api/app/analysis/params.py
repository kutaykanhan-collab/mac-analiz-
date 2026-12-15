"""Model parametreleri.

Tüm sayılar tek yerde, versiyonlu tutulur. Admin panelinden değiştirilen değerler
`model_params` tablosuna yeni bir versiyon olarak yazılır; analiz her zaman
belirli bir versiyonla çalışır, böylece her tahmin hangi ayarla üretildiğini bilir.
"""
from __future__ import annotations

from pydantic import BaseModel, Field


class FootballParams(BaseModel):
    time_decay: float = Field(0.0030, description="Günlük ağırlık azalması (~230 gün yarı ömür)")
    ridge: float = Field(3.0, description="Takım güçlerini ortalamaya çekme cezası")
    min_team_matches: int = Field(4, description="Takımın analiz için gereken en az maç sayısı")
    max_goals: int = 10
    rho_bounds: tuple[float, float] = (-0.2, 0.2)
    sot_mix: float = Field(0.5, description="Gol modeli girdisi: gerçek gol payı (geri kalanı isabetli şuttan xG)")
    ht_ratio_default: float = Field(0.44, description="İlk yarı gol oranı (veri yoksa)")
    count_shrink_k: float = Field(6.0, description="Korner/şut/kart katsayılarını ortalamaya çekme")
    referee_shrink_k: float = 8.0


class BasketballParams(BaseModel):
    time_decay: float = 0.0060
    ridge: float = 2.0
    min_team_matches: int = 4
    default_margin_sd: float = Field(12.0, description="Veri azsa fark standart sapması")
    default_total_sd: float = Field(18.0, description="Veri azsa toplam sayı standart sapması")


class BlendParams(BaseModel):
    """Nihai olasılık = w * model + (1 - w) * piyasa (marjı temizlenmiş).

    Eski sistemin 30 haftalık geri testinde futbolda en iyi log-loss w = 0.25'te
    çıktı. Az veriyle kurulan modellerde ağırlık daha da düşürülür.
    """
    model_weight_rich: float = Field(0.25, description="Detaylı istatistikli liglerde model ağırlığı")
    model_weight_thin: float = Field(0.15, description="Yalnızca skor verisi olan liglerde")
    model_weight_cold: float = Field(0.05, description="Takımın çok az maçı varsa")
    devig_method: str = Field("power", pattern="^(proportional|power|shin)$")


class AdjustmentParams(BaseModel):
    rain_mm_threshold: float = 4.0
    rain_goal_factor: float = 0.95
    wind_kmh_threshold: float = 35.0
    wind_goal_factor: float = 0.95
    snow_goal_factor: float = 0.90
    derby_goal_factor: float = 0.95
    derby_card_factor: float = 1.25
    cup_card_factor: float = 1.10
    key_player_attack_penalty: float = Field(0.35, description="Eksik oyuncunun gol payı başına hücum düşüşü")


class CouponParams(BaseModel):
    kelly_fraction: float = Field(0.25, description="Tam Kelly'nin ne kadarı")
    max_stake_single: float = Field(0.03, description="Tek maç için banka üst sınırı")
    max_stake_combo: float = Field(0.015, description="Kombine için banka üst sınırı")
    min_leg_prob: float = 0.20
    min_odds: float = 1.15
    beam_width: int = 60
    max_legs_per_league: int = 2


class ModelParams(BaseModel):
    version: str = "2026.12-1"
    football: FootballParams = FootballParams()
    basketball: BasketballParams = BasketballParams()
    blend: BlendParams = BlendParams()
    adjust: AdjustmentParams = AdjustmentParams()
    coupon: CouponParams = CouponParams()


DEFAULT_PARAMS = ModelParams()
