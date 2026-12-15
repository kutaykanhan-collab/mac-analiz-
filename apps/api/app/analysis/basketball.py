"""Basketbol maç analizi.

Beklenen sayılar LinearRatings'ten gelir. Fark (ev − dep) ve toplam sayı normal
dağılımla modellenir; standart sapmalar turnuvanın geçmiş artıklarından ölçülür.
Maç uzatmaya gidebildiği için beraberlik yoktur: P(ev kazanır) = P(fark > 0).
"""
from __future__ import annotations

from scipy.stats import norm

from .domain import Context, Fixture, MarketPrediction, MatchAnalysis, akey, hkey
from .params import ModelParams
from .ratings import LinearRatings
from .value import blend, devig, edge, fair_odds

MAX_REASONABLE_PTS = 160.0


def _lines(center: float, step: float, n: int = 2) -> list[float]:
    base = round(center) + 0.5
    return [base + step * k for k in range(-n, n + 1)]


def analyze_basketball(fx: Fixture, ratings: LinearRatings, ctx: Context | None = None,
                       params: ModelParams | None = None) -> MatchAnalysis:
    p = params or ModelParams()
    need = p.basketball.min_team_matches
    nh, na = ratings.matches_of(hkey(fx)), ratings.matches_of(akey(fx))
    odds = {f"{o.market}|{o.selection}|{'' if o.line is None else o.line}": o.price for o in fx.odds}
    if nh >= need and na >= need:
        quality, w = "thin", p.blend.model_weight_thin
    elif nh >= 1 and na >= 1:
        quality, w = "cold", p.blend.model_weight_cold
    else:
        quality, w = ("odds_only", 0.0) if fx.odds else ("none", 0.0)
    res = MatchAnalysis(fixture=fx, model_version=p.version, data_quality=quality)
    if quality in ("none", "odds_only") and "ML|1|" not in odds:
        res.data_quality = "none"
        res.notes.append("Takımlar için geçmiş veri yok; analiz yapılamadı.")
        return res

    eh, ea = ratings.expected(hkey(fx), akey(fx), fx.competition, fx.neutral)
    if not (20 < eh < MAX_REASONABLE_PTS and 20 < ea < MAX_REASONABLE_PTS):
        res.data_quality = "none"
        res.notes.append("Model beklentisi makul aralık dışında; analiz atlandı.")
        return res
    sd_m, sd_t = ratings.sds(fx.competition)
    mu_m, mu_t = eh - ea, eh + ea
    p_home = float(1 - norm.cdf(0, mu_m, sd_m))

    # Piyasa: maç sonucu (uzatmalar dahil)
    p_mkt = None
    if "ML|1|" in odds and "ML|2|" in odds:
        ph, pa = devig([odds["ML|1|"], odds["ML|2|"]], p.blend.devig_method)
        p_mkt = ph
    p_home_f = blend(p_home, p_mkt, w)
    if p_mkt is not None:
        res.notes.append("Olasılıklar oranlardan türetildi (takım verisi yok)." if quality == "odds_only"
                         else f"Nihai olasılık: %{w * 100:.0f} model + %{(1 - w) * 100:.0f} piyasa.")
        # Fark ortalamasını karışım olasılığına oturt
        mu_m = float(norm.ppf(min(max(p_home_f, 0.001), 0.999)) * sd_m)
    res.exp_home, res.exp_away = round((mu_t + mu_m) / 2, 1), round((mu_t - mu_m) / 2, 1)

    def add(mk: str, sel: str, line: float | None, pm: float, pf: float, pmk: float | None = None) -> None:
        key = f"{mk}|{sel}|{'' if line is None else line}"
        o = odds.get(key)
        res.markets.append(MarketPrediction(market=mk, selection=sel, line=line, p_model=round(pm, 4),
                                            p_market=round(pmk, 4) if pmk is not None else None, p_final=round(pf, 4),
                                            odds=o, fair_odds=round(fair_odds(pf), 2),
                                            edge=round(edge(pf, o), 4) if o else None, has_odds=o is not None))

    add("ML", "1", None, p_home, p_home_f, p_mkt)
    add("ML", "2", None, 1 - p_home, 1 - p_home_f, (1 - p_mkt) if p_mkt is not None else None)

    # Handikap çizgileri: ev sahibi çizgiyi aşar mı (ev −x)
    spread_lines = sorted({o.line for o in fx.odds if o.market == "SPREAD" and o.line is not None}) or \
        [-(abs(round(mu_m)) + 0.5) * (1 if mu_m > 0 else -1) + k for k in (-3, 0, 3)]
    for line in spread_lines:
        pr = float(1 - norm.cdf(-line, mu_m, sd_m))  # fark > −line
        add("SPREAD", "1", line, pr, pr)
        add("SPREAD", "2", line, 1 - pr, 1 - pr)

    total_lines = sorted({o.line for o in fx.odds if o.market == "TOTAL" and o.line is not None}) or _lines(mu_t, 4.0)
    for line in total_lines:
        po = float(1 - norm.cdf(line, mu_t, sd_t))
        add("TOTAL", "Üst", line, po, po)
        add("TOTAL", "Alt", line, 1 - po, 1 - po)

    # Takım sayıları
    sd_team = sd_t / 1.6
    for side, mu in (("HOME", res.exp_home), ("AWAY", res.exp_away)):
        for line in _lines(mu, 3.0, 1):
            po = float(1 - norm.cdf(line, mu, sd_team))
            add(f"TEAM_{side}_TOTAL", "Üst", line, po, po)
    res.notes.append(f"Beklenen fark {mu_m:+.1f} (σ={sd_m:.1f}), toplam {mu_t:.1f} (σ={sd_t:.1f}).")
    if quality == "cold":
        res.notes.append("Az maç verisi: tahmin turnuva ortalamasına yakın.")
    return res
