from datetime import datetime, timedelta, timezone

from app.analysis.domain import Fixture, Odds, Sport
from app.pipeline import odds_track

TZ = timezone(timedelta(hours=3))


def _fx(o1: float) -> Fixture:
    return Fixture(external_id="mk:1", sport=Sport.football, competition="x", home="A", away="B",
                   kickoff=datetime(2026, 12, 18, 20, 0, tzinfo=TZ),
                   odds=[Odds(market="1X2", selection="1", price=o1), Odds(market="1X2", selection="X", price=3.4),
                         Odds(market="1X2", selection="2", price=4.0), Odds(market="OU", selection="Üst", line=2.5, price=1.8)])


def test_record_and_clv(tmp_path):
    d = datetime(2026, 12, 18, tzinfo=TZ).date()
    odds_track.record(tmp_path, d, [_fx(2.0)], datetime(2026, 12, 18, 9, 17, tzinfo=TZ))
    odds_track.record(tmp_path, d, [_fx(2.0)], datetime(2026, 12, 18, 13, 17, tzinfo=TZ))  # değişmedi
    h = odds_track.record(tmp_path, d, [_fx(1.8)], datetime(2026, 12, 18, 17, 47, tzinfo=TZ))
    assert len(h["mk:1"]) == 2
    assert odds_track.closing(h, "mk:1", "1", "2026-12-18T20:00:00+03:00") == 1.8
    assert odds_track.opening(h, "mk:1", "1") == 2.0
    assert odds_track.leg_key("OU", "Üst", 2.5) == "O" and odds_track.leg_key("OU", "Üst", 3.5) is None
    pts = odds_track.history_points(h, "mk:1")
    assert {p["market"] for p in pts} == {"1X2", "OU"}
