"""Sunucusuz mod: GitHub Actions'ta çalışır, sonuçları JSON dosyalarına yazar, GitHub Pages yayınlar.

Kalıcı durum (repoya commit edilir, küçük dosyalar):
  data/results/YYYY-MM-DD.json      biten maçlar (tüm ligler, futbol + basketbol)
  data/coupons/YYYY-MM-DD.json      günün kuponları ve sonuçları
  data/predictions/YYYY-MM-DD.json  ana marketlerin olasılıkları ve sonuçları (kalibrasyon için)

Site verisi (yalnızca Pages'e yüklenir, commit edilmez):
  <site>/data/meta.json             son güncelleme, günler, istatistik
  <site>/data/days/YYYY-MM-DD.json  maç özetleri + kuponlar
  <site>/data/match/<id>.json       maç başına tam analiz
  <site>/data/archive.json          son 120 günün kuponları
  <site>/data/performance.json      strateji performansı + kalibrasyon
"""
from __future__ import annotations

import json
import logging
import re
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from ..analysis.domain import MatchAnalysis, Result
from ..analysis.params import ModelParams
from ..analysis.upsets import upset_alerts
from ..coupons.bankroll import pick_rolling_leg, plan
from ..coupons.plans import pick_pool
from ..coupons.settlement import Outcome, settle_coupon, settle_leg
from ..coupons.systems import settle_system
from ..providers.football_data import FootballDataProvider, parse_csv
from ..providers.mackolik import MackolikProvider, ParsedDay, parse
from . import odds_track
from .brief import build_brief
from .daily import DayInput, run_day
from .teams import build_teams_and_leagues

log = logging.getLogger(__name__)
TZ = ZoneInfo("Europe/Istanbul")
CAL_MARKETS = {"1X2", "OU", "BTTS", "DC", "ML"}
STAT_MARKETS = {"CORNERS_OU", "CARDS_OU", "SHOTS_OU", "SOT_OU"}


def _dump(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def _load(path: Path, default=None):
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        return default


# ------------------------------------------------------------------ sonuç deposu
class Store:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.results_dir = root / "results"
        self.coupons_dir = root / "coupons"
        self.pred_dir = root / "predictions"

    def has_results(self, d: date) -> bool:
        return (self.results_dir / f"{d.isoformat()}.json").exists()

    def save_results(self, d: date, results: list[Result]) -> None:
        old = {r["external_id"]: r for r in _load(self.results_dir / f"{d.isoformat()}.json", [])}
        for r in results:
            old[r.external_id or f"{r.home}-{r.away}"] = r.model_dump(mode="json", exclude_defaults=True)
        _dump(self.results_dir / f"{d.isoformat()}.json", sorted(old.values(), key=lambda x: x.get("external_id", "")))

    def results(self, start: date, end: date) -> list[Result]:
        out = []
        for p in sorted(self.results_dir.glob("*.json")):
            try:
                d = date.fromisoformat(p.stem)
            except ValueError:
                continue
            if start <= d <= end:
                out.extend(Result.model_validate(x) for x in _load(p, []))
        return out

    def result_index(self, start: date, end: date) -> dict[str, Result]:
        return {r.external_id: r for r in self.results(start, end) if r.external_id}

    def coupons(self, d: date) -> list[dict] | None:
        return _load(self.coupons_dir / f"{d.isoformat()}.json")

    def save_coupons(self, d: date, coupons: list[dict]) -> None:
        _dump(self.coupons_dir / f"{d.isoformat()}.json", coupons)

    def systems(self, d: date) -> list[dict] | None:
        return _load(self.root / "systems" / f"{d.isoformat()}.json")

    def save_systems(self, d: date, systems: list[dict]) -> None:
        _dump(self.root / "systems" / f"{d.isoformat()}.json", systems)

    def plans(self, d: date) -> list[dict] | None:
        return _load(self.root / "plans" / f"{d.isoformat()}.json")

    def save_plans(self, d: date, plans: list[dict]) -> None:
        _dump(self.root / "plans" / f"{d.isoformat()}.json", plans)

    def plan_days(self) -> list[date]:
        out = []
        for p in (self.root / "plans").glob("*.json"):
            try:
                out.append(date.fromisoformat(p.stem))
            except ValueError:
                pass
        return sorted(out)

    def rolling(self) -> dict:
        return _load(self.root / "rolling" / "chains.json", None) or {"chains": []}

    def save_rolling(self, state: dict) -> None:
        _dump(self.root / "rolling" / "chains.json", state)

    def system_days(self) -> list[date]:
        out = []
        for p in (self.root / "systems").glob("*.json"):
            try:
                out.append(date.fromisoformat(p.stem))
            except ValueError:
                pass
        return sorted(out)

    def coupon_days(self) -> list[date]:
        out = []
        for p in self.coupons_dir.glob("*.json"):
            try:
                out.append(date.fromisoformat(p.stem))
            except ValueError:
                pass
        return sorted(out)


# ------------------------------------------------------------------ veri çekme
def fetch(store: Store, today: date, mk: MackolikProvider, backfill_days: int, max_backfill_per_run: int) -> ParsedDay:
    """Bugünün bülteni + son 3 günün sonuçları + eksik geçmiş günler."""
    for k in range(3, 0, -1):
        d = today - timedelta(days=k)
        store.save_results(d, mk.day(d).results)
    missing = [today - timedelta(days=k) for k in range(4, backfill_days + 1)
               if not store.has_results(today - timedelta(days=k))]
    for d in missing[:max_backfill_per_run]:
        store.save_results(d, mk.day(d).results)
    if missing:
        log.info("Geçmiş doldurma: %d gün eklendi, %d gün kaldı", min(len(missing), max_backfill_per_run),
                 max(len(missing) - max_backfill_per_run, 0))
    day = mk.day(today)
    store.save_results(today, day.results)
    return day


# ------------------------------------------------------------------ dönüştürme
def summary(a: MatchAnalysis) -> dict:
    fx = a.fixture
    get = {(m.market, m.selection, m.line): m.p_final for m in a.markets}
    edges = [m.edge for m in a.markets if m.edge is not None]
    return {
        "id": fx.external_id, "external_id": fx.external_id, "sport": fx.sport.value,
        "competition": fx.competition_name or fx.competition, "competition_key": fx.competition,
        "country": fx.country, "kickoff": fx.kickoff.isoformat(), "status": "scheduled",
        "home": {"id": fx.home_id or fx.home, "name": fx.home}, "away": {"id": fx.away_id or fx.away, "name": fx.away},
        "home_score": None, "away_score": None, "data_quality": a.data_quality,
        "exp_home": a.exp_home, "exp_away": a.exp_away,
        "p_home": get.get(("1X2", "1", None), get.get(("ML", "1", None))),
        "p_draw": get.get(("1X2", "X", None)),
        "p_away": get.get(("1X2", "2", None), get.get(("ML", "2", None))),
        "p_over25": get.get(("OU", "Üst", 2.5)), "p_btts": get.get(("BTTS", "Var", None)),
        "best_edge": max(edges) if edges else None,
        "is_derby": any(f.name == "Derbi" for f in a.factors),
        "best_pick": ({k: a.recommendations[0][k] for k in ("label", "odds", "odds_estimated", "strength", "family", "market")}
                      if a.recommendations else None),
    }


def coupon_dict(c, idx: int) -> dict:
    d = c.model_dump(mode="json")
    legs = []
    for j, l in enumerate(c.legs):
        legs.append({"id": idx * 100 + j, "match_id": l.fixture_id, "home": l.home, "away": l.away, "sport": l.sport,
                     "competition": l.competition_name or l.competition, "competition_key": l.competition,
                     "kickoff": l.kickoff.isoformat(), "market": l.market, "selection": l.selection, "line": l.line,
                     "label": l.label, "odds": l.odds, "odds_estimated": l.odds_estimated, "p": round(l.p, 4),
                     "outcome": "pending", "strength": l.strength, "family": l.family, "reasons": l.reasons})
    return {"id": idx, "day": d["date"], "strategy": c.strategy, "name": c.name, "risk": c.risk,
            "kind": c.kind, "strength": c.strength, "same_match": c.same_match,
            "total_odds": c.total_odds, "p_hit": c.p_hit, "expected_value": c.expected_value, "stake_pct": c.stake_pct,
            "odds_estimated": c.odds_estimated, "rationale": c.rationale, "status": "pending", "settled_odds": None,
            "source": "auto", "model_version": c.model_version, "legs": legs}


def system_dict(sc, idx: int) -> dict:
    d = sc.model_dump(mode="json")
    d["id"] = idx
    d["day"] = d.pop("date")
    d["status"] = "pending"
    d["settled_return"] = None
    d["legs"] = [{"id": idx * 100 + j, "match_id": l.fixture_id, "home": l.home, "away": l.away, "sport": l.sport,
                  "competition": l.competition_name or l.competition, "kickoff": l.kickoff.isoformat(),
                  "market": l.market, "selection": l.selection, "line": l.line, "label": l.label, "odds": l.odds,
                  "odds_estimated": l.odds_estimated, "p": round(l.p, 4), "outcome": "pending"}
                 for j, l in enumerate(sc.legs)]
    return d


# ------------------------------------------------------------------ sonuçlandırma
def _detailed_lookup(detailed: list[Result]) -> dict[tuple, Result]:
    return {(r.date, r.home, r.away): r for r in detailed}


def settle_all(store: Store, today: date, detailed: list[Result], name_maps: dict[str, str]) -> dict:
    idx = store.result_index(today - timedelta(days=140), today)
    det = _detailed_lookup(detailed)
    n = 0
    def settle_legs(legs: list[dict], d: date) -> tuple[list[Outcome], bool]:
        outs, changed = [], False
        for l in legs:
            if l["outcome"] != "pending":
                outs.append(Outcome(l["outcome"]))
                continue
            r = idx.get(l["match_id"])
            if l["market"] in STAT_MARKETS:
                dr = None
                if r is not None:
                    h, a = name_maps.get(r.home_id or ""), name_maps.get(r.away_id or "")
                    for dd in (0, -1, 1):
                        dr = det.get((r.date + timedelta(days=dd), h, a)) if h and a else None
                        if dr:
                            break
                o = settle_leg(l["market"], l["selection"], l["line"], dr) if dr else Outcome.pending
            else:
                o = settle_leg(l["market"], l["selection"], l["line"], r)
            # Sonuç ya da istatistik 5 gün içinde gelmezse (erteleme, veri yok) ayak iade sayılır
            if o == Outcome.pending and (today - d).days > 5:
                o = Outcome.void
            if o != Outcome.pending:
                l["outcome"] = o.value
                changed = True
            outs.append(o)
        return outs, changed

    for d in store.coupon_days():
        if d < today - timedelta(days=120):
            continue
        cs = store.coupons(d) or []
        changed = False
        for c in cs:
            if not any(l["outcome"] == "pending" for l in c["legs"]):
                continue
            outs, ch = settle_legs(c["legs"], d)
            changed |= ch
            if c["status"] == "pending":
                st, odds = settle_coupon(outs, [l["odds"] for l in c["legs"]])
                if st != Outcome.pending:
                    c["status"], c["settled_odds"] = st.value, odds
                    changed = True
                    n += 1
        if changed:
            store.save_coupons(d, cs)
    for d in store.system_days():
        if d < today - timedelta(days=120):
            continue
        ss = store.systems(d) or []
        changed = False
        for sc in ss:
            if sc.get("status", "pending") != "pending":
                continue
            _, ch = settle_legs(sc["legs"], d)
            st, ret = settle_system([l["odds"] for l in sc["legs"]], [l["outcome"] for l in sc["legs"]], sc["sizes"])
            if st != "pending":
                sc["status"], sc["settled_return"] = st, ret
                ch = True
            changed |= ch
        if changed:
            store.save_systems(d, ss)
    # Gün içi planlar (rolling / piramit / paroli)
    for d in store.plan_days():
        if d < today - timedelta(days=60):
            continue
        ps = store.plans(d) or []
        changed = False
        for pl in ps:
            if pl["status"] != "pending":
                continue
            for stp in pl["steps"]:
                if stp["outcome"] != "pending":
                    continue
                outs, ch = settle_legs(stp["legs"], d)
                changed |= ch
                st, _ = settle_coupon(outs, [lg["odds"] for lg in stp["legs"]])
                if st != Outcome.pending:
                    stp["outcome"] = st.value
                    changed = True
            if settle_plan(pl):
                changed = True
        if changed:
            store.save_plans(d, ps)
    # Kasa planı zincirleri
    state = store.rolling()
    changed = False
    for ch in state["chains"]:
        for run in ch["runs"]:
            if run["status"] != "active":
                continue
            pend = [s for s in run["steps"] if s["outcome"] == "pending"]
            if not pend:
                continue
            _, c2 = settle_legs(pend, date.fromisoformat(pend[0]["day"]))
            changed |= c2
            _advance_run(run, ch)
    if changed:
        store.save_rolling(state)
    # Tahminler
    for p in sorted(store.pred_dir.glob("*.json")):
        try:
            d = date.fromisoformat(p.stem)
        except ValueError:
            continue
        if d < today - timedelta(days=10):
            continue
        rows = _load(p, [])
        changed = False
        for row in rows:
            if row.get("o"):
                continue
            o = settle_leg(row["m"], row["s"], row.get("l"), idx.get(row["id"]))
            if o in (Outcome.won, Outcome.lost):
                row["o"] = "won" if o == Outcome.won else "lost"
                changed = True
        if changed:
            _dump(p, rows)
    return {"settled_coupons": n}


# ------------------------------------------------------------------ kasa planları
ROLLING_CHAINS = [
    {"key": "zincir", "name": "Zincir (rolling)", "bank_frac": 0.0, "target_steps": 5, "stake": 100.0},
    {"key": "piramit", "name": "Piramit (kârın yarısı kasaya)", "bank_frac": 0.5, "target_steps": 5, "stake": 100.0},
]


def apply_clv(store: Store, today: date, now: datetime) -> None:
    """Başlamış maçlardaki kupon/plan ayaklarına kapanış oranını yazar (son 3 gün)."""
    now_iso = now.isoformat()
    for back in range(0, 3):
        d = today - timedelta(days=back)
        hist = odds_track.load(store.root, d)
        if not hist:
            continue

        def mark(legs: list[dict], _h=hist) -> bool:
            ch = False
            for lg in legs:
                if "close_odds" in lg or lg["kickoff"] > now_iso:
                    continue
                k = odds_track.leg_key(lg["market"], lg["selection"], lg.get("line"))
                if not k:
                    continue
                c = odds_track.closing(_h, lg["match_id"], k, lg["kickoff"])
                lg["close_odds"] = c
                ch = True
            return ch

        cs = store.coupons(d) or []
        if any([mark(c["legs"]) for c in cs]):
            store.save_coupons(d, cs)
        ps = store.plans(d) or []
        if any([mark([lg for st in pl["steps"] for lg in st["legs"]]) for pl in ps]):
            store.save_plans(d, ps)


def leg_accuracy(store: Store, today: date, days: int = 120) -> dict:
    """Kupon ayaklarının market türüne ve güç göstergesine göre gerçek/beklenen isabeti."""
    fam: dict[str, list[tuple[float, int]]] = defaultdict(list)
    strg: dict[int, list[tuple[float, int]]] = defaultdict(list)
    for d in store.coupon_days():
        if d < today - timedelta(days=days):
            continue
        for c in store.coupons(d) or []:
            for lg in c["legs"]:
                if lg["outcome"] not in ("won", "lost") or lg.get("p") is None:
                    continue
                y = 1 if lg["outcome"] == "won" else 0
                fam[lg.get("family") or lg["market"]].append((lg["p"], y))
                if lg.get("strength"):
                    strg[int(lg["strength"])].append((lg["p"], y))

    def rows(dct):
        return [{"key": str(k), "n": len(v), "hit": round(sum(y for _, y in v) / len(v), 4),
                 "expected": round(sum(p for p, _ in v) / len(v), 4)} for k, v in sorted(dct.items()) if v]
    return {"by_family": rows(fam), "by_strength": rows(strg)}


def clv_summary(store: Store, today: date, days: int = 60) -> dict:
    vals = []
    for d in store.coupon_days():
        if d < today - timedelta(days=days):
            continue
        for c in store.coupons(d) or []:
            for lg in c["legs"]:
                if lg.get("close_odds"):
                    vals.append(lg["odds"] / lg["close_odds"] - 1)
    n = len(vals)
    return {"n": n, "avg": round(sum(vals) / n, 4) if n else None,
            "beat": round(sum(1 for v in vals if v > 0) / n, 4) if n else None,
            "same": round(sum(1 for v in vals if v == 0) / n, 4) if n else None}


def settle_plan(pl: dict) -> bool:
    """Adım sonuçlarından planın durumunu ve 100 birimlik dönüşünü hesaplar."""
    bal, banked = 100.0, 0.0
    status = "pending"
    reached = 0
    for stp in pl["steps"]:
        o = stp["outcome"]
        if o == "pending":
            break
        if o == "lost":
            bal, status = 0.0, "lost"
            break
        if o == "won":
            profit = bal * (stp["odds"] - 1)
            banked += profit * pl["bank_frac"]
            bal += profit * (1 - pl["bank_frac"])
        reached += 1
    else:
        status = "won"
    if status == "pending":
        return False
    pl.update(status=status, steps_won=sum(1 for x in pl["steps"] if x["outcome"] == "won"),
              settled_return=round(bal + banked, 2))
    return True


def plan_performance(store: Store, today: date, days: int = 60) -> list[dict]:
    by: dict[str, list[dict]] = defaultdict(list)
    for d in store.plan_days():
        if d >= today - timedelta(days=days):
            for pl in store.plans(d) or []:
                by[pl["key"]].append(pl)
    out = []
    for key, lst in by.items():
        done = [x for x in lst if x["status"] != "pending"]
        n = len(done)
        out.append({"key": key, "name": lst[0]["name"], "plans": len(lst), "settled": n,
                    "completed": sum(1 for x in done if x["status"] == "won"),
                    "expected_complete": round(sum(x["p_complete"] for x in done) / n, 4) if n else None,
                    "avg_steps_won": round(sum(x.get("steps_won", 0) for x in done) / n, 2) if n else None,
                    "roi": round(sum(x["settled_return"] for x in done) / (100 * n) - 1, 4) if n else None})
    return out


def _advance_run(run: dict, ch: dict) -> None:
    """Sonuçlanan adımları zincire işler: bakiye, kasa ve durum."""
    bal, banked = run["stake"], 0.0
    status = "active"
    for s in run["steps"]:
        if s["outcome"] == "pending":
            break
        if s["outcome"] == "lost":
            bal, status = 0.0, "busted"
            break
        if s["outcome"] == "won":
            profit = bal * (s["odds"] - 1)
            banked += profit * ch["bank_frac"]
            bal += profit * (1 - ch["bank_frac"])
        # iade: bakiye aynen devreder
    won = sum(1 for s in run["steps"] if s["outcome"] == "won")
    if status == "active" and won >= ch["target_steps"]:
        status = "completed"
    run.update(balance=round(bal, 2), banked=round(banked, 2), status=status,
               final=round(bal + banked, 2) if status != "active" else None)


def update_rolling(store: Store, today: date, coupons: list[dict], now_iso: str) -> dict:
    """Her zincire günde en çok bir adım ekler (önceki adım kazandıysa ya da zincir yeniyse)."""
    state = store.rolling()
    have = {c["key"]: c for c in state["chains"]}
    leg = pick_rolling_leg(coupons, now_iso)
    for spec in ROLLING_CHAINS:
        ch = have.get(spec["key"])
        if ch is None:
            ch = {**spec, "runs": []}
            state["chains"].append(ch)
        else:
            ch.update({k: spec[k] for k in ("name", "bank_frac", "target_steps")})
        run = next((r for r in ch["runs"] if r["status"] == "active"), None)
        if leg is None:
            continue
        if run is None:
            run = {"id": f"{spec['key']}-{today.isoformat()}", "start": today.isoformat(), "stake": spec["stake"],
                   "status": "active", "balance": spec["stake"], "banked": 0.0, "final": None, "steps": []}
            ch["runs"].append(run)
        if any(s["outcome"] == "pending" for s in run["steps"]) or any(s["day"] == today.isoformat() for s in run["steps"]):
            continue
        run["steps"].append({"day": today.isoformat(), "match_id": leg["match_id"], "home": leg["home"],
                             "away": leg["away"], "competition": leg.get("competition"), "kickoff": leg["kickoff"],
                             "market": leg["market"], "selection": leg["selection"], "line": leg["line"],
                             "label": leg["label"], "odds": leg["odds"], "p": leg["p"],
                             "strength": leg.get("strength"), "reasons": leg.get("reasons") or [],
                             "outcome": "pending"})
    for ch in state["chains"]:
        ch["runs"] = ch["runs"][-30:]
    store.save_rolling(state)
    return state


def rolling_site(state: dict) -> dict:
    """Site için zincir durumu + her zincirin olası sonları (kalan adımlar için ort. oran/olasılık)."""
    out = []
    for ch in state["chains"]:
        runs = ch["runs"]
        done = [r for r in runs if r["status"] in ("completed", "busted")]
        active = next((r for r in runs if r["status"] == "active"), None)
        hist = [s for r in runs for s in r["steps"] if s["outcome"] in ("won", "lost")]
        avg_o = sum(s["odds"] for s in hist) / len(hist) if hist else 1.55
        avg_p = sum(s["p"] for s in hist) / len(hist) if hist else 0.68
        proj = plan([avg_o] * ch["target_steps"], [avg_p] * ch["target_steps"], ch["stake"], ch["bank_frac"])
        out.append({
            "key": ch["key"], "name": ch["name"], "bank_frac": ch["bank_frac"], "target_steps": ch["target_steps"],
            "stake": ch["stake"], "active": active, "history": list(reversed(done))[:15],
            "stats": {"runs": len(done), "completed": sum(1 for r in done if r["status"] == "completed"),
                      "staked": ch["stake"] * len(done), "returned": round(sum(r["final"] or 0 for r in done), 2),
                      "steps_won": sum(1 for s in hist if s["outcome"] == "won"), "steps_settled": len(hist)},
            "projection": {"odds": round(avg_o, 2), "p": round(avg_p, 3), "p_complete": round(proj["p_complete"], 4),
                           "expected_return": round(proj["expected_return"], 2), "p_profit": round(proj["p_profit"], 4),
                           "max_return": round(proj["max_return"], 2)},
        })
    return {"chains": out}


def performance(store: Store, today: date, days: int = 120) -> dict:
    since = today - timedelta(days=days)
    by: dict[str, list[dict]] = defaultdict(list)
    for d in store.coupon_days():
        if d >= since:
            for c in store.coupons(d) or []:
                by[c["strategy"]].append(c)
    strategies = []
    for key, lst in sorted(by.items()):
        settled = [c for c in lst if c["status"] in ("won", "lost")]
        won = [c for c in settled if c["status"] == "won"]
        n = len(settled)
        strategies.append({
            "strategy": key, "name": lst[0]["name"], "coupons": len(lst), "settled": n, "won": len(won),
            "hit_rate": round(len(won) / n, 4) if n else None,
            "expected_hit_rate": round(sum(c["p_hit"] for c in settled) / n, 4) if n else None,
            "roi_flat": round((sum(c["settled_odds"] or 0 for c in won) - n) / n, 4) if n else None,
            "avg_odds": round(sum(c["total_odds"] for c in lst) / len(lst), 2),
        })
    buckets: dict[int, list[tuple[float, int]]] = defaultdict(list)
    brier, total = 0.0, 0
    for p in store.pred_dir.glob("*.json"):
        try:
            if date.fromisoformat(p.stem) < since:
                continue
        except ValueError:
            continue
        for row in _load(p, []):
            if row.get("o") not in ("won", "lost"):
                continue
            y = 1 if row["o"] == "won" else 0
            buckets[min(int(row["p"] * 10), 9)].append((row["p"], y))
            brier += (row["p"] - y) ** 2
            total += 1
    cal = [{"bucket": f"{b * 10}-{b * 10 + 10}%", "n": len(v), "predicted": round(sum(x[0] for x in v) / len(v), 4),
            "observed": round(sum(x[1] for x in v) / len(v), 4)} for b, v in sorted(buckets.items())]
    sys_rows = []
    by_sys: dict[str, list[dict]] = defaultdict(list)
    for d in store.system_days():
        if d >= since:
            for sc in store.systems(d) or []:
                by_sys[sc["key"]].append(sc)
    for key, lst in sorted(by_sys.items()):
        done = [x for x in lst if x.get("settled_return") is not None]
        n = len(done)
        sys_rows.append({
            "key": key, "name": lst[0]["name"], "count": len(lst), "settled": n,
            "any_return": sum(1 for x in done if x["settled_return"] > 0),
            "profit": sum(1 for x in done if x["settled_return"] > 1),
            "roi": round(sum(x["settled_return"] for x in done) / n - 1, 4) if n else None,
            "expected_roi": round(sum(x["expected_return"] for x in done) / n - 1, 4) if n else None,
        })
    return {"clv": clv_summary(store, today), "legs": leg_accuracy(store, today),
            "since": since.isoformat(), "strategies": strategies, "systems": sys_rows, "calibration": cal,
            "brier": round(brier / total, 4) if total else None, "total_predictions": total}


# ------------------------------------------------------------------ ana akış
def build(data_dir: Path, site_dir: Path, today: date | None = None, offline_archive: Path | None = None,
          backfill_days: int = 240, max_backfill_per_run: int = 90, history_days: int = 400) -> dict:
    today = today or datetime.now(TZ).date()
    store = Store(data_dir)

    if offline_archive:  # test: arşiv klasöründeki Maçkolik dosyalarından
        bulletin = ParsedDay()
        for p in sorted(offline_archive.glob("mackolik_*.json")):
            pd_ = parse(p.read_bytes())
            d = date.fromisoformat(p.stem.split("_", 1)[1])
            if d < today:
                store.save_results(d, pd_.results)
            if d == today:
                bulletin = pd_
        detailed = []
        for p in offline_archive.glob("*_[0-9][0-9][0-9][0-9].csv"):
            detailed += parse_csv(p.read_bytes(), p.stem.split("_")[0])
    else:
        mk = MackolikProvider()
        bulletin = fetch(store, today, mk, backfill_days, max_backfill_per_run)
        detailed = FootballDataProvider().results(today)

    params = ModelParams()
    inp = DayInput(day=today, fixtures=bulletin.fixtures,
                   results=store.results(today - timedelta(days=history_days), today - timedelta(days=1)),
                   detailed_results=detailed)
    out = run_day(inp, params, now=datetime.now(TZ) if not offline_archive else datetime.combine(today, datetime.min.time(), TZ))

    # Kuponlar günde bir kez üretilir; sonraki çalıştırmalar yalnızca analizi tazeler
    coupons = store.coupons(today)
    if not coupons:
        coupons = [coupon_dict(c, i + 1 + int(today.strftime("%y%m%d")) * 10) for i, c in enumerate(out.coupons)]
        store.save_coupons(today, coupons)
    systems = store.systems(today)
    if systems is None:
        systems = [system_dict(sc, i + 1 + int(today.strftime("%y%m%d")) * 10 + 5) for i, sc in enumerate(out.systems)]
        store.save_systems(today, systems)

    # Kalibrasyon için ana market tahminleri (maç başlamadan önceki son tahmin kalır)
    pred_path = store.pred_dir / f"{today.isoformat()}.json"
    preds = {(r["id"], r["m"], r["s"], r.get("l")): r for r in _load(pred_path, [])}
    now = datetime.now(TZ)
    for a in out.analyses:
        if a.data_quality in ("none",) or (not offline_archive and a.fixture.kickoff <= now):
            continue
        for m in a.markets:
            if m.market in CAL_MARKETS and (m.market != "OU" or m.line == 2.5):
                preds[(a.fixture.external_id, m.market, m.selection, m.line)] = {
                    "id": a.fixture.external_id, "m": m.market, "s": m.selection, "l": m.line, "p": m.p_final,
                    "q": a.data_quality}
    _dump(pred_path, list(preds.values()))

    settle = settle_all(store, today, detailed, out.name_map)
    # Gün içi planlar günde bir kez (ilk uygun çalıştırmada) üretilir
    if not store.plans(today) and out.plans:
        store.save_plans(today, [{**pl, "day": today.isoformat(), "id": f"{pl['key']}-{today.isoformat()}"}
                                 for pl in out.plans])

    # ---- oran hareketi ve kapanış oranı (CLV)
    now_t = datetime.combine(today, datetime.min.time(), TZ) + timedelta(hours=9) if offline_archive else datetime.now(TZ)
    odds_hist = odds_track.record(store.root, today, bulletin.fixtures, now_t)
    apply_clv(store, today, now_t)

    # ---- site verisi
    sdata = site_dir / "data"
    if (sdata / "match").exists():
        for f in (sdata / "match").glob("*.json"):
            f.unlink()
    matches = []
    for a in out.analyses:
        s = summary(a)
        matches.append(s)
        _dump(sdata / "match" / f"{_safe(a.fixture.external_id)}.json",
              {"match": s, "analysis": a.model_dump(mode="json"),
               "odds_history": odds_track.history_points(odds_hist, a.fixture.external_id)})
    # Takım sayfaları ve lig eğilimleri
    if (sdata / "team").exists():
        for f in (sdata / "team").glob("*.json"):
            f.unlink()
    teams, leagues = build_teams_and_leagues(inp.results, out.analyses, today)
    for k, t in teams.items():
        _dump(sdata / "team" / f"{team_file(k)}.json", t)
    _dump(sdata / "leagues.json", {"day": today.isoformat(), "leagues": leagues})
    _dump(sdata / "picks.json", {"day": today.isoformat(), "generated_at": now_t.isoformat(timespec="minutes"),
                                 "picks": pick_pool(out.analyses, now=now_t)})
    upsets = upset_alerts(out.analyses)
    _dump(sdata / "days" / f"{today.isoformat()}.json",
          {"day": today.isoformat(), "matches": matches, "coupons": coupons, "systems": store.systems(today) or [],
           "moves": odds_track.moves(odds_hist, out.analyses), "upsets": upsets})
    _dump(sdata / "brief.json", build_brief(store, today, matches, coupons, upsets, leagues))
    # Önceki günlerin kuponları (maç listesi olmadan)
    archive = []
    for d in reversed(store.coupon_days()):
        if d < today - timedelta(days=120):
            break
        cs = store.coupons(d) or []
        archive.extend(cs)
        if d != today:
            _dump(sdata / "days" / f"{d.isoformat()}.json",
                  {"day": d.isoformat(), "matches": [], "coupons": cs, "systems": store.systems(d) or []})
    _dump(sdata / "archive.json", archive)
    sys_archive = []
    for d in reversed(store.system_days()):
        if d < today - timedelta(days=120):
            break
        sys_archive.extend(store.systems(d) or [])
    _dump(sdata / "systems.json", sys_archive)
    _dump(sdata / "performance.json", performance(store, today))
    hist = []
    for d in reversed(store.plan_days()):
        if d >= today or d < today - timedelta(days=30):
            continue
        hist.extend(store.plans(d) or [])
    _dump(sdata / "plans.json", {"day": today.isoformat(), "today": store.plans(today) or [], "history": hist,
                                 "performance": plan_performance(store, today)})
    meta = {"generated_at": datetime.now(TZ).isoformat(timespec="minutes"), "today": today.isoformat(),
            "days": [d.isoformat() for d in store.coupon_days()][-120:], "stats": out.stats, "settle": settle,
            "model_version": params.version}
    _dump(sdata / "meta.json", meta)
    return meta


def team_file(key: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]", "_", key)


def _safe(ext_id: str) -> str:
    return ext_id.replace(":", "-")
