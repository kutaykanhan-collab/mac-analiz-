"""Herkese açık uçlar: maçlar, kuponlar, performans."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, aliased, selectinload

from ..core.db import get_db
from ..models import tables as t
from ..schemas.api import (
    CalibrationBucket,
    CouponOut,
    LegOut,
    MatchDetail,
    MatchSummary,
    OddsPoint,
    Performance,
    StrategyPerf,
    TeamOut,
)

router = APIRouter(prefix="/api", tags=["public"])
TZ = ZoneInfo("Europe/Istanbul")


def _today() -> date:
    return datetime.now(TZ).date()


def _summary(m: t.Match, a: t.Analysis | None) -> MatchSummary:
    out = MatchSummary(
        id=m.id, external_id=m.external_id, sport=m.sport, competition=m.competition.name,
        competition_key=m.competition.key, country=m.competition.country, kickoff=m.kickoff, status=m.status,
        home=TeamOut(id=m.home_team.id, name=m.home_team.name), away=TeamOut(id=m.away_team.id, name=m.away_team.name),
        home_score=m.home_score, away_score=m.away_score, is_derby=m.is_derby,
    )
    if a is not None:
        out.data_quality, out.exp_home, out.exp_away = a.data_quality, a.exp_home, a.exp_away
        best = None
        for mk in a.payload.get("markets", []):
            key = (mk["market"], mk["selection"], mk.get("line"))
            pf = mk["p_final"]
            if key == ("1X2", "1", None) or key == ("ML", "1", None):
                out.p_home = pf
            elif key == ("1X2", "X", None):
                out.p_draw = pf
            elif key == ("1X2", "2", None) or key == ("ML", "2", None):
                out.p_away = pf
            elif key == ("OU", "Üst", 2.5):
                out.p_over25 = pf
            elif key == ("BTTS", "Var", None):
                out.p_btts = pf
            if mk.get("edge") is not None and (best is None or mk["edge"] > best):
                best = mk["edge"]
        out.best_edge = best
        out.is_derby = out.is_derby or any(f.get("name") == "Derbi" for f in a.payload.get("factors", []))
    return out


def _latest_analyses(db: Session, match_ids: list[int]) -> dict[int, t.Analysis]:
    if not match_ids:
        return {}
    rows = db.scalars(select(t.Analysis).where(t.Analysis.match_id.in_(match_ids))
                      .order_by(t.Analysis.created_at)).all()
    return {r.match_id: r for r in rows}  # son yazılan kazanır


@router.get("/health")
def health() -> dict:
    return {"ok": True, "time": datetime.now(TZ).isoformat()}


@router.get("/matches", response_model=list[MatchSummary])
def matches(day: date | None = None, sport: str | None = None, competition: str | None = None,
            quality: str | None = Query(None, description="rich | thin | cold | odds_only | none"),
            q: str | None = None, db: Session = Depends(get_db)) -> list[MatchSummary]:
    day = day or _today()
    stmt = (select(t.Match).options(selectinload(t.Match.competition), selectinload(t.Match.home_team),
                                    selectinload(t.Match.away_team))
            .where(t.Match.day == day).order_by(t.Match.kickoff))
    if sport:
        stmt = stmt.where(t.Match.sport == sport)
    rows = db.scalars(stmt).all()
    if competition:
        rows = [m for m in rows if m.competition.key == competition]
    if q:
        ql = q.lower()
        rows = [m for m in rows if ql in m.home_team.name.lower() or ql in m.away_team.name.lower()
                or ql in m.competition.name.lower()]
    an = _latest_analyses(db, [m.id for m in rows])
    out = [_summary(m, an.get(m.id)) for m in rows]
    if quality:
        out = [m for m in out if m.data_quality == quality]
    return out


@router.get("/matches/{match_id}", response_model=MatchDetail)
def match_detail(match_id: int, db: Session = Depends(get_db)) -> MatchDetail:
    m = db.get(t.Match, match_id)
    if m is None:
        raise HTTPException(404, "Maç bulunamadı")
    a = _latest_analyses(db, [m.id]).get(m.id)
    odds = db.scalars(select(t.OddsSnapshot).where(t.OddsSnapshot.match_id == m.id)
                      .order_by(t.OddsSnapshot.captured_at)).all()
    return MatchDetail(match=_summary(m, a), analysis=a.payload if a else None,
                       odds_history=[OddsPoint(market=o.market, selection=o.selection, line=o.line, price=o.price,
                                               bookmaker=o.bookmaker, captured_at=o.captured_at) for o in odds])


def _coupon_out(c: t.Coupon) -> CouponOut:
    legs = [LegOut(id=l.id, match_id=l.match_id, home=l.match.home_team.name, away=l.match.away_team.name,
                   sport=l.match.sport, competition=l.match.competition.name, kickoff=l.match.kickoff,
                   market=l.market, selection=l.selection, line=l.line, label=l.label, odds=l.odds,
                   odds_estimated=l.odds_estimated, p=l.p, outcome=l.outcome) for l in c.legs]
    return CouponOut(id=c.id, day=c.day, strategy=c.strategy, name=c.name, risk=c.risk, total_odds=c.total_odds,
                     p_hit=c.p_hit, expected_value=c.expected_value, stake_pct=c.stake_pct,
                     odds_estimated=c.odds_estimated, rationale=c.rationale or [], status=c.status,
                     settled_odds=c.settled_odds, source=c.source, legs=legs)


def _coupon_query():
    return select(t.Coupon).options(
        selectinload(t.Coupon.legs).selectinload(t.CouponLeg.match).selectinload(t.Match.home_team),
        selectinload(t.Coupon.legs).selectinload(t.CouponLeg.match).selectinload(t.Match.away_team),
        selectinload(t.Coupon.legs).selectinload(t.CouponLeg.match).selectinload(t.Match.competition))


@router.get("/coupons", response_model=list[CouponOut])
def coupons(day: date | None = None, risk: str | None = None, strategy: str | None = None,
            sport: str | None = None, market: str | None = None, db: Session = Depends(get_db)) -> list[CouponOut]:
    stmt = _coupon_query().where(t.Coupon.day == (day or _today())).order_by(t.Coupon.id)
    if risk:
        stmt = stmt.where(t.Coupon.risk == risk)
    if strategy:
        stmt = stmt.where(t.Coupon.strategy == strategy)
    out = [_coupon_out(c) for c in db.scalars(stmt).all()]
    if sport:
        out = [c for c in out if all(l.sport == sport for l in c.legs)]
    if market:
        out = [c for c in out if any(l.market == market for l in c.legs)]
    return out


@router.get("/coupons/archive", response_model=list[CouponOut])
def archive(start: date | None = None, end: date | None = None, status: str | None = None,
            strategy: str | None = None, limit: int = Query(100, le=500), db: Session = Depends(get_db)) -> list[CouponOut]:
    end = end or _today()
    start = start or end - timedelta(days=30)
    stmt = _coupon_query().where(t.Coupon.day >= start, t.Coupon.day <= end).order_by(t.Coupon.day.desc(), t.Coupon.id)
    if status:
        stmt = stmt.where(t.Coupon.status == status)
    if strategy:
        stmt = stmt.where(t.Coupon.strategy == strategy)
    return [_coupon_out(c) for c in db.scalars(stmt.limit(limit)).all()]


@router.get("/performance", response_model=Performance)
def performance(days: int = Query(90, le=730), db: Session = Depends(get_db)) -> Performance:
    since = _today() - timedelta(days=days)
    cs = db.scalars(select(t.Coupon).where(t.Coupon.day >= since)).all()
    by: dict[str, list[t.Coupon]] = defaultdict(list)
    for c in cs:
        by[c.strategy].append(c)
    strategies = []
    for key, lst in sorted(by.items()):
        settled = [c for c in lst if c.status in ("won", "lost")]
        won = [c for c in settled if c.status == "won"]
        strategies.append(StrategyPerf(
            strategy=key, name=lst[0].name, coupons=len(lst), settled=len(settled), won=len(won),
            hit_rate=round(len(won) / len(settled), 4) if settled else None,
            expected_hit_rate=round(sum(c.p_hit for c in settled) / len(settled), 4) if settled else None,
            roi_flat=round((sum(c.settled_odds or 0 for c in won) - len(settled)) / len(settled), 4) if settled else None,
            avg_odds=round(sum(c.total_odds for c in lst) / len(lst), 2),
        ))
    # Kalibrasyon: 1X2 / Alt-Üst / KG / ML tahminleri
    preds = db.execute(select(t.Prediction.p_final, t.Prediction.outcome).join(t.Match)
                       .where(t.Prediction.outcome.in_(("won", "lost")), t.Match.day >= since,
                              t.Prediction.market.in_(("1X2", "OU", "BTTS", "ML", "DC")))).all()
    buckets: dict[int, list[tuple[float, int]]] = defaultdict(list)
    brier = 0.0
    for p, o in preds:
        y = 1 if o == "won" else 0
        buckets[min(int(p * 10), 9)].append((p, y))
        brier += (p - y) ** 2
    cal = [CalibrationBucket(bucket=f"{b * 10}-{b * 10 + 10}%", n=len(v),
                             predicted=round(sum(x[0] for x in v) / len(v), 4),
                             observed=round(sum(x[1] for x in v) / len(v), 4)) for b, v in sorted(buckets.items())]
    return Performance(since=since, strategies=strategies, calibration=cal,
                       brier=round(brier / len(preds), 4) if preds else None, total_predictions=len(preds))


@router.get("/competitions")
def competitions(day: date | None = None, db: Session = Depends(get_db)) -> list[dict]:
    c = aliased(t.Competition)
    rows = db.execute(select(c.key, c.name, c.sport, c.country).join(t.Match, t.Match.competition_id == c.id)
                      .where(t.Match.day == (day or _today())).distinct()).all()
    return [{"key": k, "name": n, "sport": s, "country": co} for k, n, s, co in sorted(rows, key=lambda r: r[1])]
