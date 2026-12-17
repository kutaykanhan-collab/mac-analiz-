"""Maçkolik günlük bülteni (futbol + basketbol): fikstür, iddaa oranları ve sonuçlar.

UYARI: Bu kaynak resmi/belgelenmiş bir API değildir; sitenin kendi sayfasının kullandığı
veri adresidir. Kullanım koşulları otomatik erişimi kısıtlayabilir. Platform bu kaynağı
düşük frekansla (günde birkaç istek, önbellekli) ve yalnızca kişisel analiz amacıyla
kullanır. Ayrıntı: README > Yasal uyarı. `MACKOLIK_ENABLED=false` ile kapatılabilir.

Satır yapısı (gözlemle çıkarıldı, 38 alan):
  0 maç id | 1 ev id | 2 ev adı | 3 dep id | 4 dep adı | 5 durum kodu | 6 durum metni
  7 ilk yarı skoru "a-b" | 12-13 skor | 16 saat | 18-20 iddaa 1-X-2 | 21-22 iddaa 2.5 Alt/Üst
  23 spor (1 futbol, 2 basketbol) | 34 iddaa MBS (1-4) | 35 tarih gg/aa/yyyy
  36 [ülke id, ülke/organizasyon, lig id, lig/aşama adı, sezon id, sezon, -, kupa?, eleme?, kod, -, spor]
Durum: futbol 0 başlamadı, 4 bitti (MS), 5 uzatmalarla bitti, 8 penaltı, 9 ertelendi
       basketbol 12 başlamadı, 13 bitti (MS)
2.5 Alt/Üst alan sırası, 2.300 biten maçta kalibrasyonla doğrulandı (21 = Alt).
"""
from __future__ import annotations

import json
import logging
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from ..analysis.domain import Fixture, Odds, Result, Sport
from .base import HttpProvider

log = logging.getLogger(__name__)
TZ = ZoneInfo("Europe/Istanbul")
URL = "https://vd.mackolik.com/livedata"

FB_NOT_STARTED, FB_FINISHED = {0}, {4}
BB_NOT_STARTED, BB_FINISHED = {12}, {13}
POSTPONED = {9, 10, 21}


def _f(x) -> float | None:
    try:
        v = float(x)
        return v if v > 1.0 else None
    except (TypeError, ValueError):
        return None


def parse_1x2(h, d, a) -> list[Odds]:
    o = [_f(h), _f(d), _f(a)]
    # Aşırı favoride iddaa favorinin oranını 1.00 gösterir; diğer ikisi yüksekse 1.01 kabul edilir
    if o.count(None) == 1 and all(x >= 5 for x in o if x):
        o = [x or 1.01 for x in o]
    if None in o or not (1.0 < sum(1 / x for x in o) < 1.4):
        return []
    return [Odds(market="1X2", selection=s, price=p) for s, p in zip(("1", "X", "2"), o, strict=False)]


def parse_ou25(alt, ust) -> list[Odds]:
    a, u = _f(alt), _f(ust)
    if not a or not u or not (1.0 < 1 / a + 1 / u < 1.35):
        return []
    return [Odds(market="OU", selection="Alt", price=a, line=2.5), Odds(market="OU", selection="Üst", price=u, line=2.5)]


def _int(x) -> int | None:
    try:
        return int(x)
    except (TypeError, ValueError):
        return None


class ParsedDay:
    def __init__(self) -> None:
        self.fixtures: list[Fixture] = []
        self.results: list[Result] = []
        self.live: list[dict] = []


def parse(payload: dict | bytes | str) -> ParsedDay:
    if isinstance(payload, (bytes, str)):
        payload = json.loads(payload)
    out = ParsedDay()
    for m in payload.get("m", []):
        try:
            if len(m) < 37:
                continue
            sport_code = m[23]
            if sport_code not in (1, 2):
                continue
            sport = Sport.football if sport_code == 1 else Sport.basketball
            info = m[36] or []
            country = str(info[1]) if len(info) > 1 else ""
            league = str(info[3]) if len(info) > 3 else ""
            comp_key = f"{sport.value[:2]}:{info[2]}" if len(info) > 2 else f"{sport.value[:2]}:{country}"
            comp_name = f"{country} {league}".strip()
            is_cup = bool(info[7]) if len(info) > 7 else False
            day = datetime.strptime(m[35], "%d/%m/%Y").date()
            status = int(m[5])
            hid, aid = f"mk{sport_code}:{m[1]}", f"mk{sport_code}:{m[3]}"
            base = dict(home=str(m[2]), away=str(m[4]), home_id=hid, away_id=aid)
            finished = FB_FINISHED if sport == Sport.football else BB_FINISHED
            not_started = FB_NOT_STARTED if sport == Sport.football else BB_NOT_STARTED
            if status in finished:
                hs, as_ = _int(m[12]), _int(m[13])
                if hs is None or as_ is None:
                    continue
                ht_h = ht_a = None
                if sport == Sport.football and isinstance(m[7], str) and "-" in m[7]:
                    a, b = m[7].split("-", 1)
                    ht_h, ht_a = _int(a), _int(b)
                out.results.append(Result(external_id=f"mk:{m[0]}", sport=sport, date=day, competition=comp_key, home_score=hs,
                                          away_score=as_, ht_home=ht_h, ht_away=ht_a, **base))
            elif status in not_started:
                hhmm = m[16] or "00:00"
                try:
                    t = datetime.strptime(hhmm, "%H:%M").time()
                except ValueError:
                    t = datetime.min.time()
                odds: list[Odds] = []
                if sport == Sport.football:
                    odds = parse_1x2(m[18], m[19], m[20]) + parse_ou25(m[21], m[22])
                mbs = _int(m[34]) if len(m) > 34 else None
                out.fixtures.append(Fixture(
                    external_id=f"mk:{m[0]}", sport=sport, kickoff=datetime.combine(day, t, TZ),
                    competition=comp_key, competition_name=comp_name, country=country,
                    is_cup=is_cup, odds=odds, mbs=mbs if mbs and 1 <= mbs <= 4 else None, **base))
            elif status not in POSTPONED:
                out.live.append({"external_id": f"mk:{m[0]}", "sport": sport.value, "status": m[6],
                                 "home_score": _int(m[12]), "away_score": _int(m[13]), **base})
        except (IndexError, TypeError, ValueError) as e:  # bozuk satır tüm bülteni düşürmesin
            log.debug("Maçkolik satırı atlandı: %s", e)
            continue
    return out


class MackolikProvider(HttpProvider):
    name = "mackolik"
    min_interval = 3.0
    default_ttl = 300

    def __init__(self, archive_dir: Path | None = None, **kw) -> None:
        # Kaynak tarayıcı dışı istemcileri reddedebildiği için tarayıcı benzeri başlık (eski sistemde de böyle)
        kw.setdefault("headers", {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                                                "(KHTML, like Gecko) Chrome/130.0 Safari/537.36"})
        super().__init__(**kw)
        self.archive_dir = archive_dir

    def fetch_raw(self, day: date, ttl: int | None = None) -> bytes | None:
        raw = self.get(URL, params={"date": day.strftime("%d/%m/%Y")}, ttl=ttl)
        if raw and raw.lstrip()[:1] == b"{":
            if self.archive_dir:
                self.archive_dir.mkdir(parents=True, exist_ok=True)
                (self.archive_dir / f"mackolik_{day.isoformat()}.json").write_bytes(raw)
            return raw
        return None

    def day(self, day: date, offline: bool = False) -> ParsedDay:
        raw = None
        if not offline:
            raw = self.fetch_raw(day)
        if raw is None and self.archive_dir:
            p = self.archive_dir / f"mackolik_{day.isoformat()}.json"
            if p.exists():
                raw = p.read_bytes()
        return parse(raw) if raw else ParsedDay()

    def results_between(self, start: date, end: date, offline: bool = False) -> list[Result]:
        """Geçmiş günlerin sonuçları (geçmiş gün dosyası değişmeyeceği için uzun önbellek)."""
        out: list[Result] = []
        d = start
        while d <= end:
            out.extend(self.day(d, offline).results)
            d += timedelta(days=1)
        return dedupe_results(out)


def dedupe_results(results: list[Result]) -> list[Result]:
    seen: dict[tuple, Result] = {}
    for r in results:
        seen[(r.sport, r.date, r.home_id or r.home, r.away_id or r.away)] = r
    return sorted(seen.values(), key=lambda r: r.date)


def load_archive(directory: Path) -> tuple[list[Result], dict[str, ParsedDay]]:
    """Arşiv klasöründeki tüm günlük dosyalardan sonuçlar + gün bazında ayrıştırılmış bülten."""
    days: dict[str, ParsedDay] = {}
    res: list[Result] = []
    for p in sorted(directory.glob("mackolik_*.json")):
        try:
            pd_ = parse(p.read_bytes())
        except (ValueError, json.JSONDecodeError):
            continue
        days[p.stem.split("_", 1)[1]] = pd_
        res.extend(pd_.results)
    return dedupe_results(res), days
