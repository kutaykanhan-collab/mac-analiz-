"""Sürpriz alarmı: piyasanın favori gördüğü ama model ve formun şüpheli bulduğu maçlar.

Bir maç alarma girer, eğer:
  * favori net ama oranı oynanabilir (1.30–1.85) ve
  * modelin (piyasadan bağımsız) favori olasılığı piyasanınkinden en az 7 puan düşükse, ve
  * aşağıdaki form işaretlerinden en az biri varsa:
      - favorinin son 5 maçtaki puan ortalaması rakibinkinden düşük ya da 1.2'nin altında,
      - favori deplasmanda ve deplasman formu zayıf (≤1.2 puan/maç),
      - rakip son maçlarında az gol yiyor (≤0.9) ya da evinde kaybetmiyor.
Seviye, puan farkı ve işaret sayısına göre: dikkat / güçlü alarm.
Not: Alarm "favori kaybeder" demek değildir; favori oranının değersiz olabileceğini söyler.
Çifte şans (X2 / 1X) ya da beraberlikte iade gibi seçenekler bu yüzden önerilir.
"""
from __future__ import annotations

from .domain import MatchAnalysis


def _f(form: dict | None, side: str, part: str, key: str):
    try:
        return form[side][part][key]
    except (KeyError, TypeError):
        return None


def upset_alerts(analyses: list[MatchAnalysis]) -> list[dict]:
    out = []
    for a in analyses:
        if a.fixture.sport.value != "football" or a.data_quality not in ("rich", "thin"):
            continue
        res = {m.selection: m for m in a.markets if m.market == "1X2"}
        if len(res) < 3 or any(res[s].odds is None or res[s].p_market is None for s in ("1", "2")):
            continue
        fav = "1" if res["1"].odds <= res["2"].odds else "2"
        dog = "2" if fav == "1" else "1"
        m = res[fav]
        if not 1.30 <= m.odds <= 1.85:
            continue
        gap = m.p_market - m.p_model
        # Çok büyük fark genellikle modelin o maçı göremediğini gösterir (ör. farklı ülkelerden takımlar)
        if not 0.07 <= gap <= 0.22:
            continue
        fs, ds = ("home", "away") if fav == "1" else ("away", "home")
        fav_name = a.fixture.home if fav == "1" else a.fixture.away
        dog_name = a.fixture.away if fav == "1" else a.fixture.home
        signs = []
        f5 = _f(a.form, fs, "overall", "points_avg")
        d5 = _f(a.form, ds, "overall", "points_avg")
        if f5 is not None and d5 is not None and (f5 < d5 or f5 < 1.2):
            signs.append(f"{fav_name} son maçlarda maç başı {f5:.1f} puan aldı, {dog_name} {d5:.1f}")
        if fav == "2":
            aw = _f(a.form, "away", "away", "points_avg")
            if aw is not None and aw <= 1.2:
                signs.append(f"{fav_name} deplasmanda zayıf: maç başı {aw:.1f} puan")
        conc = _f(a.form, ds, "overall", "conceded")
        if conc is not None and conc <= 0.9:
            signs.append(f"{dog_name} maç başı yalnızca {conc:.1f} gol yiyor")
        if dog == "1":
            hl = _f(a.form, "home", "home", "L")
            hn = _f(a.form, "home", "home", "n")
            if hn and hn >= 4 and hl == 0:
                signs.append(f"{dog_name} evinde son {hn} maçta kaybetmedi")
        if not signs:
            continue
        level = "guclu" if gap >= 0.12 and len(signs) >= 2 else "dikkat"
        dc = next((x for x in a.markets if x.market == "DC" and x.selection == ("X2" if dog == "2" else "1X")), None)
        out.append({
            "match_id": a.fixture.external_id, "home": a.fixture.home, "away": a.fixture.away,
            "competition": a.fixture.competition_name or a.fixture.competition, "kickoff": a.fixture.kickoff.isoformat(),
            "favorite": fav_name, "underdog": dog_name, "fav_odds": m.odds,
            "p_market": round(m.p_market, 3), "p_model": round(m.p_model, 3), "gap": round(gap, 3),
            "signs": signs, "level": level,
            "hedge": ({"label": f"Çifte şans: {dog_name} kaybetmez", "odds": dc.odds, "fair": round(1 / dc.p_final, 2),
                       "p": round(dc.p_final, 3)} if dc else None),
        })
    out.sort(key=lambda x: (x["level"] != "guclu", -x["gap"]))
    return out[:12]
