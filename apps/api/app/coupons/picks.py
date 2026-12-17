"""Seçim adayları: her seçimin arkasındaki form ve istatistik sinyalleri, güç göstergesi ve gerekçe.

Bir seçim yalnızca model yüzdesiyle değil, takımların son maçlarındaki somut istatistiklerle
desteklenmelidir. Her market için 3-5 sinyal tanımlıdır (ör. 9.5 Korner Üst için: iki takımın
korner ortalamalarının toplamı, ev sahibinin iç saha maçlarındaki toplam korner, deplasmanın
dış saha maçlarındaki toplam korner, rakiplerin yedirdiği korner). Güç göstergesi (1-5):
destekleyen sinyal sayısı (en çok 4) + olasılık yüksekse 1; karşı çıkan sinyal varsa −1.
"""
from __future__ import annotations

from collections.abc import Callable

from pydantic import BaseModel, Field

from ..analysis.domain import MarketPrediction, MatchAnalysis
from ..analysis.teamstats import SideStats

FAMILY = {
    "1X2": "result", "DC": "result", "EH": "handicap", "DNB": "result",
    "OU": "goals", "HT_OU": "first_half", "HT_1X2": "first_half", "BTTS": "btts",
    "CORNERS_OU": "corners", "CARDS_OU": "cards", "SHOTS_OU": "shots", "SOT_OU": "shots",
}
# Skor matrisinden ortak olasılığı hesaplanabilen marketler (maç içi kombilerde)
GOAL_FAMILY = {"result", "goals", "btts", "handicap"}
STAT_ATTRS = {"corners_for", "corners_against", "cards_for", "cards_against", "shots_for", "shots_against",
              "sot_for", "sot_against", "xg_for", "xga"}


class Signal(BaseModel):
    supports: bool
    text: str


class Pick(BaseModel):
    fixture_id: str
    market: str
    selection: str
    line: float | None = None
    family: str
    p: float                   # kalibre edilmiş olasılık (seçim ve kupon hesabında kullanılan)
    p_raw: float | None = None # modelin ham (karışım) olasılığı
    odds: float
    odds_estimated: bool
    strength: int              # 1-5
    supporting: int
    total_signals: int
    reasons: list[str] = Field(default_factory=list)
    against: list[str] = Field(default_factory=list)


def _v(s: SideStats | None, attr: str) -> float | None:
    return getattr(s, attr, None) if s is not None else None


def _fmt(x: float | None, d: int = 1) -> str:
    return "–" if x is None else f"{x:.{d}f}"


def _pc(x: float | None) -> str:
    return "–" if x is None else f"%{round(x * 100)}"


class Ctx:
    """Bir maç için ev (iç saha) ve deplasman (dış saha) istatistikleri."""

    def __init__(self, a: MatchAnalysis):
        prof = a.profiles or {}
        self.home_name = a.fixture.home
        self.away_name = a.fixture.away
        h, aw = prof.get("home"), prof.get("away")
        self.h = SideStats.model_validate(h["venue"]) if h else None
        self.a = SideStats.model_validate(aw["venue"]) if aw else None
        self.ho = SideStats.model_validate(h["overall"]) if h else None
        self.ao = SideStats.model_validate(aw["overall"]) if aw else None
        self.derby = any(f.name == "Derbi" for f in a.factors)
        self.referee_note = next((n for n in a.notes if n.startswith("Hakem")), None)

    @staticmethod
    def _enough(s: SideStats | None, attr: str) -> bool:
        if s is None:
            return False
        return s.n_stats >= 3 if attr in STAT_ATTRS else s.n >= 4

    def hs(self, attr: str) -> float | None:
        """Ev sahibinin iç saha değeri; iç saha örneği azsa genel değer."""
        v = _v(self.h, attr) if self._enough(self.h, attr) else None
        return v if v is not None else _v(self.ho, attr)

    def as_(self, attr: str) -> float | None:
        """Deplasmanın dış saha değeri; örnek azsa genel değer."""
        v = _v(self.a, attr) if self._enough(self.a, attr) else None
        return v if v is not None else _v(self.ao, attr)

    @property
    def nh(self) -> int:
        return self.h.n if self.h else 0

    @property
    def na(self) -> int:
        return self.a.n if self.a else 0


SignalFn = Callable[[Ctx, str, float | None], list[Signal]]


def _cmp(value: float | None, threshold: float, over: bool, text: str) -> Signal | None:
    if value is None:
        return None
    return Signal(supports=(value > threshold) if over else (value < threshold), text=text)


def sig_result(c: Ctx, sel: str, line: float | None) -> list[Signal]:
    if sel not in ("1", "2"):
        return []
    home = sel == "1"
    me, op = (c.hs, c.as_) if home else (c.as_, c.hs)
    my_name, op_name = (c.home_name, c.away_name) if home else (c.away_name, c.home_name)
    where, op_where = ("iç sahada", "deplasmanda") if home else ("deplasmanda", "iç sahada")
    out: list[Signal | None] = [
        _cmp(me("win_pct"), 0.5, True, f"{my_name} {where} son maçlarda {_pc(me('win_pct'))} galibiyet oranında"),
        _cmp(op("win_pct"), 0.3, False, f"{op_name} {op_where} son maçlarda {_pc(op('win_pct'))} galibiyet oranında"),
    ]
    mp, opp = me("points"), op("points")
    if mp is not None and opp is not None:
        out.append(Signal(supports=mp - opp >= 0.5,
                          text=f"Maç başı puan: {my_name} {_fmt(mp)} – {op_name} {_fmt(opp)}"))
    gdm = (me("goals_for") or 0) - (me("goals_against") or 0) if me("goals_for") is not None else None
    gdo = (op("goals_for") or 0) - (op("goals_against") or 0) if op("goals_for") is not None else None
    if gdm is not None and gdo is not None:
        out.append(Signal(supports=gdm - gdo >= 0.6, text=f"Maç başı averaj: {my_name} {gdm:+.1f}, {op_name} {gdo:+.1f}"))
    xm, xo = me("xg_for"), op("xg_for")
    xam, xao = me("xga"), op("xga")
    if None not in (xm, xo, xam, xao):
        out.append(Signal(supports=(xm - xam) - (xo - xao) >= 0.3,
                          text=f"Şut temelli xG farkı: {my_name} {xm - xam:+.2f}, {op_name} {xo - xao:+.2f}"))
    return [s for s in out if s]


def sig_goals(c: Ctx, sel: str, line: float | None) -> list[Signal]:
    if line is None:
        return []
    over = sel == "Üst"
    out: list[Signal | None] = []
    th, ta = c.hs("total_goals"), c.as_("total_goals")
    out.append(_cmp(th, line + (0.2 if over else -0.2), over,
                    f"{c.home_name} iç saha maçlarında ortalama {_fmt(th)} gol"))
    out.append(_cmp(ta, line + (0.2 if over else -0.2), over,
                    f"{c.away_name} deplasman maçlarında ortalama {_fmt(ta)} gol"))
    key = {1.5: "over15_pct", 2.5: "over25_pct", 3.5: "over35_pct"}.get(line)
    if key:
        ph, pa = c.hs(key), c.as_(key)
        if ph is not None and pa is not None:
            avg = (ph + pa) / 2
            out.append(Signal(supports=avg >= 0.6 if over else avg <= 0.4,
                              text=f"{line} Üst biten maç oranı: {c.home_name} {_pc(ph)}, {c.away_name} {_pc(pa)}"))
    xh, xa = c.hs("xg_for"), c.as_("xg_for")
    if xh is not None and xa is not None:
        out.append(_cmp(xh + xa, line - 0.3, over, f"Şut temelli xG toplamı {xh + xa:.2f} (ev {xh:.2f} + dep {xa:.2f})"))
    else:
        gh, ga = c.hs("goals_for"), c.as_("goals_for")
        if gh is not None and ga is not None:
            out.append(_cmp(gh + ga, line, over, f"Attıkları gollerin toplam ortalaması {gh + ga:.1f}"))
    return [s for s in out if s]


def sig_btts(c: Ctx, sel: str, line: float | None) -> list[Signal]:
    yes = sel == "Var"
    out: list[Signal | None] = []
    sh, sa = c.hs("scored_pct"), c.as_("scored_pct")
    if sh is not None and sa is not None:
        out.append(Signal(supports=min(sh, sa) >= 0.7 if yes else min(sh, sa) <= 0.55,
                          text=f"Gol attığı maç oranı: {c.home_name} {_pc(sh)}, {c.away_name} {_pc(sa)}"))
    ch, ca = c.hs("conceded_pct"), c.as_("conceded_pct")
    if ch is not None and ca is not None:
        out.append(Signal(supports=min(ch, ca) >= 0.6 if yes else min(ch, ca) <= 0.45,
                          text=f"Gol yediği maç oranı: {c.home_name} {_pc(ch)}, {c.away_name} {_pc(ca)}"))
    bh, ba = c.hs("btts_pct"), c.as_("btts_pct")
    if bh is not None and ba is not None:
        out.append(Signal(supports=(bh + ba) / 2 >= 0.55 if yes else (bh + ba) / 2 <= 0.4,
                          text=f"KG Var biten maç oranı: {c.home_name} {_pc(bh)}, {c.away_name} {_pc(ba)}"))
    return [s for s in out if s]


def _count_signals(c: Ctx, sel: str, line: float | None, f: str, a: str, label: str, unit: str) -> list[Signal]:
    if line is None:
        return []
    over = sel == "Üst"
    hf, ha, af, aa = c.hs(f), c.hs(a), c.as_(f), c.as_(a)
    out: list[Signal | None] = []
    if hf is not None and af is not None:
        out.append(_cmp(hf + af, line, over,
                        f"İki takımın {label} ortalaması toplamı {hf + af:.1f} ({c.home_name} {hf:.1f}, {c.away_name} {af:.1f})"))
    if hf is not None and ha is not None:
        out.append(_cmp(hf + ha, line, over, f"{c.home_name} iç saha maçlarında toplam {hf + ha:.1f} {unit}"))
    if af is not None and aa is not None:
        out.append(_cmp(af + aa, line, over, f"{c.away_name} deplasman maçlarında toplam {af + aa:.1f} {unit}"))
    if hf is not None and aa is not None and af is not None and ha is not None:
        exp = (hf + aa) / 2 + (af + ha) / 2
        out.append(_cmp(exp, line, over, f"Üretilen ve yenen ortalamalardan beklenen {exp:.1f} {unit}"))
    return [s for s in out if s]


def sig_corners(c: Ctx, sel: str, line: float | None) -> list[Signal]:
    return _count_signals(c, sel, line, "corners_for", "corners_against", "korner", "korner")


def sig_cards(c: Ctx, sel: str, line: float | None) -> list[Signal]:
    out = _count_signals(c, sel, line, "cards_for", "cards_against", "kart", "kart")
    if out and c.derby:
        out.append(Signal(supports=sel == "Üst", text="Derbi: kart sayısı genelde artar"))
    if out and c.referee_note:
        try:
            f = float(c.referee_note.rsplit(" ", 1)[-1])
            out.append(Signal(supports=(f > 1.05) if sel == "Üst" else (f < 0.95), text=c.referee_note))
        except ValueError:
            pass
    return out


def sig_shots(c: Ctx, sel: str, line: float | None) -> list[Signal]:
    return _count_signals(c, sel, line, "shots_for", "shots_against", "şut", "şut")


def sig_sot(c: Ctx, sel: str, line: float | None) -> list[Signal]:
    return _count_signals(c, sel, line, "sot_for", "sot_against", "isabetli şut", "isabetli şut")


def sig_ht(c: Ctx, sel: str, line: float | None) -> list[Signal]:
    if line is None:
        return []
    over = sel == "Üst"
    hh, ha = c.hs("ht_goals"), c.as_("ht_goals")
    out = [_cmp(hh, line + 0.15 if over else line - 0.15, over, f"{c.home_name} maçlarında ilk yarı ortalaması {_fmt(hh)} gol"),
           _cmp(ha, line + 0.15 if over else line - 0.15, over, f"{c.away_name} maçlarında ilk yarı ortalaması {_fmt(ha)} gol")]
    return [s for s in out if s]


def sig_handicap(c: Ctx, sel: str, line: float | None) -> list[Signal]:
    # Avrupa handikabı −1 (ev sahibi en az 2 farkla): ev averajı ve rakibin yediği goller
    if sel != "1" or line != -1:
        return []
    base = sig_result(c, "1", None)
    ga = c.as_("goals_against")
    if ga is not None:
        base.append(Signal(supports=ga >= 1.6, text=f"{c.away_name} deplasmanda maç başı {ga:.1f} gol yiyor"))
    return base


# İlk yarı Alt/Üst ve Avrupa handikabı geri testte kalibre çıkmadı (İY 1.5 Alt: tahmin %72, gerçek %64;
# handikap −1: tahmin %50, gerçek %41). Model düzeltilene kadar kuponlara alınmazlar.
SIGNALS: dict[str, SignalFn] = {
    "1X2": sig_result, "OU": sig_goals, "BTTS": sig_btts, "CORNERS_OU": sig_corners, "CARDS_OU": sig_cards,
    "SHOTS_OU": sig_shots, "SOT_OU": sig_sot,
}
UNCALIBRATED = {"HT_OU": sig_ht, "EH": sig_handicap}
LINES = {"OU": (1.5, 2.5, 3.5), "CORNERS_OU": (7.5, 8.5, 9.5, 10.5), "CARDS_OU": (3.5, 4.5, 5.5),
         "SHOTS_OU": (20.5, 22.5, 24.5), "SOT_OU": (6.5, 7.5, 8.5), "HT_OU": (0.5, 1.5), "EH": (-1.0,)}


# Geri test (45 gün, 633 kupon): en yüksek olasılıklı gol/sonuç seçimleri seçilince gerçekleşen oran
# tahminin ~4-5 puan altında kaldı (seçim yanlılığı). Bu seçimlerin olasılığı 0.5'e doğru çekilir.
# Korner/kart/şut seçimlerinde böyle bir iyimserlik görülmedi (tersine gerçekleşen daha yüksekti).
GOAL_SHRINK = 0.85


def calibrated(p: float, family: str) -> float:
    return 0.5 + (p - 0.5) * GOAL_SHRINK if family in GOAL_FAMILY else p


def strength(supporting: int, total: int, p: float) -> int:
    against = total - supporting
    s = min(supporting, 4) + (1 if p >= 0.68 else 0) - (1 if against >= 2 else 0)
    return max(1, min(5, s))


def _est_odds(m: MarketPrediction, margin: float) -> tuple[float, bool]:
    if m.has_odds and m.odds:
        return m.odds, False
    return round(m.fair_odds / (1 + margin), 2), True


def picks_for(a: MatchAnalysis, margin: float = 0.08, min_p: float = 0.35) -> list[Pick]:
    """Bir maçtaki bütün değerlendirilebilir seçimler (sinyalleriyle)."""
    if a.data_quality not in ("rich", "thin", "cold") or a.fixture.sport.value != "football" or not a.profiles:
        return []
    c = Ctx(a)
    if c.nh < 4 or c.na < 4:
        return []
    out: list[Pick] = []
    for m in a.markets:
        fn = SIGNALS.get(m.market)
        if fn is None or m.p_final < min_p:
            continue
        if m.market in LINES and m.line not in LINES[m.market]:
            continue
        sigs = fn(c, m.selection, m.line)
        if len(sigs) < 2:
            continue
        sup = [s.text for s in sigs if s.supports]
        ag = [s.text for s in sigs if not s.supports]
        odds, est = _est_odds(m, margin)
        if odds < 1.08:
            continue
        fam = FAMILY.get(m.market, "other")
        pc = calibrated(m.p_final, fam)
        out.append(Pick(fixture_id=a.fixture.external_id, market=m.market, selection=m.selection, line=m.line,
                        family=fam, p=pc, p_raw=m.p_final, odds=odds, odds_estimated=est,
                        strength=strength(len(sup), len(sigs), pc), supporting=len(sup),
                        total_signals=len(sigs), reasons=sup, against=ag))
    return out
