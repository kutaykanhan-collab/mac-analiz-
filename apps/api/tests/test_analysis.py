import math
import random
from datetime import date, timedelta

import numpy as np
import pytest

from app.analysis.adjustments import detect_derby, goal_factors
from app.analysis.basketball import analyze_basketball
from app.analysis.domain import Absence, Context, Fixture, Odds, Result, Sport, Weather
from app.analysis.football import FootballModels, analyze_football, market_probs
from app.analysis.params import AdjustmentParams, ModelParams
from app.analysis.players import PlayerSeason, player_props
from app.analysis.poisson import fit_lambdas_to_targets, goal_probs, score_matrix
from app.analysis.ratings import LinearRatings, PoissonRatings
from app.analysis.value import blend, devig, edge, kelly, overround

REF = date(2026, 12, 1)


# ---------------------------------------------------------------- value
def test_devig_methods_sum_to_one_and_keep_order():
    odds = [1.60, 3.80, 5.50]
    for m in ("proportional", "power", "shin"):
        p = devig(odds, m)
        assert abs(sum(p) - 1) < 1e-9
        assert p[0] > p[1] > p[2]


def test_power_devig_trims_longshot_more_than_proportional():
    odds = [1.30, 5.0, 11.0]
    prop, pw = devig(odds, "proportional"), devig(odds, "power")
    assert pw[2] < prop[2]
    assert pw[0] > prop[0]


def test_devig_rejects_bad_odds():
    with pytest.raises(ValueError):
        devig([1.0, 2.0])


def test_overround():
    assert overround([2.0, 2.0]) == pytest.approx(0.0)
    assert overround([1.9, 1.9]) == pytest.approx(2 / 1.9 - 1)


def test_kelly_basic_and_caps():
    # p=0.55, oran 2.0: tam Kelly = 0.10
    assert kelly(0.55, 2.0, fraction=1.0, cap=1.0) == pytest.approx(0.10)
    assert kelly(0.55, 2.0, fraction=0.25, cap=1.0) == pytest.approx(0.025)
    assert kelly(0.55, 2.0, fraction=1.0, cap=0.03) == 0.03
    assert kelly(0.45, 2.0) == 0.0
    assert kelly(0.9, 1.0) == 0.0


def test_edge_and_blend():
    assert edge(0.5, 2.2) == pytest.approx(0.1)
    assert blend(0.6, 0.5, 0.25) == pytest.approx(0.525)
    assert blend(0.6, None, 0.25) == 0.6


# ---------------------------------------------------------------- poisson
def test_score_matrix_is_distribution_and_dc_raises_draws():
    m0 = score_matrix(1.4, 1.1, 0.0)
    m1 = score_matrix(1.4, 1.1, -0.1)
    assert m0.sum() == pytest.approx(1.0)
    assert m1[0, 0] > m0[0, 0] and m1[1, 1] > m0[1, 1]
    p = goal_probs(m0)
    assert p["1X2|1|"] + p["1X2|X|"] + p["1X2|2|"] == pytest.approx(1.0)
    assert p["OU|Üst|2.5"] + p["OU|Alt|2.5"] == pytest.approx(1.0)
    assert p["DC|1X|"] == pytest.approx(p["1X2|1|"] + p["1X2|X|"])


def test_poisson_over_matches_closed_form():
    lh, la = 1.5, 1.2
    p = goal_probs(score_matrix(lh, la, 0.0, 15))
    lam = lh + la
    under = sum(math.exp(-lam) * lam ** k / math.factorial(k) for k in range(3))
    assert p["OU|Alt|2.5"] == pytest.approx(under, abs=1e-6)
    assert p["BTTS|Var|"] == pytest.approx((1 - math.exp(-lh)) * (1 - math.exp(-la)), abs=1e-6)


def test_fit_lambdas_hits_targets():
    lh, la = fit_lambdas_to_targets(1.3, 1.1, 0.0, sup=0.30, over25=0.55)
    p = goal_probs(score_matrix(lh, la, 0.0))
    assert p["1X2|1|"] - p["1X2|2|"] == pytest.approx(0.30, abs=0.01)
    assert p["OU|Üst|2.5"] == pytest.approx(0.55, abs=0.01)


# ---------------------------------------------------------------- ratings (sentetik lig)
def _synthetic_league(seed=1, n_teams=12, rounds=4, comp="L1"):
    rng = np.random.default_rng(seed)
    teams = [f"T{i}" for i in range(n_teams)]
    att = {t: a for t, a in zip(teams, np.linspace(0.4, -0.4, n_teams), strict=False)}
    de = {t: d for t, d in zip(teams, np.linspace(0.3, -0.3, n_teams), strict=False)}
    out, d = [], REF - timedelta(days=200)
    for _ in range(rounds):
        for h in teams:
            for a in teams:
                if h == a:
                    continue
                lh = math.exp(0.2 + 0.25 + att[h] - de[a])
                la = math.exp(0.2 + att[a] - de[h])
                out.append(Result(sport=Sport.football, date=d, competition=comp, home=h, away=a,
                                  home_score=int(rng.poisson(lh)), away_score=int(rng.poisson(la))))
        d += timedelta(days=7)
    return out, att


def test_poisson_ratings_recover_team_order():
    res, att = _synthetic_league()
    r = PoissonRatings(res, REF, decay=0.0, ridge=1.0)
    est = [r.att[t] for t in sorted(att, key=att.get, reverse=True)]
    # Güçlü takımın tahmini hücumu zayıf takımınkinden büyük olmalı (sıra korelasyonu)
    corr = np.corrcoef(est, sorted(att.values(), reverse=True))[0, 1]
    assert corr > 0.9
    assert 0.1 < r.home < 0.4
    lh, la = r.lambdas("T0", "T11", "L1")
    assert lh > la


def test_ratings_ignore_future_matches():
    res, _ = _synthetic_league()
    future = Result(sport=Sport.football, date=REF + timedelta(days=1), competition="L1",
                    home="T11", away="T0", home_score=9, away_score=0)
    a = PoissonRatings(res, REF, ridge=1.0)
    b = PoissonRatings(res + [future], REF, ridge=1.0)
    assert a.att["T11"] == pytest.approx(b.att["T11"])


def test_unknown_team_uses_average():
    res, _ = _synthetic_league()
    r = PoissonRatings(res, REF, ridge=1.0)
    lh, la = r.lambdas("Yeni", "Diğer", "L1")
    assert 0.8 < lh < 2.5 and 0.6 < la < 2.0


def test_linear_ratings_basketball():
    rng = random.Random(3)
    teams = [f"B{i}" for i in range(10)]
    strength = {t: s for t, s in zip(teams, np.linspace(8, -8, 10), strict=False)}
    res, d = [], REF - timedelta(days=120)
    for _ in range(3):
        for h in teams:
            for a in teams:
                if h != a:
                    m = strength[h] - strength[a] + 3
                    tot = 160 + rng.gauss(0, 12)
                    diff = m + rng.gauss(0, 11)
                    res.append(Result(sport=Sport.basketball, date=d, competition="BL", home=h, away=a,
                                      home_score=round((tot + diff) / 2), away_score=round((tot - diff) / 2)))
            d += timedelta(days=3)
    r = LinearRatings(res, REF, decay=0.0, ridge=1.0)
    eh, ea = r.expected("B0", "B9", "BL")
    assert eh - ea > 10
    sd_m, sd_t = r.sds("BL")
    assert 8 < sd_m < 16
    fx = Fixture(external_id="b1", sport=Sport.basketball, kickoff="2026-12-01T20:00:00+03:00",
                 competition="BL", home="B0", away="B9")
    a = analyze_basketball(fx, r, params=ModelParams())
    ml = a.market("ML", "1")
    assert ml is not None and ml.p_final > 0.8
    tot = [m for m in a.markets if m.market == "TOTAL" and m.selection == "Üst"]
    assert tot and all(0 < m.p_final < 1 for m in tot)


# ---------------------------------------------------------------- football analysis
def _fixture(**kw):
    base = dict(external_id="f1", sport=Sport.football, kickoff="2026-12-01T20:00:00+03:00",
                competition="L1", home="T0", away="T11")
    base.update(kw)
    return Fixture(**base)


def test_football_blends_with_market_and_keeps_consistency():
    res, _ = _synthetic_league()
    models = FootballModels(ratings=PoissonRatings(res, REF, ridge=1.0))
    odds = [Odds(market="1X2", selection="1", price=1.50), Odds(market="1X2", selection="X", price=4.2),
            Odds(market="1X2", selection="2", price=6.5),
            Odds(market="OU", selection="Alt", price=2.0, line=2.5), Odds(market="OU", selection="Üst", price=1.8, line=2.5)]
    a = analyze_football(_fixture(odds=odds), models, params=ModelParams())
    assert a.data_quality in ("thin", "rich")
    p1, px, p2 = (a.market("1X2", s).p_final for s in ("1", "X", "2"))
    assert p1 + px + p2 == pytest.approx(1.0, abs=1e-3)
    mk = market_probs(_fixture(odds=odds), "power")
    # Nihai olasılık model ile piyasa arasında olmalı
    pm = a.market("1X2", "1").p_model
    lo, hi = sorted([pm, mk["1X2|1|"]])
    assert lo - 0.02 <= p1 <= hi + 0.02
    assert a.market("1X2", "1").edge == pytest.approx(p1 * 1.5 - 1, abs=1e-3)
    assert a.top_scores and a.score_matrix


def test_football_odds_only_and_none():
    res, _ = _synthetic_league()
    models = FootballModels(ratings=PoissonRatings(res, REF, ridge=1.0))
    odds = [Odds(market="1X2", selection="1", price=2.1), Odds(market="1X2", selection="X", price=3.3),
            Odds(market="1X2", selection="2", price=3.4)]
    a = analyze_football(_fixture(home="X", away="Y", odds=odds), models)
    assert a.data_quality == "odds_only"
    assert a.market("1X2", "1").p_final == pytest.approx(market_probs(_fixture(odds=odds), "power")["1X2|1|"], abs=0.01)
    b = analyze_football(_fixture(home="X", away="Y"), models)
    assert b.data_quality == "none" and not b.markets


# ---------------------------------------------------------------- adjustments
def test_derby_detection():
    assert detect_derby("Galatasaray", "Fenerbahçe") == "İstanbul derbisi"
    assert detect_derby("Fenerbahce", "Besiktas") == "İstanbul derbisi"
    assert detect_derby("Inter", "AC Milan") == "Milano derbisi"
    assert detect_derby("AC Milan", "Milan") is None
    assert detect_derby("Konyaspor", "Sivasspor") is None


def test_weather_and_absence_factors():
    p = AdjustmentParams()
    ctx = Context(weather=Weather(precip_mm=8, wind_kmh=40), is_derby=True, derby_name="Test",
                  absences=[Absence(team="T0", player="Golcü", reason="sakatlık", goal_share=0.4)])
    f = goal_factors(ctx, "T0", "T11", p)
    names = {x.name for x in f}
    assert {"Yağmur", "Rüzgâr", "Derbi"} <= names
    home_pen = [x for x in f if x.target == "goals_home"]
    assert home_pen and home_pen[0].multiplier < 1
    res, _ = _synthetic_league()
    models = FootballModels(ratings=PoissonRatings(res, REF, ridge=1.0))
    a0 = analyze_football(_fixture(), models)
    a1 = analyze_football(_fixture(), models, ctx)
    assert a1.exp_home < a0.exp_home


# ---------------------------------------------------------------- players
def test_player_props():
    ps = PlayerSeason(player="Golcü", team="T0", minutes=1200, shots=50, shots_on_target=22, goals=10,
                      team_matches=15, team_shots=200, team_goals=30)
    pr = player_props(ps, team_exp_shots=14, team_exp_goals=1.8)
    assert 0.5 < pr.p_shots_1 < 1
    assert pr.p_shots_2 < pr.p_shots_1
    assert 0.2 < pr.p_goal < 0.7
    low = player_props(ps.model_copy(update={"minutes": 90, "shots": 4, "goals": 2}), 14, 1.8)
    assert low.p_goal < pr.p_goal + 0.3  # az dakikalı oyuncu önsel paya çekilir
