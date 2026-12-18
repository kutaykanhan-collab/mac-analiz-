"""Günün bülteni ve dünün karnesi (ana sayfanın en üstü).

Bülten: bugünün kısa özeti (incelenen maç, en güçlü seçim, planlar, sürpriz alarmı, en gollü lig).
Karne: dünkü kuponların, planların ve tekli seçimlerin nasıl sonuçlandığı.
"""
from __future__ import annotations

from datetime import date, timedelta


def yesterday_report(coupons: list[dict], plans: list[dict], d: date) -> dict | None:
    if not coupons and not plans:
        return None
    settled = [c for c in coupons if c["status"] in ("won", "lost")]
    won = [c for c in settled if c["status"] == "won"]
    legs = [lg for c in coupons for lg in c["legs"] if lg["outcome"] in ("won", "lost")]
    seen, uniq = set(), []
    for lg in legs:
        k = (lg["match_id"], lg["market"], lg["selection"], lg.get("line"))
        if k not in seen:
            seen.add(k)
            uniq.append(lg)
    best = max(won, key=lambda c: c["total_odds"], default=None)
    hits = sorted([lg for lg in uniq if lg["outcome"] == "won"], key=lambda x: -x["odds"])[:3]
    return {
        "day": d.isoformat(),
        "coupons": len(coupons), "settled": len(settled), "won": len(won),
        "pending": len(coupons) - len(settled),
        "best": {"name": best["name"], "odds": best["total_odds"]} if best else None,
        "legs_hit": sum(1 for x in uniq if x["outcome"] == "won"), "legs_total": len(uniq),
        "top_hits": [{"label": x["label"], "home": x["home"], "away": x["away"], "odds": x["odds"]} for x in hits],
        "plans": [{"short": p.get("short", p["name"]), "status": p["status"],
                   "steps_won": sum(1 for s in p["steps"] if s["outcome"] == "won"), "steps": len(p["steps"]),
                   "total_odds": p["total_odds"]} for p in plans],
    }


def today_brief(matches: list[dict], coupons: list[dict], plans: list[dict], upsets: list[dict],
                leagues: list[dict]) -> list[str]:
    lines = []
    analysed = [m for m in matches if m.get("data_quality") not in (None, "none")]
    lines.append(f"Bugün {len(matches)} maç bültende, {len(analysed)} tanesi analiz edildi.")
    picks = [m for m in matches if m.get("best_pick")]
    if picks:
        top = max(picks, key=lambda m: (m["best_pick"]["strength"], -abs(m["best_pick"]["odds"] - 1.7)))
        bp = top["best_pick"]
        lines.append(f"Günün en güçlü seçimi: {top['home']['name']} – {top['away']['name']}, "
                     f"{bp['label'].split(': ')[-1]} ({bp['odds']:.2f}).")
    if plans:
        first = min((s["kickoff"] for p in plans for s in p["steps"]), default=None)
        names = ", ".join(f"{p.get('short', p['name'])} {p['total_odds']:.2f}" for p in plans)
        lines.append(f"Planlar hazır ({names})" + (f"; ilk adım {first[11:16]}'de." if first else "."))
    strong = [u for u in upsets if u["level"] == "guclu"]
    if strong:
        u = strong[0]
        lines.append(f"Sürpriz alarmı: {u['home']} – {u['away']} maçında favori {u['favorite']} şüpheli görünüyor.")
    if leagues:
        g = max((x for x in leagues if x["n"] >= 30), key=lambda x: x["avg_goals"], default=None)
        if g:
            lines.append(f"Bugünün en gollü ligi: {g['name']} (maç başı {g['avg_goals']:.1f} gol, %{g['over25']} 2.5 Üst).")
    return lines


def build_brief(store, today: date, matches: list[dict], coupons: list[dict], upsets: list[dict],
                leagues: list[dict]) -> dict:
    y = today - timedelta(days=1)
    return {"day": today.isoformat(),
            "lines": today_brief(matches, coupons, store.plans(today) or [], upsets, leagues),
            "yesterday": yesterday_report(store.coupons(y) or [], store.plans(y) or [], y)}
