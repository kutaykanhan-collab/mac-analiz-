"""API yanıt/istek şemaları. Frontend tipleri bunlardan (OpenAPI) üretilir."""
from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, Field


class TeamOut(BaseModel):
    id: int
    name: str


class MatchSummary(BaseModel):
    id: int
    external_id: str
    sport: str
    competition: str
    competition_key: str
    country: str | None
    kickoff: datetime
    status: str
    home: TeamOut
    away: TeamOut
    home_score: int | None = None
    away_score: int | None = None
    data_quality: str | None = None
    exp_home: float | None = None
    exp_away: float | None = None
    p_home: float | None = None
    p_draw: float | None = None
    p_away: float | None = None
    p_over25: float | None = None
    p_btts: float | None = None
    best_edge: float | None = None
    is_derby: bool = False


class OddsPoint(BaseModel):
    market: str
    selection: str
    line: float | None
    price: float
    bookmaker: str
    captured_at: datetime


class MatchDetail(BaseModel):
    match: MatchSummary
    analysis: dict | None
    odds_history: list[OddsPoint]


class LegOut(BaseModel):
    id: int
    match_id: int
    home: str
    away: str
    sport: str
    competition: str
    kickoff: datetime
    market: str
    selection: str
    line: float | None
    label: str
    odds: float
    odds_estimated: bool
    p: float
    outcome: str


class CouponOut(BaseModel):
    id: int
    day: date
    strategy: str
    name: str
    risk: str
    total_odds: float
    p_hit: float
    expected_value: float
    stake_pct: float
    odds_estimated: bool
    rationale: list[str]
    status: str
    settled_odds: float | None
    source: str
    legs: list[LegOut]


class StrategyPerf(BaseModel):
    strategy: str
    name: str
    coupons: int
    settled: int
    won: int
    hit_rate: float | None
    expected_hit_rate: float | None
    roi_flat: float | None   # her kupona 1 birim
    avg_odds: float | None


class CalibrationBucket(BaseModel):
    bucket: str
    n: int
    predicted: float
    observed: float


class Performance(BaseModel):
    since: date
    strategies: list[StrategyPerf]
    calibration: list[CalibrationBucket]
    brier: float | None
    total_predictions: int


class ManualLegIn(BaseModel):
    match_id: int
    market: str
    selection: str
    line: float | None = None
    odds: float = Field(gt=1.0)
    p: float = Field(gt=0, lt=1)
    label: str


class ManualCouponIn(BaseModel):
    day: date
    name: str = "Manuel"
    risk: str = "medium"
    note: str | None = None
    legs: list[ManualLegIn] = Field(min_length=1, max_length=12)


class ApiKeyIn(BaseModel):
    provider: str = Field(pattern="^(the-odds-api|api-football|sportmonks|openweather)$")
    key: str = Field(min_length=8)
    enabled: bool = True


class ApiKeyOut(BaseModel):
    provider: str
    masked: str
    enabled: bool
    updated_at: datetime | None


class ParamsVersionOut(BaseModel):
    version: str
    active: bool
    note: str | None
    params: dict
    created_at: datetime | None


class JobRunOut(BaseModel):
    id: int
    job: str
    started_at: datetime
    finished_at: datetime | None
    ok: bool | None
    stats: dict
    error: str | None
