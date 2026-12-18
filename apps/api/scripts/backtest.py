"""Geri test: geçmiş bültenlerdeki gerçek iddaa oranlarıyla modeli ve kupon stratejilerini sınar.

  python -m scripts.backtest --archive DIR --results ../../data/results [--csv-dir DIR] [--out rapor.json]

archive: maç günü kaydedilmiş Maçkolik bültenleri (mackolik_YYYY-MM-DD.json, oranlarla)
results: sonuç deposu (data/results/*.json). Her gün yalnızca o günden ÖNCEKİ sonuçlarla model kurulur.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.analysis.domain import Result  # noqa: E402
from app.analysis.params import ModelParams  # noqa: E402
from app.coupons.settlement import Outcome, settle_coupon, settle_leg  # noqa: E402
from app.coupons.systems import settle_system  # noqa: E402
from app.pipeline.daily import DayInput, run_day  # noqa: E402
from app.providers.football_data import parse_csv  # noqa: E402
from app.providers.mackolik import parse  # noqa: E402


def load_results(d: Path) -> list[Result]:
    out = []
    for p in sorted(d.glob("*.json")):
        out.extend(Result.model_validate(x) for x in json.loads(p.read_text()))
    return out


def ll(p: float, y: int) -> float:
    p = min(max(p, 1e-6), 1 - 1e-6)
    return -(y * math.log(p) + (1 - y) * math.log(1 - p))


def run(archive: Path, results_dir: Path, csv_dir: Path | None, params: ModelParams, start: date | None = None,
        end: date | None = None, verbose: bool = True) -> dict:
    results = load_results(results_dir)
    by_id = {r.external_id: r for r in results if r.external_id}
    detailed = []
    for p in (csv_dir or archive).glob("*_[0-9][0-9][0-9][0-9].csv"):
        detailed += parse_csv(p.read_bytes(), p.stem.split("_")[0])

    # Market bazında: (kaynak) -> [log-loss toplamı, n]
    scores: dict[str, list[float]] = defaultdict(lambda: [0.0, 0.0, 0.0, 0])  # market, model, final, n
    legs_rows: list[dict] = []
    coupon_rows: list[dict] = []
    system_rows: list[dict] = []
    plan_rows: list[dict] = []
    days = sorted(archive.glob("mackolik_*.json"))
    for p in days:
        d = date.fromisoformat(p.stem.split("_", 1)[1])
        if (start and d < start) or (end and d > end):
            continue
        fixtures = [f for f in parse(p.read_bytes()).fixtures if f.odds]
        fixtures = [f for f in fixtures if f.external_id in by_id]
        if not fixtures:
            continue
        hist = [r for r in results if d - timedelta(days=400) <= r.date < d]
        out = run_day(DayInput(day=d, fixtures=fixtures, results=hist,
                               detailed_results=[r for r in detailed if r.date < d]), params)
        for a in out.analyses:
            r = by_id.get(a.fixture.external_id)
            if r is None or a.data_quality == "none":
                continue
            for m in a.markets:
                if m.market not in ("1X2", "OU") or m.p_market is None or (m.market == "OU" and m.line != 2.5):
                    continue
                o = settle_leg(m.market, m.selection, m.line, r)
                if o not in (Outcome.won, Outcome.lost):
                    continue
                y = 1 if o == Outcome.won else 0
                key = f"{m.market}|{a.data_quality}"
                s = scores[key]
                s[0] += ll(m.p_market, y)
                s[1] += ll(m.p_model, y)
                s[2] += ll(m.p_final, y)
                s[3] += 1
                legs_rows.append({"day": d.isoformat(), "q": a.data_quality, "market": m.market, "sel": m.selection,
                                  "p": m.p_final, "pm": m.p_market, "pmod": m.p_model, "odds": m.odds, "y": y,
                                  "comp": a.fixture.competition})
        # Korner/kart/şut ayakları football-data istatistikleriyle sonuçlandırılır (Maçkolik sonucunda yok)
        det_idx = {(r.date, r.home, r.away): r for r in detailed if r.stats}

        def result_for(leg, _det=det_idx, _nm=out.name_map):
            r = by_id.get(leg.fixture_id)
            if r is None or leg.market not in ("CORNERS_OU", "CARDS_OU", "SHOTS_OU", "SOT_OU"):
                return r
            h, a = _nm.get(r.home_id or ""), _nm.get(r.away_id or "")
            for dd in (0, -1, 1):
                x = _det.get((r.date + timedelta(days=dd), h, a))
                if x is not None:
                    return x
            return None

        for c in out.coupons:
            outs = [settle_leg(l.market, l.selection, l.line, result_for(l)) for l in c.legs]
            st, od = settle_coupon(outs, [l.odds for l in c.legs])
            coupon_rows.append({"day": d.isoformat(), "strategy": c.strategy, "status": st.value, "odds": c.total_odds,
                                "settled_odds": od, "p_hit": c.p_hit, "ev": c.expected_value,
                                "legs": [{"market": l.market, "sel": l.selection, "line": l.line, "p": l.p,
                                          "strength": l.strength, "est": l.odds_estimated, "o": o.value}
                                         for l, o in zip(c.legs, outs, strict=True)]})
        for pl in out.plans:
            steps = []
            for stp in pl["steps"]:
                outs = []
                for lg in stp["legs"]:
                    class _L:  # result_for, Leg benzeri nesne bekler
                        fixture_id = lg["match_id"]
                        market = lg["market"]
                    outs.append(settle_leg(lg["market"], lg["selection"], lg["line"], result_for(_L)))
                st, _ = settle_coupon(outs, [lg["odds"] for lg in stp["legs"]])
                steps.append({"o": st.value, "odds": stp["odds"], "p": stp["p"], "strength": stp["strength"],
                              "est": stp["estimated"], "markets": [lg["market"] for lg in stp["legs"]]})
            plan_rows.append({"day": d.isoformat(), "key": pl["key"], "conf": pl["confidence"],
                              "p_complete": pl["p_complete"], "total_odds": pl["total_odds"],
                              "bank_frac": pl["bank_frac"], "steps": steps})
        for sc in out.systems:
            outs = [settle_leg(l.market, l.selection, l.line, by_id.get(l.fixture_id)).value for l in sc.legs]
            st, ret = settle_system([l.odds for l in sc.legs], outs, sc.sizes)
            system_rows.append({"day": d.isoformat(), "key": sc.key, "status": st, "return": ret,
                                "expected": sc.expected_return, "p_profit": sc.p_profit, "p_any": sc.p_any_return})
        if verbose:
            print(f"{d} maç {len(fixtures):3d} kupon {len(out.coupons)}", file=sys.stderr)

    report = {"logloss": {k: {"n": int(v[3]), "market": round(v[0] / v[3], 4), "model": round(v[1] / v[3], 4),
                              "final": round(v[2] / v[3], 4)} for k, v in sorted(scores.items()) if v[3]},
              "strategies": {}, "systems": {}, "legs": legs_rows, "coupons": coupon_rows,
              "plans": plan_rows, "plan_summary": plan_summary(plan_rows)}
    by_k: dict[str, list[dict]] = defaultdict(list)
    for r in system_rows:
        if r["return"] is not None:
            by_k[r["key"]].append(r)
    for k, lst in by_k.items():
        n = len(lst)
        report["systems"][k] = {"n": n, "any_return": sum(r["return"] > 0 for r in lst),
                                "profit": sum(r["return"] > 1 for r in lst),
                                "exp_p_profit": round(sum(r["p_profit"] for r in lst) / n, 3),
                                "roi": round(sum(r["return"] for r in lst) / n - 1, 3),
                                "expected_roi": round(sum(r["expected"] for r in lst) / n - 1, 3)}
    by_s: dict[str, list[dict]] = defaultdict(list)
    for c in coupon_rows:
        by_s[c["strategy"]].append(c)
    for s, lst in by_s.items():
        settled = [c for c in lst if c["status"] in ("won", "lost")]
        won = [c for c in settled if c["status"] == "won"]
        n = len(settled)
        report["strategies"][s] = {
            "n": n, "won": len(won), "hit": round(len(won) / n, 3) if n else None,
            "expected_hit": round(sum(c["p_hit"] for c in settled) / n, 3) if n else None,
            "roi": round((sum(c["settled_odds"] for c in won) - n) / n, 3) if n else None,
        }
    return report


def plan_summary(rows: list[dict]) -> dict:
    """Plan türü başına: tamamlanma (gerçek/beklenen), adım isabeti (gerçek/beklenen), 100 birimin dönüşü."""
    out: dict[str, dict] = {}
    for key in sorted({r["key"] for r in rows}):
        lst = [r for r in rows if r["key"] == key]
        done, ret, exp_c, comp = 0, 0.0, 0.0, 0
        st_n = st_w = 0
        st_p = 0.0
        for r in lst:
            bal, banked, ok, settled = 100.0, 0.0, True, True
            for s in r["steps"]:
                if s["o"] == "pending":
                    settled = False
                    break
                if s["o"] == "void":
                    continue
                st_n += 1
                st_p += s["p"]
                if s["o"] == "lost":
                    bal, ok = 0.0, False
                    break
                st_w += 1
                profit = bal * (s["odds"] - 1)
                banked += profit * r["bank_frac"]
                bal += profit * (1 - r["bank_frac"])
            if not settled:
                continue
            done += 1
            ret += bal + banked
            exp_c += r["p_complete"]
            comp += ok
        out[key] = {"n": done, "completed": comp, "expected_completed": round(exp_c, 1),
                    "roi": round(ret / (100 * done) - 1, 3) if done else None,
                    "step_n": st_n, "step_hit": round(st_w / st_n, 3) if st_n else None,
                    "step_expected": round(st_p / st_n, 3) if st_n else None}
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--archive", type=Path, required=True)
    ap.add_argument("--results", type=Path, required=True)
    ap.add_argument("--csv-dir", type=Path)
    ap.add_argument("--out", type=Path)
    ap.add_argument("--start", type=date.fromisoformat)
    ap.add_argument("--end", type=date.fromisoformat)
    a = ap.parse_args()
    rep = run(a.archive, a.results, a.csv_dir, ModelParams(), a.start, a.end)
    keys = ("logloss", "strategies", "systems", "plan_summary")
    print(json.dumps({k: v for k, v in rep.items() if k in keys}, ensure_ascii=False, indent=1))
    if a.out:
        a.out.write_text(json.dumps(rep, ensure_ascii=False))


if __name__ == "__main__":
    main()
