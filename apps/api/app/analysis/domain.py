"""Analiz motorunun girdi/çıktı tipleri (framework'ten bağımsız)."""
from __future__ import annotations

from datetime import date, datetime
from enum import StrEnum

from pydantic import BaseModel, Field


class Sport(StrEnum):
    football = "football"
    basketball = "basketball"


class Result(BaseModel):
    """Oynanmış bir maç. Takım istatistikleri varsa (football-data) doldurulur."""
    external_id: str | None = None
    sport: Sport
    date: date
    competition: str
    home: str
    away: str
    home_score: int
    away_score: int
    home_id: str | None = None  # kaynaktaki takım kimliği (aynı adlı farklı takımları ayırır)
    away_id: str | None = None
    ht_home: int | None = None
    ht_away: int | None = None
    stats: dict[str, float] = Field(default_factory=dict)  # ör. HS, AS, HST, AST, HC, AC, HY, AY, HR, AR
    referee: str | None = None


def hkey(x) -> str:
    """Modellerde kullanılan takım anahtarı: kimlik varsa kimlik, yoksa ad."""
    return x.home_id or x.home


def akey(x) -> str:
    return x.away_id or x.away


class Odds(BaseModel):
    """Bir market seçeneğinin oranı. line: Alt/Üst, handikap çizgisi."""
    market: str
    selection: str
    price: float
    line: float | None = None
    bookmaker: str = "iddaa"


class Fixture(BaseModel):
    external_id: str
    sport: Sport
    kickoff: datetime
    competition: str
    country: str | None = None
    home: str
    away: str
    home_id: str | None = None
    away_id: str | None = None
    competition_name: str | None = None
    is_cup: bool = False
    neutral: bool = False
    mbs: int | None = None  # iddaa minimum bahis sayısı (1-4)
    odds: list[Odds] = Field(default_factory=list)
    venue_lat: float | None = None
    venue_lon: float | None = None
    referee: str | None = None


class Weather(BaseModel):
    temp_c: float | None = None
    precip_mm: float = 0.0
    wind_kmh: float = 0.0
    snow_cm: float = 0.0
    description: str | None = None


class Absence(BaseModel):
    team: str
    player: str
    reason: str  # sakatlık | ceza | diğer
    goal_share: float = 0.0  # takımın gollerindeki payı (0-1)
    shot_share: float = 0.0


class Context(BaseModel):
    """Maç dışı etkenler: hava, derbi, eksikler. Hepsi opsiyonel."""
    weather: Weather | None = None
    is_derby: bool = False
    derby_name: str | None = None
    importance: float = 1.0
    absences: list[Absence] = Field(default_factory=list)


class Factor(BaseModel):
    """Açıklanabilirlik: tahmine etki eden her düzeltme kayıt altına alınır."""
    name: str
    target: str  # goals_home | goals_away | goals | cards | corners ...
    multiplier: float
    reason: str


class MarketPrediction(BaseModel):
    market: str           # 1X2, DC, OU, BTTS, HT_OU, CORNERS_OU, CARDS_OU, SHOTS_OU, SOT_OU, ML, SPREAD, TOTAL, CS ...
    selection: str        # 1, X, 2, Üst, Alt, Var, Yok, 2-1 ...
    line: float | None = None
    p_model: float
    p_market: float | None = None
    p_final: float
    odds: float | None = None
    fair_odds: float
    edge: float | None = None  # p_final * odds - 1
    has_odds: bool = False

    @property
    def key(self) -> str:
        return f"{self.market}|{self.selection}|{self.line if self.line is not None else ''}"


class Distribution(BaseModel):
    """Korner/kart/şut gibi sayılar için beklenen değer ve olasılık aralığı."""
    stat: str
    exp_home: float
    exp_away: float
    exp_total: float
    interval_60: tuple[int, int]
    dispersion: float
    pmf_total: list[float] = Field(default_factory=list)


class MatchAnalysis(BaseModel):
    fixture: Fixture
    model_version: str
    data_quality: str  # rich | thin | cold | odds_only | none
    exp_home: float | None = None  # gol veya sayı
    exp_away: float | None = None
    score_matrix: list[list[float]] | None = None
    top_scores: list[tuple[str, float]] = Field(default_factory=list)
    markets: list[MarketPrediction] = Field(default_factory=list)
    distributions: list[Distribution] = Field(default_factory=list)
    factors: list[Factor] = Field(default_factory=list)
    form: dict | None = None
    h2h: list[dict] = Field(default_factory=list)
    profiles: dict | None = None  # {"home": TeamProfile, "away": TeamProfile} (teamstats)
    recommendations: list[dict] = Field(default_factory=list)  # maç sayfasındaki öneriler
    insights: list[str] = Field(default_factory=list)          # maç öncesi notlar
    notes: list[str] = Field(default_factory=list)

    def market(self, market: str, selection: str, line: float | None = None) -> MarketPrediction | None:
        for m in self.markets:
            if m.market == market and m.selection == selection and (line is None or m.line == line):
                return m
        return None
