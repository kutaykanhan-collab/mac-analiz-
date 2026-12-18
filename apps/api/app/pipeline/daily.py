"""Günlük iş akışı: veri -> modeller -> maç analizleri -> kuponlar.

Saf fonksiyonlardan oluşur; veritabanı yazımı `pipeline.persist` içindedir. Böylece
aynı akış hem Celery görevinde hem komut satırında hem de testlerde çalışır.
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from ..analysis.basketball import analyze_basketball
from ..analysis.counts import CountModel
from ..analysis.domain import Context, Fixture, MatchAnalysis, Result, Sport, Weather, akey, hkey
from ..analysis.football import FootballModels, analyze_football
from ..analysis.form import head_to_head, team_form
from ..analysis.params import ModelParams
from ..analysis.ratings import LinearRatings, PoissonRatings
from ..analysis.teamstats import ProfileBuilder
from ..coupons import engine, recommend
from ..coupons.generator import Coupon, generate
from ..coupons.plans import build_plans
from ..coupons.strategies import STRATEGY_BY_KEY
from ..coupons.systems import SystemCoupon, build_systems
from .name_match import match_teams

log = logging.getLogger(__name__)
TZ = ZoneInfo("Europe/Istanbul")


@dataclass
class DayInput:
    day: date
    fixtures: list[Fixture]
    results: list[Result]                     # bülten kaynağının geçmiş sonuçları (tüm ligler)
    detailed_results: list[Result] = field(default_factory=list)  # football-data (istatistikli)
    weather: dict[str, Weather] = field(default_factory=dict)      # fixture id -> hava
    contexts: dict[str, Context] = field(default_factory=dict)     # fixture id -> ek bilgi (sakatlık vb.)


@dataclass
class DayOutput:
    day: date
    analyses: list[MatchAnalysis]
    coupons: list[Coupon]
    stats: dict
    name_map: dict[str, str] = field(default_factory=dict)
    systems: list[SystemCoupon] = field(default_factory=list)
    plans: list[dict] = field(default_factory=list)


def build_football_models(inp: DayInput, p: ModelParams) -> FootballModels:
    fb = [r for r in inp.results if r.sport == Sport.football]
    ratings = PoissonRatings(fb, inp.day, p.football.time_decay, p.football.ridge, p.football.rho_bounds)
    counts: dict[str, CountModel] = {}
    name_map: dict[str, str] = {}
    if inp.detailed_results:
        for stat in ("corners", "cards", "shots", "sot"):
            cm = CountModel(stat, inp.detailed_results, inp.day, p.football.time_decay,
                            p.football.count_shrink_k, p.football.referee_shrink_k)
            if cm.ok:
                counts[stat] = cm
        name_map = match_teams(fb, inp.detailed_results)
    return FootballModels(ratings=ratings, counts=counts, name_map=name_map)


def build_basketball_ratings(inp: DayInput, p: ModelParams) -> LinearRatings:
    bb = [r for r in inp.results if r.sport == Sport.basketball]
    return LinearRatings(bb, inp.day, p.basketball.time_decay, p.basketball.ridge,
                         p.basketball.default_margin_sd, p.basketball.default_total_sd)


def run_day(inp: DayInput, params: ModelParams | None = None, now: datetime | None = None) -> DayOutput:
    p = params or ModelParams()
    t0 = time.perf_counter()
    fm = build_football_models(inp, p)
    br = build_basketball_ratings(inp, p)
    t1 = time.perf_counter()
    analyses: list[MatchAnalysis] = []
    for fx in sorted(inp.fixtures, key=lambda f: f.kickoff):
        ctx = inp.contexts.get(fx.external_id, Context())
        if fx.external_id in inp.weather:
            ctx = ctx.model_copy(update={"weather": inp.weather[fx.external_id]})
        try:
            if fx.sport == Sport.football:
                a = analyze_football(fx, fm, ctx, p)
            else:
                a = analyze_basketball(fx, br, ctx, p)
        except Exception as e:  # tek maçtaki hata tüm bülteni düşürmesin
            log.exception("Analiz hatası %s: %s", fx.external_id, e)
            a = MatchAnalysis(fixture=fx, model_version=p.version, data_quality="none",
                              notes=[f"Analiz hatası: {type(e).__name__}"])
        if a.data_quality != "none":
            sport_res = [r for r in inp.results if r.sport == fx.sport]
            a.form = {"home": team_form(sport_res, hkey(fx), inp.day, fx.sport.value),
                      "away": team_form(sport_res, akey(fx), inp.day, fx.sport.value)}
            a.h2h = head_to_head(sport_res, hkey(fx), akey(fx), inp.day)
        analyses.append(a)
    # Takım profilleri (son 10 maç: gol, korner, kart, şut) — kupon motorunun form sinyalleri
    pb = ProfileBuilder([r for r in inp.results if r.sport == Sport.football], inp.detailed_results,
                        fm.name_map, inp.day)
    for a in analyses:
        if a.fixture.sport == Sport.football and a.data_quality != "none":
            ph = pb.profile(hkey(a.fixture), a.fixture.home, True)
            pa = pb.profile(akey(a.fixture), a.fixture.away, False)
            if ph and pa:
                a.profiles = {"home": ph.model_dump(), "away": pa.model_dump()}
                a.recommendations = recommend.recommendations(a)
                a.insights = recommend.insights(a)
    t2 = time.perf_counter()
    football, singles = engine.build(analyses, inp.day, p.coupon, now=now, version=p.version)
    basket = generate(analyses, inp.day, p.coupon, strategies=[STRATEGY_BY_KEY["basketbol"]], now=now,
                      model_version=p.version)
    coupons = football + basket + singles
    systems = build_systems(analyses, inp.day, p.coupon, now=now, model_version=p.version,
                            mbs={f.external_id: f.mbs for f in inp.fixtures if f.mbs})
    q: dict[str, int] = {}
    for a in analyses:
        q[a.data_quality] = q.get(a.data_quality, 0) + 1
    stats = {
        "fixtures": len(inp.fixtures), "quality": q, "coupons": len(coupons), "systems": len(systems),
        "football_matches_in_model": fm.ratings.n_matches, "basketball_matches_in_model": br.n_matches,
        "rho": round(fm.ratings.rho, 4), "home_adv_goals": round(fm.ratings.home, 4),
        "name_matches": len(fm.name_map), "count_models": list(fm.counts),
        "seconds": {"models": round(t1 - t0, 2), "analysis": round(t2 - t1, 2)},
    }
    try:
        plans = build_plans(analyses, now=now)
    except Exception as e:  # planlar ek özellik; hata günlük kuponları düşürmesin
        log.exception("Plan hatası: %s", e)
        plans = []
    stats["plans"] = len(plans)
    return DayOutput(inp.day, analyses, coupons, stats, fm.name_map, systems, plans)


def history_window(day: date, days: int = 400) -> tuple[date, date]:
    return day - timedelta(days=days), day - timedelta(days=1)
