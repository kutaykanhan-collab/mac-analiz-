"""Analiz motoru nesnelerini veritabanına yazar / okur."""
from __future__ import annotations

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..analysis.domain import Fixture, MatchAnalysis, Result, Sport, akey, hkey
from ..analysis.params import ModelParams
from ..coupons.generator import Coupon as CouponDTO
from ..coupons.settlement import Outcome, settle_coupon, settle_leg
from ..models import tables as t

TZ = ZoneInfo("Europe/Istanbul")


class Repo:
    def __init__(self, db: Session) -> None:
        self.db = db
        self._comp: dict[str, t.Competition] = {}
        self._team: dict[str, t.Team] = {}

    # ---------------------------------------------------------- referanslar
    def competition(self, key: str, sport: str, name: str | None = None, country: str | None = None,
                    is_cup: bool = False) -> t.Competition:
        if key in self._comp:
            return self._comp[key]
        c = self.db.scalar(select(t.Competition).where(t.Competition.key == key))
        if c is None:
            c = t.Competition(key=key, sport=sport, name=name or key, country=country, is_cup=is_cup)
            self.db.add(c)
            self.db.flush()
        elif name and c.name == c.key:
            c.name = name
        self._comp[key] = c
        return c

    def team(self, key: str, sport: str, name: str) -> t.Team:
        if key in self._team:
            return self._team[key]
        tm = self.db.scalar(select(t.Team).where(t.Team.key == key))
        if tm is None:
            tm = t.Team(key=key, sport=sport, name=name)
            self.db.add(tm)
            self.db.flush()
        self._team[key] = tm
        return tm

    # ---------------------------------------------------------- maçlar
    def upsert_fixture(self, fx: Fixture) -> t.Match:
        c = self.competition(fx.competition, fx.sport.value, fx.competition_name, fx.country, fx.is_cup)
        h = self.team(hkey(fx), fx.sport.value, fx.home)
        a = self.team(akey(fx), fx.sport.value, fx.away)
        m = self.db.scalar(select(t.Match).where(t.Match.external_id == fx.external_id))
        if m is None:
            m = t.Match(external_id=fx.external_id, sport=fx.sport.value)
            self.db.add(m)
        m.competition_id, m.home_team_id, m.away_team_id = c.id, h.id, a.id
        m.kickoff, m.day = fx.kickoff, fx.kickoff.astimezone(TZ).date()
        m.referee = fx.referee or m.referee
        self.db.flush()
        for o in fx.odds:
            self.db.add(t.OddsSnapshot(match_id=m.id, bookmaker=o.bookmaker, market=o.market,
                                       selection=o.selection, line=o.line, price=o.price))
        return m

    def upsert_result(self, r: Result) -> t.Match:
        sport = r.sport.value
        external_id = r.external_id
        c = self.competition(r.competition, sport)
        # Kimliksiz kaynaklarda (football-data) takım anahtarı kaynak önekiyle ad olur
        prefix = r.competition.split(":")[0]
        h = self.team(r.home_id or f"{prefix}:{r.home}", sport, r.home)
        a = self.team(r.away_id or f"{prefix}:{r.away}", sport, r.away)
        m = None
        if external_id:
            m = self.db.scalar(select(t.Match).where(t.Match.external_id == external_id))
        if m is None:
            m = self.db.scalar(select(t.Match).where(t.Match.day == r.date, t.Match.home_team_id == h.id,
                                                     t.Match.away_team_id == a.id))
        if m is None:
            m = t.Match(external_id=external_id or f"{r.competition}:{r.date}:{hkey(r)}:{akey(r)}", sport=sport,
                        competition_id=c.id, home_team_id=h.id, away_team_id=a.id,
                        kickoff=datetime.combine(r.date, datetime.min.time(), TZ), day=r.date)
            self.db.add(m)
        m.status = "finished"
        m.home_score, m.away_score, m.ht_home, m.ht_away = r.home_score, r.away_score, r.ht_home, r.ht_away
        if r.stats:
            m.stats = {**(m.stats or {}), **r.stats}
        m.referee = r.referee or m.referee
        return m

    def results(self, start: date, end: date, detailed: bool = False) -> list[Result]:
        """detailed=False: bülten kaynağı (tüm ligler); True: football-data (istatistikli)."""
        q = (select(t.Match, t.Competition.key, t.Team.key, t.Team.name)
             .join(t.Competition, t.Match.competition_id == t.Competition.id)
             .join(t.Team, t.Match.home_team_id == t.Team.id)
             .where(t.Match.status == "finished", t.Match.day >= start, t.Match.day <= end))
        q = q.where(t.Competition.key.like("fd:%")) if detailed else q.where(~t.Competition.key.like("fd:%"))
        away = {tm.id: tm for tm in self.db.scalars(select(t.Team))}
        out = []
        for m, ckey, hk, hn in self.db.execute(q):
            at = away[m.away_team_id]
            out.append(Result(sport=Sport(m.sport), date=m.day, competition=ckey,
                              home=hn, away=at.name, home_id=None if detailed else hk, away_id=None if detailed else at.key,
                              home_score=m.home_score, away_score=m.away_score, ht_home=m.ht_home, ht_away=m.ht_away,
                              stats=m.stats or {}, referee=m.referee))
        return out

    # ---------------------------------------------------------- analiz & kupon
    def save_analysis(self, a: MatchAnalysis, match: t.Match) -> t.Analysis:
        self.db.execute(delete(t.Analysis).where(t.Analysis.match_id == match.id,
                                                 t.Analysis.model_version == a.model_version))
        row = t.Analysis(match_id=match.id, model_version=a.model_version, data_quality=a.data_quality,
                         exp_home=a.exp_home, exp_away=a.exp_away, payload=a.model_dump(mode="json"))
        self.db.add(row)
        self.db.flush()
        for mp in a.markets:
            self.db.add(t.Prediction(analysis_id=row.id, match_id=match.id, market=mp.market, selection=mp.selection,
                                     line=mp.line, p_model=mp.p_model, p_market=mp.p_market, p_final=mp.p_final,
                                     odds=mp.odds, fair_odds=mp.fair_odds, edge=mp.edge))
        return row

    def save_coupons(self, coupons: list[CouponDTO], match_ids: dict[str, int], day: date) -> None:
        self.db.execute(delete(t.Coupon).where(t.Coupon.day == day, t.Coupon.source == "auto",
                                               t.Coupon.status == "pending"))
        for c in coupons:
            row = t.Coupon(day=c.date, strategy=c.strategy, name=c.name, risk=c.risk, total_odds=c.total_odds,
                           p_hit=c.p_hit, expected_value=c.expected_value, stake_pct=c.stake_pct,
                           odds_estimated=c.odds_estimated, rationale=c.rationale, model_version=c.model_version)
            for l in c.legs:
                row.legs.append(t.CouponLeg(match_id=match_ids[l.fixture_id], market=l.market, selection=l.selection,
                                            line=l.line, label=l.label, odds=l.odds, odds_estimated=l.odds_estimated,
                                            p=l.p))
            self.db.add(row)

    def active_params(self) -> ModelParams:
        row = self.db.scalar(select(t.ModelParamsVersion).where(t.ModelParamsVersion.active.is_(True)))
        return ModelParams.model_validate(row.params) if row else ModelParams()

    # ---------------------------------------------------------- sonuçlandırma
    def settle(self, since: date) -> dict:
        n = {"legs": 0, "coupons": 0, "predictions": 0}
        coupons = self.db.scalars(select(t.Coupon).where(t.Coupon.status == "pending", t.Coupon.day >= since)).all()
        for c in coupons:
            outs = []
            for leg in c.legs:
                r = _match_result(leg.match)
                o = settle_leg(leg.market, leg.selection, leg.line, r)
                if o != Outcome.pending and leg.outcome != o.value:
                    leg.outcome = o.value
                    n["legs"] += 1
                outs.append(o)
            status, odds = settle_coupon(outs, [l.odds for l in c.legs])
            if status != Outcome.pending:
                c.status, c.settled_odds = status.value, odds
                n["coupons"] += 1
        preds = self.db.execute(select(t.Prediction, t.Match).join(t.Match, t.Prediction.match_id == t.Match.id)
                                .where(t.Prediction.outcome.is_(None), t.Match.status == "finished",
                                       t.Match.day >= since - timedelta(days=7)))
        for pr, m in preds:
            o = settle_leg(pr.market, pr.selection, pr.line, _match_result(m))
            if o != Outcome.pending:
                pr.outcome = o.value
                n["predictions"] += 1
        return n


def _match_result(m: t.Match) -> Result | None:
    if m.status != "finished" or m.home_score is None:
        return None
    return Result(sport=Sport(m.sport), date=m.day, competition="", home="", away="", home_score=m.home_score,
                  away_score=m.away_score, ht_home=m.ht_home, ht_away=m.ht_away, stats=m.stats or {})
