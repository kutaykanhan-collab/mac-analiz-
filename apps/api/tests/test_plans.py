from datetime import UTC, datetime, timedelta

from app.coupons.picks import Pick
from app.coupons.plans import SPECS, Step, _best_chain
from app.pipeline.static_site import settle_plan

T0 = datetime(2026, 12, 18, 12, 0, tzinfo=UTC)


def _step(fid: str, hours: float, odds: float, p: float) -> Step:
    pk = Pick(fixture_id=fid, market="OU", selection="Üst", line=2.5, family="goals", p=p, odds=odds,
              odds_estimated=False, strength=4, supporting=4, total_signals=5)
    return Step(fid, T0 + timedelta(hours=hours), [pk], odds, p, False)


def test_chain_respects_time_gap_and_target():
    spec = SPECS[0]  # rolling: hedef 3.0
    steps = [_step("a", 0, 1.5, 0.7), _step("b", 1, 1.5, 0.9), _step("c", 2, 1.5, 0.7),
             _step("d", 4, 1.5, 0.7), _step("e", 6, 1.5, 0.7)]
    ch = _best_chain(steps, spec)
    ids = [s.fixture_id for s in ch]
    assert ids[0] == "b" or ids[0] == "a"
    for x, y in zip(ch, ch[1:], strict=False):
        assert y.kickoff - x.kickoff >= timedelta(minutes=115)
    import math
    assert math.prod(s.odds for s in ch) >= spec.target
    # b (0.9) a ve c'ye göre tercih edilir
    assert "b" in ids


def test_settle_plan_pyramid():
    pl = {"bank_frac": 0.5, "status": "pending",
          "steps": [{"odds": 2.0, "outcome": "won"}, {"odds": 2.0, "outcome": "lost"}]}
    assert settle_plan(pl)
    assert pl["status"] == "lost" and pl["settled_return"] == 50.0
    pl2 = {"bank_frac": 0.0, "status": "pending", "steps": [{"odds": 1.5, "outcome": "won"}, {"odds": 2.0, "outcome": "won"}]}
    settle_plan(pl2)
    assert pl2["status"] == "won" and pl2["settled_return"] == 300.0
    pl3 = {"bank_frac": 0.0, "status": "pending", "steps": [{"odds": 1.5, "outcome": "won"}, {"odds": 2.0, "outcome": "pending"}]}
    assert not settle_plan(pl3)
