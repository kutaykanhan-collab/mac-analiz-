from datetime import date

from app.analysis.domain import Result, Sport
from app.pipeline.static_site import Store, performance, settle_all


def _coupon(day, legs):
    return {"id": 1, "day": day.isoformat(), "strategy": "dengeli", "name": "Dengeli", "risk": "medium", "total_odds": 3.0,
            "p_hit": 0.3, "expected_value": -0.1, "stake_pct": 0, "odds_estimated": False, "rationale": [],
            "status": "pending", "settled_odds": None, "source": "auto", "legs": legs}


def _leg(mid, market, sel, line, odds):
    return {"id": 1, "match_id": mid, "market": market, "selection": sel, "line": line, "odds": odds, "outcome": "pending"}


def test_settle_and_performance(tmp_path):
    st = Store(tmp_path)
    d = date(2026, 12, 10)
    st.save_results(d, [
        Result(external_id="mk:1", sport=Sport.football, date=d, competition="c", home="A", away="B", home_score=2, away_score=1),
        Result(external_id="mk:2", sport=Sport.football, date=d, competition="c", home="C", away="D", home_score=0, away_score=0),
    ])
    st.save_coupons(d, [
        _coupon(d, [_leg("mk:1", "1X2", "1", None, 1.5), _leg("mk:2", "OU", "Alt", 2.5, 2.0)]),
        _coupon(d, [_leg("mk:1", "BTTS", "Yok", None, 1.8)]),
        _coupon(d, [_leg("mk:9", "1X2", "1", None, 1.8)]),  # sonucu hiç gelmeyen maç
    ])
    settle_all(st, date(2026, 12, 11), [], {})
    cs = st.coupons(d)
    assert cs[0]["status"] == "won" and cs[0]["settled_odds"] == 3.0
    assert cs[1]["status"] == "lost"
    assert cs[2]["status"] == "pending"
    settle_all(st, date(2026, 12, 20), [], {})
    assert st.coupons(d)[2]["status"] == "void"  # 5 günden sonra iade
    perf = performance(st, date(2026, 12, 20))
    s = perf["strategies"][0]
    assert s["settled"] == 2 and s["won"] == 1 and s["roi_flat"] == 0.5
