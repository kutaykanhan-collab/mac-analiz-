"""Canlı modelin geri testi ve parametre ayarı.

  python -m scripts.live_backtest --matches ../../data/live/maclar.jsonl --csv-dir <football-data CSV klasörü>
      [--params-out ../web/public/live/params.json] [--report-out ../../docs/live_report.json]

Veri: FotMob'dan toplanmış ~1.100 maç (dakika dakika şut, xG, gol, kırmızı kart).
Maç öncesi beklenti: football-data'daki Avrupa ortalama oranlarından (1X2 + 2.5 Alt/Üst) çıkarılır.
Her maçta 5., 10., …, 85. dakikalarda "o anki bilgiyle" tahmin yapılır, sonra gerçekle karşılaştırılır.
Maçların %70'inde parametre ayarlanır, kalan %30'da (hiç görülmemiş maçlarda) ölçülür.
"""
from __future__ import annotations

import argparse
import itertools
import json
import math
import random
import sys
from collections import defaultdict
from dataclasses import replace
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.analysis.poisson import fit_lambdas_to_targets  # noqa: E402
from app.analysis.value import devig  # noqa: E402
from app.live.model import LiveParams, outputs, rates  # noqa: E402
from app.pipeline.name_match import similarity  # noqa: E402
from app.providers.football_data import parse_csv  # noqa: E402

CHECK = [(m, 1) for m in (5, 10, 15, 20, 25, 30, 35, 40)] + [(m, 2) for m in (50, 55, 60, 65, 70, 75, 80, 85)]


def _before(t: float, M: int, half: int) -> bool:
    return (t <= 45 and t < M) if half == 1 else (t <= 45 or t < M)


def snapshots(m: dict) -> list[dict]:
    out = []
    goals = sorted(m["goals"], key=lambda g: (g[0], g[1]))
    for M, half in CHECK:
        past = [g for g in goals if _before(g[0], M, half)]
        future = [g for g in goals if g not in past]
        gh = sum(1 for g in past if g[2] == 1)
        ga = len(past) - gh
        if half == 1:
            nxt10 = sum(1 for g in future if g[0] < M + 10 and g[0] <= 45)
        else:
            nxt10 = sum(1 for g in future if g[0] < M + 10)
        first = future[0] if future else None
        xh = xa = 0.0
        sh = sa = 0
        for mn, _, home, xg, _, _, per in m["shots"]:
            ok = (per == "FirstHalf" and (half == 2 or mn < M)) or (per == "SecondHalf" and half == 2 and mn < M)
            if ok:
                if home:
                    xh += xg
                    sh += 1
                else:
                    xa += xg
                    sa += 1
        rh = sum(1 for t, _, h in m["reds"] if h == 1 and _before(t, M, half))
        ra = sum(1 for t, _, h in m["reds"] if h == 0 and _before(t, M, half))
        fh, fa = m["hg"], m["ag"]
        out.append({"M": M, "half": half, "gh": gh, "ga": ga, "xh": xh, "xa": xa, "sh": sh, "sa": sa, "rh": rh, "ra": ra,
                    "more": 1 if future else 0, "next10": 1 if nxt10 else 0,
                    "next": "none" if first is None else ("1" if first[2] == 1 else "2"),
                    "result": "1" if fh > fa else ("X" if fh == fa else "2")})
    return out


def prior_from_stats(st: dict) -> tuple[float, float] | None:
    try:
        p1, px, p2 = devig([st["odds_AvgH"], st["odds_AvgD"], st["odds_AvgA"]], "power")
        o25 = None
        if "odds_Avg>2.5" in st and "odds_Avg<2.5" in st:
            o25 = devig([st["odds_Avg>2.5"], st["odds_Avg<2.5"]], "power")[0]
        return fit_lambdas_to_targets(1.4, 1.1, -0.05, p1 - p2, o25 if o25 is not None else 0.52)
    except (KeyError, ValueError):
        return None


def ll(p: float, y: int) -> float:
    p = min(max(p, 1e-4), 1 - 1e-4)
    return -(y * math.log(p) + (1 - y) * math.log(1 - p))


def mll(probs: dict[str, float], y: str) -> float:
    return -math.log(min(max(probs[y], 1e-4), 1.0))


def predict(lh, la, s, p: LiveParams, tempo: str):
    if tempo == "xg":
        xh, xa = s["xh"], s["xa"]
    elif tempo == "shots":
        xh, xa = s["sh"] * p.xg_per_shot, s["sa"] * p.xg_per_shot
    else:
        xh = xa = None
    r = rates(lh, la, s["M"], s["half"], xh, xa, s["gh"], s["ga"], s["rh"], s["ra"], p)
    return r, outputs(r, s["gh"], s["ga"])


def score(rows, p: LiveParams, tempo: str) -> dict[str, float]:
    acc = defaultdict(float)
    for lh, la, s in rows:
        r, o = predict(lh, la, s, p, tempo)
        acc["more"] += ll(o["p_goal"], s["more"])
        acc["next10"] += ll(o["p_next10"], s["next10"])
        acc["next"] += mll({"1": o["next_home"], "2": o["next_away"], "none": o["p_no_goal"]}, s["next"])
        acc["result"] += mll(o["result"], s["result"])
    n = max(len(rows), 1)
    out = {k: round(v / n, 5) for k, v in acc.items()}
    out["total"] = round(sum(out.values()), 5)
    return out


def fit(rows, base: LiveParams, tempo: str, grid: dict[str, tuple]) -> LiveParams:
    """Izgara araması: dört hedefin toplam log-kaybını en aza indiren parametreler."""
    keys = list(grid)
    best, best_s = base, score(rows, base, tempo)["total"]
    for vals in itertools.product(*(grid[k] for k in keys)):
        p = replace(base, **dict(zip(keys, vals, strict=False)))
        s = score(rows, p, tempo)["total"]
        if s < best_s:
            best, best_s = p, s
    return best


def calibration(rows, p: LiveParams, tempo: str, key: str) -> list[dict]:
    bins = [(0, .2), (.2, .4), (.4, .6), (.6, .8), (.8, 1.01)]
    acc = {b: [0, 0, 0.0] for b in bins}
    for lh, la, s in rows:
        _, o = predict(lh, la, s, p, tempo)
        pr, y = {"more": (o["p_goal"], s["more"]), "no_more": (o["p_no_goal"], 1 - s["more"]),
                 "next10": (o["p_next10"], s["next10"])}[key]
        for b in bins:
            if b[0] <= pr < b[1]:
                acc[b][0] += 1
                acc[b][1] += y
                acc[b][2] += pr
    return [{"range": f"{int(lo * 100)}-{min(int(hi * 100), 100)}%", "n": n,
             "predicted": round(sp / n, 3) if n else None, "observed": round(k / n, 3) if n else None}
            for (lo, hi), (n, k, sp) in acc.items()]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--matches", type=Path, required=True)
    ap.add_argument("--csv-dir", type=Path, required=True)
    ap.add_argument("--params-out", type=Path)
    ap.add_argument("--report-out", type=Path)
    a = ap.parse_args()

    matches = [json.loads(x) for x in a.matches.read_text(encoding="utf-8").splitlines() if x.strip()]
    fd = []
    for p in a.csv_dir.glob("*_[0-9][0-9][0-9][0-9].csv"):
        fd += parse_csv(p.read_bytes(), p.stem.split("_")[0])
    by_key = defaultdict(list)
    for r in fd:
        by_key[r.competition].append(r)

    groups, skipped = [], 0
    for m in matches:
        if m["hg"] is None or len(m["goals"]) != m["hg"] + m["ag"]:
            skipped += 1
            continue
        d = date.fromisoformat(m["tarih"])
        best, bs = None, 0.0
        for r in by_key.get(f"fd:{m['lig']}", []):
            if abs((r.date - d).days) <= 1:
                s = similarity(m["ev"], r.home) + similarity(m["dep"], r.away)
                if s > bs:
                    best, bs = r, s
        pri = prior_from_stats(best.stats) if best is not None and bs >= 1.4 else None
        if pri is None:
            skipped += 1
            continue
        groups.append([(pri[0], pri[1], s) for s in snapshots(m)])
    random.seed(11)
    random.shuffle(groups)
    cut = int(len(groups) * 0.7)
    train = [r for g in groups[:cut] for r in g]
    test = [r for g in groups[cut:] for r in g]
    print(f"{len(matches)} maç; oranla eşleşen {len(groups)} (atlanan {skipped}); "
          f"eğitim {len(train)}, test {len(test)} an", file=sys.stderr)

    flat = LiveParams(T0=1e9, trail=1.0, lead=1.0, red_self=1.0, red_opp=1.0, g=0.0, use_tempo=False)
    m_time = fit(train, flat, "none", {"g": (0.0, 0.3, 0.6, 0.9), "stoppage2": (4.0, 6.0, 8.0), "scale": (0.95, 1.0, 1.05, 1.1)})
    m_state = fit(train, replace(m_time), "none", {"trail": (1.0, 1.1, 1.2, 1.3), "lead": (0.85, 0.95, 1.0),
                                                     "red_self": (0.6, 0.7, 0.85), "red_opp": (1.0, 1.15, 1.3)})
    m_xg = fit(train, replace(m_state, use_tempo=True), "xg", {"T0": (60, 120, 240, 480, 960)})
    m_xg = fit(train, m_xg, "xg", {"trail": (1.0, 1.1, 1.2), "scale": (0.95, 1.0, 1.05)})
    m_shot = fit(train, replace(m_state, use_tempo=True), "shots", {"T0": (60, 120, 240, 480, 960),
                                                                     "xg_per_shot": (0.09, 0.108, 0.125)})
    m_shot = fit(train, m_shot, "shots", {"trail": (1.0, 1.1, 1.2), "scale": (0.95, 1.0, 1.05)})

    variants = [
        ("Yalnızca maç öncesi beklenti, düz zaman", flat, "none"),
        ("+ zaman profili ve uzatma", m_time, "none"),
        ("+ skor durumu ve kırmızı kart", m_state, "none"),
        ("+ şut temposu (canlıda kullanılan)", m_shot, "shots"),
        ("+ gerçek xG temposu", m_xg, "xg"),
    ]
    table = []
    for name, p, tempo in variants:
        table.append({"model": name, **score(test, p, tempo)})
    report = {
        "matches": len(groups), "train_snapshots": len(train), "test_snapshots": len(test),
        "comparison": table,
        "params_shots": m_shot.to_dict(), "params_xg": m_xg.to_dict(),
        "calibration_no_more": calibration(test, m_shot, "shots", "no_more"),
        "calibration_next10": calibration(test, m_shot, "shots", "next10"),
    }
    print(json.dumps(report, ensure_ascii=False, indent=1))
    if a.params_out:
        a.params_out.parent.mkdir(parents=True, exist_ok=True)
        a.params_out.write_text(json.dumps({"shots": m_shot.to_dict(), "xg": m_xg.to_dict(),
                                            "base": m_state.to_dict()}, indent=1), encoding="utf-8")
    if a.report_out:
        a.report_out.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
