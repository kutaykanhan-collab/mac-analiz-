from datetime import date

import pytest

from app.coupons.bankroll import pick_rolling_leg, plan, steps_for_target
from app.pipeline.static_site import ROLLING_CHAINS, Store, _advance_run, rolling_site, update_rolling


def test_rolling_plan_exact():
    r = plan([2.0, 2.0], [0.5, 0.5], stake=100)
    assert r["max_return"] == pytest.approx(400)
    assert r["p_complete"] == pytest.approx(0.25)
    assert r["expected_return"] == pytest.approx(100)  # adil oranlarda beklenen dönüş korunur
    assert sum(e["probability"] for e in r["ends"]) == pytest.approx(1)


def test_pyramid_keeps_bank():
    r = plan([2.0, 2.0], [0.5, 0.5], stake=100, bank_frac=0.5)
    # 1. adım: kâr 100 → 50 kasa, 150 masada; 2. adım: kâr 150 → 75 kasa
    assert r["steps"][0]["banked"] == pytest.approx(50)
    assert r["max_return"] == pytest.approx(225 + 125)
    assert r["ends"][1]["return"] == pytest.approx(50)  # 2. adımda kayıp: kasa kalır
    assert r["expected_return"] == pytest.approx(100)
    assert r["p_any_return"] > plan([2.0, 2.0], [0.5, 0.5])["p_any_return"]


def test_steps_for_target():
    assert steps_for_target(1.5, 7.0) == 5


def test_pick_and_chain(tmp_path):
    legs = [{"match_id": "mk:1", "home": "A", "away": "B", "kickoff": "2026-12-18T20:00:00+03:00", "market": "OU",
             "selection": "Üst", "line": 2.5, "label": "2.5 Üst", "odds": 1.55, "p": 0.7, "strength": 5,
             "sport": "football"},
            {"match_id": "mk:2", "home": "C", "away": "D", "kickoff": "2026-12-18T20:00:00+03:00", "market": "OU",
             "selection": "Üst", "line": 1.5, "label": "1.5 Üst", "odds": 1.20, "p": 0.85, "strength": 5,
             "sport": "football"}]
    coupons = [{"kind": "tekli", "legs": legs}]
    assert pick_rolling_leg(coupons, "2026-12-18T10:00:00+03:00")["match_id"] == "mk:1"
    assert pick_rolling_leg(coupons, "2026-12-18T21:00:00+03:00") is None
    store = Store(tmp_path)
    st = update_rolling(store, date(2026, 12, 18), coupons, "2026-12-18T10:00:00+03:00")
    assert len(st["chains"]) == len(ROLLING_CHAINS)
    ch = st["chains"][1]
    run = ch["runs"][0]
    run["steps"][0]["outcome"] = "won"
    _advance_run(run, ch)
    assert run["balance"] == pytest.approx(127.5) and run["banked"] == pytest.approx(27.5)
    run["steps"].append({**run["steps"][0], "day": "2026-12-19", "outcome": "lost"})
    _advance_run(run, ch)
    assert run["status"] == "busted" and run["final"] == pytest.approx(27.5)
    site = rolling_site(st)
    assert site["chains"][1]["stats"]["returned"] == pytest.approx(27.5)


def test_kelly_and_drawdown():
    from app.coupons.bankroll import drawdown_probability, growth_rate, kelly_fraction, simultaneous_kelly
    assert kelly_fraction(0.6, 2.0) == pytest.approx(0.2)
    assert kelly_fraction(0.4, 2.0) == 0
    assert simultaneous_kelly([(0.6, 2.0)])[0] == pytest.approx(0.2, abs=1e-6)
    two = simultaneous_kelly([(0.6, 2.0), (0.6, 2.0)])
    assert two[0] == pytest.approx(two[1], abs=1e-6) and two[0] < 0.2  # birlikte daha küçük
    assert drawdown_probability(1.0, 0.5) == pytest.approx(0.5)
    assert drawdown_probability(0.5, 0.5) == pytest.approx(0.125)
    # Kelly'nin iki katı büyümeyi sıfıra indirir
    assert growth_rate(0.6, 2.0, 0.4) < 1e-3
    assert growth_rate(0.6, 2.0, 0.2) > growth_rate(0.6, 2.0, 0.1)
