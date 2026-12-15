"""Futbol maç analizi: gol modeli + piyasa karışımı + korner/kart/şut dağılımları."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field

from . import adjustments as adj
from .counts import DEFAULT_LINES, TEAM_LINES, CountModel
from .domain import Context, Distribution, Factor, Fixture, MarketPrediction, MatchAnalysis, akey, hkey
from .params import ModelParams
from .poisson import exact_scores, fit_lambdas_to_targets, goal_probs, score_matrix
from .ratings import PoissonRatings
from .value import blend, devig, edge, fair_odds

# Piyasada birbirini tamamlayan seçenek grupları (marj bu gruplar içinde temizlenir)
MARKET_GROUPS: dict[tuple[str, float | None], tuple[str, ...]] = {
    ("1X2", None): ("1", "X", "2"),
    ("OU", 2.5): ("Alt", "Üst"),
    ("OU", 1.5): ("Alt", "Üst"),
    ("OU", 3.5): ("Alt", "Üst"),
    ("BTTS", None): ("Var", "Yok"),
    ("HT_OU", 1.5): ("Alt", "Üst"),
}


@dataclass
class FootballModels:
    """Bir gün için kurulmuş tüm futbol modelleri."""
    ratings: PoissonRatings
    counts: dict[str, CountModel] = field(default_factory=dict)  # corners, cards, shots, sot
    name_map: dict[str, str] = field(default_factory=dict)       # bülten adı -> istatistik kaynağı adı


def market_probs(fixture: Fixture, method: str) -> dict[str, float]:
    """Fikstürün oranlarından marjı temizlenmiş piyasa olasılıkları. Anahtar 'MARKET|SEÇİM|ÇİZGİ'."""
    by: dict[tuple[str, float | None], dict[str, float]] = defaultdict(dict)
    for o in fixture.odds:
        by[(o.market, o.line)][o.selection] = o.price
    out: dict[str, float] = {}
    for (mk, line), sels in by.items():
        group = MARKET_GROUPS.get((mk, line))
        if not group or any(s not in sels for s in group):
            continue
        try:
            ps = devig([sels[s] for s in group], method)
        except ValueError:
            continue
        for s, p in zip(group, ps, strict=False):
            out[f"{mk}|{s}|{'' if line is None else line}"] = p
    return out


def odds_lookup(fixture: Fixture) -> dict[str, float]:
    return {f"{o.market}|{o.selection}|{'' if o.line is None else o.line}": o.price for o in fixture.odds}


def _split(key: str) -> tuple[str, str, float | None]:
    mk, sel, line = key.split("|")
    return mk, sel, (float(line) if line else None)


def _quality(models: FootballModels, fx: Fixture, p: ModelParams) -> str:
    r = models.ratings
    nh, na = r.matches_of(hkey(fx)), r.matches_of(akey(fx))
    need = p.football.min_team_matches
    if nh >= need and na >= need:
        c = models.counts.get("corners")
        rich = c is not None and c.ok and c.has(models.name_map.get(hkey(fx), fx.home)) and c.has(models.name_map.get(akey(fx), fx.away))
        return "rich" if rich else "thin"
    if nh >= 1 and na >= 1:
        return "cold"
    if nh + na >= need:  # biri hiç yok (ör. alt lig kupa rakibi): turnuva ortalaması kullanılır
        return "cold"
    return "odds_only" if fx.odds else "none"


def analyze_football(fx: Fixture, models: FootballModels, ctx: Context | None = None,
                     params: ModelParams | None = None) -> MatchAnalysis:
    p = params or ModelParams()
    ctx = ctx or Context()
    if not ctx.is_derby:
        d = adj.detect_derby(fx.home, fx.away)
        if d:
            ctx = ctx.model_copy(update={"is_derby": True, "derby_name": d})
    quality = _quality(models, fx, p)
    mkt = market_probs(fx, p.blend.devig_method)
    odds = odds_lookup(fx)
    res = MatchAnalysis(fixture=fx, model_version=p.version, data_quality=quality)

    if quality == "none":
        res.notes.append("Bu maç için ne geçmiş veri ne de oran var; analiz yapılamadı.")
        return res

    factors: list[Factor] = adj.goal_factors(ctx, fx.home, fx.away, p.adjust, fx.is_cup)
    rho = models.ratings.rho
    if quality == "odds_only":
        # Yalnızca piyasa: 1X2 ve Alt/Üst'e uyan gol beklentisi bulunur, türev marketler bundan çıkar
        sup = (mkt["1X2|1|"] - mkt["1X2|2|"]) if "1X2|1|" in mkt else None
        o25 = mkt.get("OU|Üst|2.5")
        if sup is None and o25 is None:
            res.notes.append("Oranlar eksik; analiz yapılamadı.")
            res.data_quality = "none"
            return res
        lh, la = fit_lambdas_to_targets(1.4, 1.1, rho, sup, o25, p.football.max_goals)
        w = 0.0
        res.notes.append("Takımlar için geçmiş veri yok: olasılıklar iddaa oranından (marjı temizlenmiş) türetildi.")
    else:
        lh0, la0 = models.ratings.lambdas(hkey(fx), akey(fx), fx.competition, fx.neutral)
        lh0, la0 = adj.apply(factors, lh0, la0)
        w = {"rich": p.blend.model_weight_rich, "thin": p.blend.model_weight_thin}.get(quality, p.blend.model_weight_cold)
        m0 = goal_probs(score_matrix(lh0, la0, rho, p.football.max_goals))
        sup_t = o25_t = None
        if "1X2|1|" in mkt:
            sup_t = blend(m0["1X2|1|"], mkt["1X2|1|"], w) - blend(m0["1X2|2|"], mkt["1X2|2|"], w)
        if "OU|Üst|2.5" in mkt:
            o25_t = blend(m0["OU|Üst|2.5"], mkt["OU|Üst|2.5"], w)
        if sup_t is not None or o25_t is not None:
            lh, la = fit_lambdas_to_targets(lh0, la0, rho, sup_t, o25_t, p.football.max_goals)
            res.notes.append(f"Nihai olasılık: %{w * 100:.0f} model + %{(1 - w) * 100:.0f} piyasa (marjı temizlenmiş iddaa oranı).")
        else:
            lh, la = lh0, la0
            res.notes.append("Oran yok: saf model olasılığı kullanıldı.")
        if quality == "cold":
            res.notes.append("Takımlardan en az biri için az maç verisi var; tahmin lig ortalamasına yakın tutuldu.")
        res.form = None

    # Model (karışımsız) olasılıkları — value karşılaştırması için
    if quality == "odds_only":
        pm = None
    else:
        pm = goal_probs(score_matrix(*adj.apply(factors, *models.ratings.lambdas(hkey(fx), akey(fx), fx.competition, fx.neutral)),
                                     rho, p.football.max_goals))
    m = score_matrix(lh, la, rho, p.football.max_goals)
    pf = goal_probs(m)
    # Oranı olan marketlerde nihai olasılık doğrudan karışımdır (matristen türetilmez)
    for key, pmk in mkt.items():
        if key in pf:
            pf[key] = blend(pm[key] if pm else pmk, pmk, w)
    res.exp_home, res.exp_away = round(lh, 3), round(la, 3)
    res.score_matrix = [[round(float(x), 5) for x in row[:7]] for row in m[:7]]
    res.top_scores = exact_scores(m)
    res.factors = factors

    for key, pfinal in pf.items():
        mk, sel, line = _split(key)
        o = odds.get(key)
        res.markets.append(MarketPrediction(
            market=mk, selection=sel, line=line,
            p_model=round(pm[key] if pm else pfinal, 4), p_market=round(mkt[key], 4) if key in mkt else None,
            p_final=round(pfinal, 4), odds=o, fair_odds=round(fair_odds(pfinal), 2),
            edge=round(edge(pfinal, o), 4) if o else None, has_odds=o is not None,
        ))
    for score, pr in res.top_scores:
        res.markets.append(MarketPrediction(market="CS", selection=score, p_model=round(pr, 4), p_final=round(pr, 4),
                                            fair_odds=round(fair_odds(pr), 2)))

    # İlk yarı
    hr_h, hr_a = models.ratings.ht_ratio
    mh = score_matrix(lh * hr_h, la * hr_a, 0.0, 6)
    ph = goal_probs(mh)
    for line in (0.5, 1.5):
        for sel in ("Üst", "Alt"):
            pr = ph[f"OU|{sel}|{line}"]
            key = f"HT_OU|{sel}|{line}"
            o = odds.get(key)
            res.markets.append(MarketPrediction(market="HT_OU", selection=sel, line=line, p_model=round(pr, 4),
                                                p_final=round(pr, 4), odds=o, fair_odds=round(fair_odds(pr), 2),
                                                edge=round(edge(pr, o), 4) if o else None, has_odds=o is not None))
    for sel in ("1", "X", "2"):
        pr = ph[f"1X2|{sel}|"]
        res.markets.append(MarketPrediction(market="HT_1X2", selection=sel, p_model=round(pr, 4), p_final=round(pr, 4),
                                            fair_odds=round(fair_odds(pr), 2)))

    # Korner / kart / şut
    if quality in ("rich", "thin", "cold"):
        _count_markets(res, fx, models, ctx, p, odds)
    return res


STAT_MARKET = {"corners": "CORNERS_OU", "cards": "CARDS_OU", "shots": "SHOTS_OU", "sot": "SOT_OU"}
STAT_TEAM_MARKET = {"corners": "CORNERS", "cards": "CARDS", "shots": "SHOTS", "sot": "SOT"}


def _count_markets(res: MatchAnalysis, fx: Fixture, models: FootballModels, ctx: Context, p: ModelParams,
                   odds: dict[str, float]) -> None:
    h = models.name_map.get(hkey(fx), fx.home)
    a = models.name_map.get(akey(fx), fx.away)
    card_f = adj.card_factors(ctx, p.adjust, fx.is_cup)
    for stat, cm in models.counts.items():
        if not cm.ok or not (cm.has(h) or cm.has(a)):
            continue
        factor = adj.product(card_f, "cards") if stat == "cards" else 1.0
        eh, ea, note = cm.expect(h, a, fx.competition, factor, fx.neutral, fx.referee if stat == "cards" else None)
        if note:
            res.notes.append(note)
        if stat == "cards":
            res.factors.extend(card_f)
        tot = eh + ea
        res.distributions.append(Distribution(stat=stat, exp_home=round(eh, 2), exp_away=round(ea, 2),
                                              exp_total=round(tot, 2), interval_60=cm.interval(tot),
                                              dispersion=round(cm.phi, 2), pmf_total=cm.pmf(tot)))
        for line in DEFAULT_LINES[stat]:
            po = cm.p_over(tot, line)
            for sel, pr in (("Üst", po), ("Alt", 1 - po)):
                key = f"{STAT_MARKET[stat]}|{sel}|{line}"
                o = odds.get(key)
                res.markets.append(MarketPrediction(market=STAT_MARKET[stat], selection=sel, line=line,
                                                    p_model=round(pr, 4), p_final=round(pr, 4), odds=o,
                                                    fair_odds=round(fair_odds(pr), 2),
                                                    edge=round(edge(pr, o), 4) if o else None, has_odds=o is not None))
        for side, e in (("Ev", eh), ("Dep", ea)):
            for line in TEAM_LINES.get(stat, ()):
                po = cm.p_over(e, line)
                res.markets.append(MarketPrediction(market=f"{STAT_TEAM_MARKET[stat]}_{'HOME' if side == 'Ev' else 'AWAY'}_OU",
                                                    selection="Üst", line=line, p_model=round(po, 4), p_final=round(po, 4),
                                                    fair_odds=round(fair_odds(po), 2)))
        # Hangi takım daha çok (korner)
        if stat == "corners":
            import numpy as np
            dh, da = cm.dist(eh), cm.dist(ea)
            k = np.arange(0, 30)
            ph, pa = dh.pmf(k), da.pmf(k)
            joint = np.outer(ph, pa)
            i, j = np.indices(joint.shape)
            for sel, pr in (("1", joint[i > j].sum()), ("X", joint[i == j].sum()), ("2", joint[i < j].sum())):
                pr = float(pr)
                res.markets.append(MarketPrediction(market="CORNERS_1X2", selection=sel, p_model=round(pr, 4),
                                                    p_final=round(pr, 4), fair_odds=round(fair_odds(pr), 2)))
