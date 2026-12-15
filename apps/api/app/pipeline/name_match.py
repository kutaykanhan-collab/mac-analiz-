"""Kaynaklar arası takım eşleştirme (Maçkolik kimliği -> football-data adı).

Ad listesi elle tutulmaz. İki kaynakta da aynı gün, aynı skorla biten maçlar
bulunur; adların benzerliğiyle desteklenen her ortak maç bir "oy" verir. Yeterli
oy alan eşleşmeler kabul edilir. Böylece "Manchester City" ile "Man City" ya da
"Başakşehir" ile "Buyuksehyr" kendiliğinden eşleşir.
"""
from __future__ import annotations

import difflib
import re
import unicodedata
from collections import Counter, defaultdict
from collections.abc import Sequence
from datetime import timedelta

from ..analysis.domain import Result, akey, hkey

_DROP = re.compile(r"\b(fc|cf|sc|ac|afc|sk|fk|as|ss|us|ssc|acf|ogc|losc|rc|rcd|cd|sl|kaa|krc|rsc|vfb|vfl|tsg|bc|jk|1|04|05|96|98)\b")


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", str(s).replace("ı", "i").replace("İ", "I"))
    s = s.encode("ascii", "ignore").decode().lower()
    s = _DROP.sub(" ", s)
    return re.sub(r"[^a-z0-9]", "", s)


def _tokens(s: str) -> list[str]:
    s = unicodedata.normalize("NFKD", str(s).replace("ı", "i").replace("İ", "I"))
    s = s.encode("ascii", "ignore").decode().lower()
    s = _DROP.sub(" ", s)
    return [t for t in re.split(r"[^a-z0-9]+", s) if t]


def similarity(a: str, b: str) -> float:
    """0-1 arası ad benzerliği. Kısaltmaları da yakalar: 'Man City' ~ 'Manchester City',
    'Wolves' ~ 'Wolverhampton'."""
    na, nb = norm(a), norm(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    score = difflib.SequenceMatcher(None, na, nb).ratio()
    if na in nb or nb in na:
        score = max(score, 0.9)
    ta, tb = _tokens(a), _tokens(b)
    if ta and tb:
        short, long_ = (ta, tb) if len(ta) <= len(tb) else (tb, ta)
        hit = sum(any(l.startswith(t) or t.startswith(l) for l in long_) for t in short if len(t) >= 3)
        if hit == len(short):
            score = max(score, 0.85)
    if len(na) >= 4 and na[:4] == nb[:4]:
        score = max(score, 0.8)
    return score


def match_teams(primary: Sequence[Result], secondary: Sequence[Result], min_votes: int = 2) -> dict[str, str]:
    """primary (Maçkolik) takım anahtarı -> secondary (football-data) takım adı."""
    idx: dict[tuple, list[Result]] = defaultdict(list)
    for r in secondary:
        idx[(r.date, r.home_score, r.away_score)].append(r)
    votes: dict[str, Counter] = defaultdict(Counter)
    for r in primary:
        cands = []
        for dd in (0, -1, 1):
            cands.extend(idx.get((r.date + timedelta(days=dd), r.home_score, r.away_score), []))
        if not cands:
            continue
        scored = sorted(((similarity(r.home, c.home) + similarity(r.away, c.away), c) for c in cands),
                        key=lambda t: -t[0])
        best_s, best = scored[0]
        second = scored[1][0] if len(scored) > 1 else 0.0
        # Ad benzerliği zayıfsa ya da iki aday birbirine çok yakınsa oy verme
        if best_s < 0.8 or best_s - second < 0.25:
            continue
        wv = 2 if best_s >= 1.6 else 1  # iki ad da güçlü benzeşiyorsa tek maç yeterli
        votes[hkey(r)][best.home] += wv
        votes[akey(r)][best.away] += wv
    out: dict[str, str] = {}
    for k, c in votes.items():
        name, n = c.most_common(1)[0]
        if n >= min_votes and n >= 0.7 * sum(c.values()):
            out[k] = name
    # Aynı football-data adına birden fazla kimlik düştüyse en çok oy alan kalır
    by_target: dict[str, list[tuple[int, str]]] = defaultdict(list)
    for k, name in out.items():
        by_target[name].append((votes[k][name], k))
    for lst in by_target.values():
        if len(lst) > 1:
            lst.sort(reverse=True)
            for _, k in lst[1:]:
                out.pop(k, None)
    return out
