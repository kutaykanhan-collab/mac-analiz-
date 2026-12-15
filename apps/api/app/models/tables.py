"""PostgreSQL şeması (SQLAlchemy 2). Alembic migration'ları buradan üretilir."""
from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..core.db import Base

JSONType = JSON().with_variant(JSONB(), "postgresql")


class Competition(Base):
    __tablename__ = "competitions"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(64), unique=True, index=True)   # ör. fo:2861, fd:E0
    sport: Mapped[str] = mapped_column(String(16), index=True)
    name: Mapped[str] = mapped_column(String(200))
    country: Mapped[str | None] = mapped_column(String(100))
    is_cup: Mapped[bool] = mapped_column(Boolean, default=False)


class Team(Base):
    __tablename__ = "teams"
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(64), unique=True, index=True)   # ör. mk1:31
    sport: Mapped[str] = mapped_column(String(16), index=True)
    name: Mapped[str] = mapped_column(String(200), index=True)
    stats_name: Mapped[str | None] = mapped_column(String(200))            # football-data karşılığı
    venue_lat: Mapped[float | None] = mapped_column(Float)
    venue_lon: Mapped[float | None] = mapped_column(Float)


class Match(Base):
    __tablename__ = "matches"
    id: Mapped[int] = mapped_column(primary_key=True)
    external_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    sport: Mapped[str] = mapped_column(String(16), index=True)
    competition_id: Mapped[int] = mapped_column(ForeignKey("competitions.id"), index=True)
    home_team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"), index=True)
    away_team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"), index=True)
    kickoff: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    status: Mapped[str] = mapped_column(String(16), default="scheduled")    # scheduled | live | finished | postponed
    home_score: Mapped[int | None] = mapped_column(Integer)
    away_score: Mapped[int | None] = mapped_column(Integer)
    ht_home: Mapped[int | None] = mapped_column(Integer)
    ht_away: Mapped[int | None] = mapped_column(Integer)
    is_derby: Mapped[bool] = mapped_column(Boolean, default=False)
    referee: Mapped[str | None] = mapped_column(String(120))
    stats: Mapped[dict] = mapped_column(JSONType, default=dict)            # korner, kart, şut...
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    competition: Mapped[Competition] = relationship()
    home_team: Mapped[Team] = relationship(foreign_keys=[home_team_id])
    away_team: Mapped[Team] = relationship(foreign_keys=[away_team_id])


class OddsSnapshot(Base):
    """Oranlar her çekimde yeni satır olarak saklanır: oran hareketi izlenebilir."""
    __tablename__ = "odds_snapshots"
    id: Mapped[int] = mapped_column(primary_key=True)
    match_id: Mapped[int] = mapped_column(ForeignKey("matches.id", ondelete="CASCADE"), index=True)
    bookmaker: Mapped[str] = mapped_column(String(40))
    market: Mapped[str] = mapped_column(String(32))
    selection: Mapped[str] = mapped_column(String(32))
    line: Mapped[float | None] = mapped_column(Float)
    price: Mapped[float] = mapped_column(Float)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)


class WeatherSnapshot(Base):
    __tablename__ = "weather_snapshots"
    id: Mapped[int] = mapped_column(primary_key=True)
    match_id: Mapped[int] = mapped_column(ForeignKey("matches.id", ondelete="CASCADE"), index=True)
    temp_c: Mapped[float | None] = mapped_column(Float)
    precip_mm: Mapped[float] = mapped_column(Float, default=0)
    wind_kmh: Mapped[float] = mapped_column(Float, default=0)
    snow_cm: Mapped[float] = mapped_column(Float, default=0)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Absence(Base):
    __tablename__ = "absences"
    id: Mapped[int] = mapped_column(primary_key=True)
    match_id: Mapped[int] = mapped_column(ForeignKey("matches.id", ondelete="CASCADE"), index=True)
    team_id: Mapped[int] = mapped_column(ForeignKey("teams.id"))
    player: Mapped[str] = mapped_column(String(120))
    reason: Mapped[str] = mapped_column(String(32))
    goal_share: Mapped[float] = mapped_column(Float, default=0)
    source: Mapped[str] = mapped_column(String(32), default="manual")


class ModelParamsVersion(Base):
    __tablename__ = "model_params"
    id: Mapped[int] = mapped_column(primary_key=True)
    version: Mapped[str] = mapped_column(String(40), unique=True)
    params: Mapped[dict] = mapped_column(JSONType)
    active: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Analysis(Base):
    """Maç başına tam analiz (skor matrisi, dağılımlar, form, notlar) JSON olarak."""
    __tablename__ = "analyses"
    __table_args__ = (UniqueConstraint("match_id", "model_version"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    match_id: Mapped[int] = mapped_column(ForeignKey("matches.id", ondelete="CASCADE"), index=True)
    model_version: Mapped[str] = mapped_column(String(40))
    data_quality: Mapped[str] = mapped_column(String(16), index=True)
    exp_home: Mapped[float | None] = mapped_column(Float)
    exp_away: Mapped[float | None] = mapped_column(Float)
    payload: Mapped[dict] = mapped_column(JSONType)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Prediction(Base):
    """Market bazında olasılıklar: value filtreleri ve kalibrasyon raporu bu tablodan çalışır."""
    __tablename__ = "predictions"
    id: Mapped[int] = mapped_column(primary_key=True)
    analysis_id: Mapped[int] = mapped_column(ForeignKey("analyses.id", ondelete="CASCADE"), index=True)
    match_id: Mapped[int] = mapped_column(ForeignKey("matches.id", ondelete="CASCADE"), index=True)
    market: Mapped[str] = mapped_column(String(32), index=True)
    selection: Mapped[str] = mapped_column(String(32))
    line: Mapped[float | None] = mapped_column(Float)
    p_model: Mapped[float] = mapped_column(Float)
    p_market: Mapped[float | None] = mapped_column(Float)
    p_final: Mapped[float] = mapped_column(Float)
    odds: Mapped[float | None] = mapped_column(Float)
    fair_odds: Mapped[float] = mapped_column(Float)
    edge: Mapped[float | None] = mapped_column(Float, index=True)
    outcome: Mapped[str | None] = mapped_column(String(10))   # won | lost | void (maç bitince)


class Coupon(Base):
    __tablename__ = "coupons"
    id: Mapped[int] = mapped_column(primary_key=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    strategy: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(80))
    risk: Mapped[str] = mapped_column(String(10), index=True)
    total_odds: Mapped[float] = mapped_column(Float)
    p_hit: Mapped[float] = mapped_column(Float)
    expected_value: Mapped[float] = mapped_column(Float)
    stake_pct: Mapped[float] = mapped_column(Float)
    odds_estimated: Mapped[bool] = mapped_column(Boolean, default=False)
    rationale: Mapped[list] = mapped_column(JSONType, default=list)
    model_version: Mapped[str] = mapped_column(String(40))
    source: Mapped[str] = mapped_column(String(10), default="auto")   # auto | manual
    status: Mapped[str] = mapped_column(String(10), default="pending", index=True)  # pending | won | lost | void
    settled_odds: Mapped[float | None] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    legs: Mapped[list[CouponLeg]] = relationship(back_populates="coupon", cascade="all, delete-orphan",
                                                 order_by="CouponLeg.id")


class CouponLeg(Base):
    __tablename__ = "coupon_legs"
    id: Mapped[int] = mapped_column(primary_key=True)
    coupon_id: Mapped[int] = mapped_column(ForeignKey("coupons.id", ondelete="CASCADE"), index=True)
    match_id: Mapped[int] = mapped_column(ForeignKey("matches.id"), index=True)
    market: Mapped[str] = mapped_column(String(32))
    selection: Mapped[str] = mapped_column(String(32))
    line: Mapped[float | None] = mapped_column(Float)
    label: Mapped[str] = mapped_column(String(200))
    odds: Mapped[float] = mapped_column(Float)
    odds_estimated: Mapped[bool] = mapped_column(Boolean, default=False)
    p: Mapped[float] = mapped_column(Float)
    outcome: Mapped[str] = mapped_column(String(10), default="pending")
    coupon: Mapped[Coupon] = relationship(back_populates="legs")
    match: Mapped[Match] = relationship()


class ApiKey(Base):
    __tablename__ = "api_keys"
    id: Mapped[int] = mapped_column(primary_key=True)
    provider: Mapped[str] = mapped_column(String(40), unique=True)
    encrypted_key: Mapped[str] = mapped_column(Text)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())


class JobRun(Base):
    __tablename__ = "job_runs"
    id: Mapped[int] = mapped_column(primary_key=True)
    job: Mapped[str] = mapped_column(String(40), index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    ok: Mapped[bool | None] = mapped_column(Boolean)
    stats: Mapped[dict] = mapped_column(JSONType, default=dict)
    error: Mapped[str | None] = mapped_column(Text)
