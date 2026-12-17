from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.analysis.domain import Fixture, MarketPrediction, MatchAnalysis, Result, Sport
from app.analysis.poisson import goal_probs, score_matrix
from app.analysis.teamstats import ProfileBuilder
from app.coupons.engine import joint_probability
from app.coupons.picks import Pick, picks_for, strength

TZ = ZoneInfo("Europe/Istanbul")


def _pick(market, sel, line, p, fam):
    return Pick(fixture_id="f", market=market, selection=sel, line=line, family=fam, p=p, odds=1.5,
                odds_estimated=False, strength=4, supporting=3, total_signals=4)


def _analysis(lh=1.8, la=0.9):
    m = score_matrix(lh, la, 0.0, 10)
    fx = Fixture(external_id="f", sport=Sport.football, kickoff=datetime(2026, 12, 20, 20, tzinfo=TZ),
                 competition="c", home="Ev", away="Dep")
    return MatchAnalysis(fixture=fx, model_version="t", data_quality="thin",
                         score_matrix=[[float(x) for x in row] for row in m]), goal_probs(m)


def test_joint_probability_uses_score_matrix_correlation():
    a, gp = _analysis()
    ms1 = _pick("1X2", "1", None, gp["1X2|1|"], "result")
    ust = _pick("OU", "Üst", 2.5, gp["OU|Üst|2.5"], "goals")
    j = joint_probability(a, [ms1, ust])
    indep = ms1.p * ust.p
    assert j > indep  # ev sahibi kazanırsa daha çok gol olur: pozitif bağımlılık
    # Çelişen seçimler: MS 2 + 1.5 Alt (ancak 0-1) çok düşük olasılık
    j2 = joint_probability(a, [_pick("1X2", "2", None, gp["1X2|2|"], "result"),
                               _pick("OU", "Alt", 1.5, gp["OU|Alt|1.5"], "goals")])
    assert j2 == pytest.approx(score_matrix(1.8, 0.9, 0.0, 10)[0, 1], rel=0.05)
    # Korner gol sonucundan bağımsız sayılır
    k = _pick("CORNERS_OU", "Üst", 8.5, 0.6, "corners")
    assert joint_probability(a, [ms1, ust, k]) == pytest.approx(j * 0.6)


def test_strength_scale():
    assert strength(4, 4, 0.75) == 5
    assert strength(2, 4, 0.60) == 1  # iki sinyal karşı çıkıyor
    assert strength(3, 3, 0.55) == 3
    assert 1 <= strength(0, 3, 0.2) <= 5


def _results(team_home_goals):
    out = []
    d = date(2026, 12, 1)
    for k, (hs, as_) in enumerate(team_home_goals):
        out.append(Result(external_id=f"r{k}", sport=Sport.football, date=d - timedelta(days=7 * k), competition="c",
                          home="Ev", away=f"R{k}", home_id="ev", away_id=f"r{k}", home_score=hs, away_score=as_,
                          ht_home=hs // 2, ht_away=as_ // 2))
        out.append(Result(external_id=f"s{k}", sport=Sport.football, date=d - timedelta(days=7 * k + 3), competition="c",
                          home=f"S{k}", away="Dep", home_id=f"s{k}", away_id="dep", home_score=3, away_score=1))
    return out


def test_profiles_and_signals_produce_reasons():
    res = _results([(3, 1), (2, 2), (4, 0), (3, 2), (2, 1), (1, 1)])
    pb = ProfileBuilder(res, [], {}, date(2026, 12, 2))
    ph = pb.profile("ev", "Ev", True)
    pa = pb.profile("dep", "Dep", False)
    assert ph.venue.n == 6 and ph.venue.goals_for == pytest.approx(2.5)
    assert pa.venue.goals_against == pytest.approx(3.0) and pa.venue.win_pct == 0
    a, gp = _analysis()
    a.profiles = {"home": ph.model_dump(), "away": pa.model_dump()}
    a.markets = [MarketPrediction(market="OU", selection="Üst", line=2.5, p_model=gp["OU|Üst|2.5"], p_final=gp["OU|Üst|2.5"],
                                  odds=1.6, fair_odds=1.5, has_odds=True),
                 MarketPrediction(market="1X2", selection="1", p_model=gp["1X2|1|"], p_final=gp["1X2|1|"],
                                  odds=1.5, fair_odds=1.4, has_odds=True)]
    ps = {(p.market, p.selection): p for p in picks_for(a)}
    over = ps[("OU", "Üst")]
    assert over.supporting >= 3 and over.strength >= 4
    assert any("ortalama" in r for r in over.reasons)
    home = ps[("1X2", "1")]
    assert home.supporting >= 2 and any("Dep" in r for r in home.reasons)
