"""Zamanlanmış işler. Celery görevleri (workers/tasks.py) ve CLI (scripts/run.py) bunları çağırır."""
from __future__ import annotations

import logging
import traceback
from collections.abc import Callable
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select

from ..analysis.domain import Fixture, Sport, Weather
from ..core.config import get_settings
from ..core.db import session
from ..models import tables as t
from ..providers.base import QuotaExceeded
from ..providers.football_data import FootballDataProvider
from ..providers.mackolik import MackolikProvider
from ..providers.odds_api import SPORTS, OddsApiProvider, to_odds
from ..providers.weather import OpenMeteoProvider
from .daily import DayInput, run_day
from .name_match import similarity
from .persist import Repo

log = logging.getLogger(__name__)
TZ = ZoneInfo("Europe/Istanbul")


def _job(name: str, fn: Callable[[Repo], dict]) -> dict:
    db = session()
    run = t.JobRun(job=name)
    db.add(run)
    db.commit()
    try:
        stats = fn(Repo(db))
        run.ok, run.stats = True, stats
        db.commit()
        return stats
    except Exception as e:
        db.rollback()
        run.ok, run.error = False, f"{e}\n{traceback.format_exc()[-2000:]}"
        db.add(run)
        db.commit()
        raise
    finally:
        run.finished_at = datetime.now(TZ)
        db.commit()
        db.close()


def api_key(repo: Repo, provider: str, env_value: str) -> str:
    """Önce ortam değişkeni, yoksa admin panelinden girilen (şifreli) anahtar."""
    if env_value:
        return env_value
    from ..core.security import decrypt
    row = repo.db.scalar(select(t.ApiKey).where(t.ApiKey.provider == provider, t.ApiKey.enabled.is_(True)))
    if row is None:
        return ""
    try:
        return decrypt(row.encrypted_key)
    except Exception:
        log.warning("%s anahtarı çözülemedi (SECRET_KEY değişmiş olabilir)", provider)
        return ""


def today() -> date:
    return datetime.now(TZ).date()


# ------------------------------------------------------------------ veri çekme
def ingest_results(days_back: int = 2) -> dict:
    """Son günlerin bitmiş maçları (Maçkolik) ve football-data istatistikleri."""
    s = get_settings()

    def fn(repo: Repo) -> dict:
        n_mk = n_fd = 0
        if s.mackolik_enabled:
            mk = MackolikProvider(archive_dir=s.archive_dir)
            for r in mk.results_between(today() - timedelta(days=days_back), today()):
                repo.upsert_result(r)
                n_mk += 1
        if s.football_data_enabled:
            for r in FootballDataProvider().results(today()):
                if r.date >= today() - timedelta(days=days_back + 7):
                    repo.upsert_result(r)
                    n_fd += 1
        repo.db.commit()
        return {"mackolik": n_mk, "football_data": n_fd}

    return _job("ingest_results", fn)


def backfill(days: int = 365, football_data: bool = True) -> dict:
    """İlk kurulum: geçmiş sonuçları doldurur. Maçkolik için gün başına bir istek (3 sn arayla)."""
    s = get_settings()

    def fn(repo: Repo) -> dict:
        mk = MackolikProvider(archive_dir=s.archive_dir)
        n = 0
        d = today() - timedelta(days=days)
        while d < today():
            for r in mk.day(d).results:
                repo.upsert_result(r)
                n += 1
            repo.db.commit()
            d += timedelta(days=1)
        nf = 0
        if football_data:
            for r in FootballDataProvider().results(today()):
                repo.upsert_result(r)
                nf += 1
            repo.db.commit()
        return {"mackolik_results": n, "football_data_results": nf}

    return _job("backfill", fn)


def _basketball_odds(fixtures: list[Fixture], key: str) -> int:
    """The Odds API oranlarını basketbol fikstürlerine ad benzerliğiyle bağlar."""
    if not key:
        return 0
    prov = OddsApiProvider(key)
    n = 0
    bb = [f for f in fixtures if f.sport == Sport.basketball]
    for sport in SPORTS:
        try:
            events = prov.events(sport)
        except QuotaExceeded:
            log.warning("The Odds API kotası doldu")
            break
        for ev in events:
            home, away, start, odds = to_odds(ev)
            best = max(bb, key=lambda f: similarity(f.home, home) + similarity(f.away, away), default=None)
            if best and similarity(best.home, home) + similarity(best.away, away) >= 1.5 and \
                    abs((best.kickoff - start).total_seconds()) < 6 * 3600:
                best.odds = odds
                n += 1
    return n


def _weather(fixtures: list[Fixture], repo: Repo) -> dict[str, Weather]:
    prov = OpenMeteoProvider()
    out: dict[str, Weather] = {}
    for fx in fixtures:
        if fx.sport != Sport.football or not fx.home_id:
            continue
        team = repo.db.scalar(select(t.Team).where(t.Team.key == fx.home_id))
        if team is None:
            continue
        if team.venue_lat is None:
            loc = prov.geocode(fx.home)
            if loc is None:
                continue
            team.venue_lat, team.venue_lon = loc
        w = prov.at(team.venue_lat, team.venue_lon, fx.kickoff)
        if w:
            out[fx.external_id] = w
    return out


# ------------------------------------------------------------------ analiz
def analyze(day: date | None = None, make_coupons: bool = True) -> dict:
    s = get_settings()
    day = day or today()

    def fn(repo: Repo) -> dict:
        params = repo.active_params()
        bulletin = MackolikProvider(archive_dir=s.archive_dir).day(day)
        fixtures = bulletin.fixtures
        n_bb_odds = _basketball_odds(fixtures, api_key(repo, "the-odds-api", s.odds_api_key))
        match_rows = {fx.external_id: repo.upsert_fixture(fx) for fx in fixtures}
        repo.db.commit()
        weather = _weather(fixtures, repo) if s.weather_enabled else {}
        start = day - timedelta(days=s.history_days)
        inp = DayInput(day=day, fixtures=fixtures,
                       results=repo.results(start, day - timedelta(days=1)),
                       detailed_results=repo.results(start, day - timedelta(days=1), detailed=True),
                       weather=weather)
        out = run_day(inp, params, now=datetime.now(TZ))
        for a in out.analyses:
            repo.save_analysis(a, match_rows[a.fixture.external_id])
        if make_coupons:
            repo.save_coupons(out.coupons, {k: v.id for k, v in match_rows.items()}, day)
        repo.db.commit()
        return {**out.stats, "basketball_odds": n_bb_odds, "weather": len(weather)}

    return _job("analyze", fn)


def settle(days_back: int = 4) -> dict:
    def fn(repo: Repo) -> dict:
        n = repo.settle(today() - timedelta(days=days_back))
        repo.db.commit()
        return n

    return _job("settle", fn)
