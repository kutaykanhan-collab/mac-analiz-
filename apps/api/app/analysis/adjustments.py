"""Maç dışı etkenler: hava durumu, derbi, kupa, eksik oyuncu.

Her etken çarpan olarak uygulanır ve `Factor` kaydıyla açıklanır. Katsayılar
literatürdeki genel bulgulara dayanan muhafazakâr değerlerdir (ör. kuvvetli yağış ve
rüzgârda gol sayısı biraz düşer, derbilerde kart artar) ve admin panelinden ayarlanır.
"""
from __future__ import annotations

import unicodedata

from .domain import Context, Factor
from .params import AdjustmentParams


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s.lower().replace("ı", "i"))
    return "".join(c for c in s if not unicodedata.combining(c))


# Bilinen derbiler: her grup birbirine karşı derbidir. Ad parçaları küçük harf, aksansız.
DERBY_GROUPS: dict[str, list[str]] = {
    "İstanbul derbisi": ["galatasaray", "fenerbahce", "besiktas"],
    "Kocaeli-Sakarya": ["kocaelispor", "sakaryaspor"],
    "İzmir derbisi": ["goztepe", "karsiyaka", "altay", "bucaspor"],
    "Ankara derbisi": ["ankaragucu", "genclerbirligi"],
    "Karadeniz derbisi": ["trabzonspor", "rizespor"],
    "Kuzey Londra": ["arsenal", "tottenham"],
    "Manchester derbisi": ["manchester city", "manchester united"],
    "Merseyside": ["liverpool", "everton"],
    "Kuzey-batı": ["liverpool", "manchester united"],
    "Londra derbisi": ["chelsea", "arsenal", "tottenham", "west ham", "crystal palace", "fulham", "brentford"],
    "Madrid derbisi": ["real madrid", "atletico madrid", "atl. madrid"],
    "El Clasico": ["real madrid", "barcelona"],
    "Sevilla derbisi": ["sevilla", "real betis", "betis"],
    "Milano derbisi": ["inter", "ac milan", "milan"],
    "Roma derbisi": ["roma", "lazio"],
    "Torino derbisi": ["juventus", "torino"],
    "Der Klassiker": ["bayern", "dortmund"],
    "Revierderby": ["dortmund", "schalke"],
    "Le Classique": ["paris saint", "psg", "marseille"],
    "De Klassieker": ["ajax", "feyenoord"],
    "Lizbon derbisi": ["benfica", "sporting"],
    "O Classico": ["benfica", "porto"],
    "Old Firm": ["celtic", "rangers"],
    "Atina derbisi": ["olympiacos", "panathinaikos", "aek"],
    # Basketbol
    "Basketbol İstanbul derbisi": ["anadolu efes", "fenerbahce beko", "galatasaray"],
    "Lakers-Celtics": ["lakers", "celtics"],
    "Atina (basketbol)": ["olympiacos", "panathinaikos"],
}


def detect_derby(home: str, away: str) -> str | None:
    h, a = _norm(home), _norm(away)
    for name, keys in DERBY_GROUPS.items():
        hk = [k for k in keys if k in h]
        ak = [k for k in keys if k in a]
        # Aynı kulübün farklı yazımı (ör. "AC Milan" / "Milan") derbi sayılmaz
        if hk and ak and not any(x in y or y in x for x in hk for y in ak):
            return name
    return None


def goal_factors(ctx: Context, home: str, away: str, p: AdjustmentParams, is_cup: bool = False) -> list[Factor]:
    out: list[Factor] = []
    w = ctx.weather
    if w is not None:
        if w.snow_cm > 0.5:
            out.append(Factor(name="Kar", target="goals", multiplier=p.snow_goal_factor,
                              reason=f"Kar yağışı ({w.snow_cm:.1f} cm): oyun yavaşlar"))
        elif w.precip_mm >= p.rain_mm_threshold:
            out.append(Factor(name="Yağmur", target="goals", multiplier=p.rain_goal_factor,
                              reason=f"Kuvvetli yağış ({w.precip_mm:.1f} mm)"))
        if w.wind_kmh >= p.wind_kmh_threshold:
            out.append(Factor(name="Rüzgâr", target="goals", multiplier=p.wind_goal_factor,
                              reason=f"Kuvvetli rüzgâr ({w.wind_kmh:.0f} km/s): uzun top ve şut isabeti düşer"))
    if ctx.is_derby:
        out.append(Factor(name="Derbi", target="goals", multiplier=p.derby_goal_factor,
                          reason=f"{ctx.derby_name or 'Derbi'}: daha temkinli ve sert oyun beklenir"))
    for ab in ctx.absences:
        if ab.goal_share <= 0:
            continue
        side = "goals_home" if ab.team == home else "goals_away" if ab.team == away else None
        if side is None:
            continue
        m = max(1.0 - p.key_player_attack_penalty * ab.goal_share * 2.0, 0.75)
        out.append(Factor(name=f"Eksik: {ab.player}", target=side, multiplier=round(m, 3),
                          reason=f"{ab.player} ({ab.reason}) takım gollerinin %{ab.goal_share * 100:.0f}'ini atıyor"))
    return out


def card_factors(ctx: Context, p: AdjustmentParams, is_cup: bool) -> list[Factor]:
    out = []
    if ctx.is_derby:
        out.append(Factor(name="Derbi", target="cards", multiplier=p.derby_card_factor,
                          reason="Derbilerde kart sayısı belirgin şekilde artar"))
    if is_cup:
        out.append(Factor(name="Kupa", target="cards", multiplier=p.cup_card_factor,
                          reason="Eleme maçı baskısı"))
    if ctx.importance > 1.05:
        out.append(Factor(name="Kritik maç", target="cards", multiplier=round(1 + (ctx.importance - 1) * 0.5, 3),
                          reason="Puan durumu açısından kritik maç"))
    return out


def apply(factors: list[Factor], lh: float, la: float) -> tuple[float, float]:
    for f in factors:
        if f.target in ("goals", "goals_home"):
            lh *= f.multiplier
        if f.target in ("goals", "goals_away"):
            la *= f.multiplier
    return lh, la


def product(factors: list[Factor], target: str) -> float:
    m = 1.0
    for f in factors:
        if f.target == target:
            m *= f.multiplier
    return m
