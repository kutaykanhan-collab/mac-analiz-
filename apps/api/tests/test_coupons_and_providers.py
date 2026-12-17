from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest

from app.analysis.domain import Fixture, MarketPrediction, MatchAnalysis, Odds, Result, Sport
from app.coupons.generator import generate
from app.coupons.settlement import Outcome, settle_coupon, settle_leg
from app.coupons.strategies import Strategy
from app.pipeline.name_match import match_teams, similarity
from app.providers.football_data import parse_csv, season_codes
from app.providers.mackolik import parse, parse_1x2, parse_ou25

FIX = Path(__file__).parent / "fixtures"
TZ = ZoneInfo("Europe/Istanbul")


# ---------------------------------------------------------------- Maçkolik
def test_mackolik_parse_real_bulletin():
    day = parse((FIX / "mackolik_2026-12-15.json").read_bytes())
    assert len(day.fixtures) > 100
    sports = {f.sport for f in day.fixtures}
    assert sports == {Sport.football, Sport.basketball}
    city = next(f for f in day.fixtures if f.home == "Manchester City")
    assert city.away == "Bradford City" and city.is_cup
    assert city.kickoff == datetime(2026, 12, 15, 23, 0, tzinfo=TZ)
    o = {(x.market, x.selection): x.price for x in city.odds}
    assert o[("1X2", "1")] == 1.01  # iddaa'nın 1.00 gösterdiği aşırı favori
    assert o[("OU", "Üst")] == 1.11 and o[("OU", "Alt")] == 3.40
    assert city.home_id == "mk1:31"


def test_mackolik_results_have_scores():
    day = parse((FIX / "mackolik_2026-12-14.json").read_bytes())
    assert day.results
    fb = [r for r in day.results if r.sport == Sport.football]
    assert all(r.home_score >= 0 and r.away_score >= 0 for r in fb)
    assert any(r.ht_home is not None for r in fb)


def test_mackolik_bad_rows_are_skipped():
    day = parse({"m": [[1, 2, 3], None, "x", [0] * 38]})
    assert day.fixtures == [] and day.results == []


def test_odds_parsers():
    assert parse_1x2("1.00", "8.75", "16.15")[0].price == 1.01
    assert parse_1x2("0.00", "0.00", "0.00") == []
    assert parse_1x2("1.5", "1.5", "1.5") == []  # marj tutarsız
    assert len(parse_ou25("1.90", "1.60")) == 2
    assert parse_ou25("0", "1.6") == []


# ---------------------------------------------------------------- football-data
def test_football_data_csv():
    raw = (b"Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,Referee,HS,AS,HST,AST,HC,AC,HY,AY,HR,AR,AvgH\n"
           b"E0,16/08/2026,20:00,Man City,Wolves,3,1,H,1,0,M Oliver,18,7,8,2,9,3,1,2,0,0,1.25\n"
           b"E0,17/08/2026,15:00,Arsenal,,1,1,D,,,,,,,,,,,,,,\n")
    res = parse_csv(raw, "E0")
    assert len(res) == 1
    r = res[0]
    assert r.home == "Man City" and r.stats["HC"] == 9 and r.referee == "M Oliver"
    assert r.stats["odds_AvgH"] == 1.25 and r.ht_home == 1


def test_season_codes():
    assert season_codes(date(2026, 12, 15)) == ["2627", "2526"]
    assert season_codes(date(2027, 3, 1)) == ["2627", "2526"]
    assert season_codes(date(2027, 8, 1), 1) == ["2728"]


# ---------------------------------------------------------------- isim eşleştirme
def test_name_matching_by_shared_results():
    d = date(2026, 11, 1)
    mk = [Result(sport=Sport.football, date=d, competition="x", home="Manchester City", away="Wolverhampton",
                 home_id="m1", away_id="m2", home_score=3, away_score=1),
          Result(sport=Sport.football, date=d.replace(day=8), competition="x", home="Manchester City",
                 away="Arsenal", home_id="m1", away_id="m3", home_score=0, away_score=0)]
    fd = [Result(sport=Sport.football, date=d, competition="E0", home="Man City", away="Wolves", home_score=3, away_score=1),
          Result(sport=Sport.football, date=d, competition="E0", home="Chelsea", away="Everton", home_score=3, away_score=1),
          Result(sport=Sport.football, date=d.replace(day=8), competition="E0", home="Man City", away="Arsenal",
                 home_score=0, away_score=0)]
    m = match_teams(mk, fd)
    assert m["m1"] == "Man City"
    assert m.get("m3") == "Arsenal"
    assert similarity("Fenerbahçe", "Fenerbahce") > 0.85


# ---------------------------------------------------------------- kupon
def _analysis(i, p1, odds1, sport=Sport.football, quality="thin", p_market=None):
    fx = Fixture(external_id=f"f{i}", sport=sport, kickoff=datetime(2026, 12, 15, 20, 0, tzinfo=TZ),
                 competition=f"L{i}", home=f"H{i}", away=f"A{i}",
                 odds=[Odds(market="1X2", selection="1", price=odds1), Odds(market="1X2", selection="X", price=3.5),
                       Odds(market="1X2", selection="2", price=4.0)])
    m = MarketPrediction(market="1X2", selection="1", p_model=p1, p_market=p_market if p_market is not None else p1 - 0.02,
                         p_final=p1, odds=odds1, fair_odds=round(1 / p1, 2), edge=p1 * odds1 - 1, has_odds=True)
    return MatchAnalysis(fixture=fx, model_version="t", data_quality=quality, markets=[m])


def test_generator_respects_constraints():
    analyses = [_analysis(i, 0.72 - i * 0.01, 1.35 + i * 0.02) for i in range(8)]
    s = Strategy(key="t", name="T", risk="low", description="", legs_min=2, legs_max=3, total_odds_min=1.6,
                 total_odds_max=2.8, leg_p_min=0.6, leg_odds_max=1.8, markets=["1X2"], min_lift=0.0)
    cs = generate(analyses, date(2026, 12, 15), strategies=[s])
    assert len(cs) == 1
    c = cs[0]
    assert 2 <= len(c.legs) <= 3
    assert 1.6 <= c.total_odds <= 2.8
    assert len({l.fixture_id for l in c.legs}) == len(c.legs)
    assert c.p_hit == pytest.approx(__import__("math").prod(l.p for l in c.legs), abs=1e-4)
    assert c.rationale


def test_generator_skips_started_matches_and_odds_only():
    analyses = [_analysis(i, 0.75, 1.4) for i in range(4)] + [_analysis(9, 0.8, 1.3, quality="odds_only")]
    s = Strategy(key="t", name="T", risk="low", description="", legs_min=2, legs_max=5, total_odds_min=1.2,
                 total_odds_max=50, leg_p_min=0.5, markets=["1X2"])
    late = datetime(2026, 12, 15, 21, 0, tzinfo=TZ)
    assert generate(analyses, date(2026, 12, 15), strategies=[s], now=late) == []
    cs = generate(analyses, date(2026, 12, 15), strategies=[s])
    assert all(l.data_quality != "odds_only" for l in cs[0].legs)


def test_kelly_stake_only_with_positive_ev():
    pos = [_analysis(i, 0.62, 1.8) for i in range(3)]   # p·oran > 1
    neg = [_analysis(i, 0.50, 1.8) for i in range(3)]
    s = Strategy(key="t", name="T", risk="m", description="", legs_min=2, legs_max=2, total_odds_min=2,
                 total_odds_max=5, leg_p_min=0.4, leg_odds_max=2, markets=["1X2"])
    cp = generate(pos, date(2026, 12, 15), strategies=[s])[0]
    cn = generate(neg, date(2026, 12, 15), strategies=[s])[0]
    assert cp.expected_value > 0 and cp.stake_pct > 0
    assert cn.expected_value < 0 and cn.stake_pct == 0


# ---------------------------------------------------------------- sonuçlandırma
def _res(h, a, ht=(None, None), **stats):
    return Result(sport=Sport.football, date=date(2026, 12, 15), competition="x", home="H", away="A",
                  home_score=h, away_score=a, ht_home=ht[0], ht_away=ht[1], stats=stats)


@pytest.mark.parametrize("market,sel,line,res,exp", [
    ("1X2", "1", None, (2, 1), Outcome.won),
    ("1X2", "X", None, (2, 1), Outcome.lost),
    ("DC", "1X", None, (1, 1), Outcome.won),
    ("OU", "Üst", 2.5, (2, 1), Outcome.won),
    ("OU", "Alt", 2.5, (2, 1), Outcome.lost),
    ("BTTS", "Var", None, (1, 0), Outcome.lost),
    ("DNB", "1", None, (0, 0), Outcome.void),
    ("SPREAD", "1", -5.5, (90, 85), Outcome.lost),
    ("SPREAD", "2", -5.5, (90, 85), Outcome.won),
    ("TOTAL", "Üst", 170.5, (90, 85), Outcome.won),
    ("CS", "2-1", None, (2, 1), Outcome.won),
])
def test_settle_leg(market, sel, line, res, exp):
    assert settle_leg(market, sel, line, _res(*res)) == exp


def test_settle_stats_and_pending():
    r = _res(1, 0, ht=(1, 0), HC=6, AC=5, HY=2, AY=3, HR=0, AR=1)
    assert settle_leg("CORNERS_OU", "Üst", 9.5, r) == Outcome.won
    assert settle_leg("CARDS_OU", "Üst", 5.5, r) == Outcome.won
    assert settle_leg("HT_OU", "Alt", 1.5, r) == Outcome.won
    assert settle_leg("CORNERS_OU", "Üst", 9.5, _res(1, 0)) == Outcome.pending
    assert settle_leg("1X2", "1", None, None) == Outcome.pending


def test_settle_coupon():
    assert settle_coupon([Outcome.won, Outcome.won], [1.5, 2.0]) == (Outcome.won, 3.0)
    assert settle_coupon([Outcome.won, Outcome.void], [1.5, 2.0]) == (Outcome.won, 1.5)
    assert settle_coupon([Outcome.won, Outcome.lost], [1.5, 2.0])[0] == Outcome.lost
    assert settle_coupon([Outcome.won, Outcome.pending], [1.5, 2.0])[0] == Outcome.pending


# ---------------------------------------------------------------- sistem kuponları
def test_system_evaluate_matches_bruteforce():
    import math
    from itertools import combinations

    from app.coupons.systems import evaluate, settle_system
    odds, probs, sizes = [2.0, 2.5, 1.8, 2.2], [0.5, 0.4, 0.55, 0.45], [2, 3, 4]
    ev = evaluate(odds, probs, sizes)
    assert ev["columns"] == 11
    # Beklenen dönüş = kolonların beklenen dönüşlerinin ortalaması (doğrusallık)
    cols = [c for k in sizes for c in combinations(range(4), k)]
    exp = sum(math.prod(odds[i] * probs[i] for i in c) for c in cols) / len(cols)
    assert ev["expected_return"] == pytest.approx(exp)
    assert sum(r.probability for r in ev["table"]) == pytest.approx(1.0, abs=1e-3)
    assert ev["p_all"] == pytest.approx(math.prod(probs))
    one = next(r for r in ev["table"] if r.correct == 1)
    assert one.return_max == 0  # 2'li kolon için en az iki maç tutmalı
    # Sonuçlandırma: 3 maç tuttu, biri yattı
    st, ret = settle_system(odds, ["won", "won", "won", "lost"], sizes)
    expected = (2.0 * 2.5 + 2.0 * 1.8 + 2.5 * 1.8 + 2.0 * 2.5 * 1.8) / 11
    assert ret == pytest.approx(expected, abs=1e-4) and st == "won"
    assert settle_system(odds, ["won", "pending", "lost", "lost"], sizes)[0] == "pending"
    assert settle_system(odds, ["lost"] * 4, sizes) == ("lost", 0.0)


def test_mackolik_mbs():
    day = parse((FIX / "mackolik_2026-12-15.json").read_bytes())
    city = next(f for f in day.fixtures if f.home == "Manchester City")
    assert city.mbs == 1
    assert all(f.mbs in (None, 1, 2, 3, 4) for f in day.fixtures)
