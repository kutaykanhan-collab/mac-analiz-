import json
import math
import shutil
import subprocess
from dataclasses import replace
from pathlib import Path

import pytest

from app.live.model import LiveParams, outputs, rates

P = LiveParams()
CASES = [
    # lh, la, dakika, yarı, xg_h, xg_a, gh, ga, kırmızı_h, kırmızı_a
    (1.6, 1.1, 10, 1, 0.3, 0.1, 0, 0, 0, 0),
    (1.6, 1.1, 60, 2, 1.2, 0.4, 0, 1, 0, 0),
    (1.2, 1.4, 85, 2, 0.8, 1.9, 2, 2, 1, 0),
    (2.1, 0.7, 45, 2, None, None, 1, 0, 0, 1),
]


def test_more_time_more_goals_and_monotonic():
    early = outputs(rates(1.5, 1.2, 10, 1, None, None, 0, 0, 0, 0, P), 0, 0)
    late = outputs(rates(1.5, 1.2, 80, 2, None, None, 0, 0, 0, 0, P), 0, 0)
    assert early["p_goal"] > late["p_goal"]
    assert late["p_no_goal"] > 0.4
    assert sum(early["result"].values()) == pytest.approx(1.0, abs=1e-3)
    # Tempo: ev sahibi beklenenden çok üretiyorsa sonraki golü atma olasılığı artar
    hot = outputs(rates(1.5, 1.2, 60, 2, 2.5, 0.2, 0, 0, 0, 0, P), 0, 0)
    cold = outputs(rates(1.5, 1.2, 60, 2, 0.2, 0.2, 0, 0, 0, 0, P), 0, 0)
    assert hot["next_home"] > cold["next_home"]
    # Kırmızı kart eksik kalanın gol beklentisini düşürür
    red = rates(1.5, 1.2, 30, 1, None, None, 0, 0, 1, 0, P)
    base = rates(1.5, 1.2, 30, 1, None, None, 0, 0, 0, 0, P)
    assert red["rem_h"] < base["rem_h"] and red["rem_a"] > base["rem_a"]


def test_no_tempo_ignores_xg():
    p = replace(P, use_tempo=False)
    a = rates(1.5, 1.2, 60, 2, 3.0, 0.1, 0, 0, 0, 0, p)
    b = rates(1.5, 1.2, 60, 2, None, None, 0, 0, 0, 0, p)
    assert a == b


def test_full_match_expectation_matches_prior():
    # Maç başında, tempo ve skor etkisi yokken kalan beklenti ≈ maç öncesi beklenti
    r = rates(1.5, 1.2, 0, 1, None, None, 0, 0, 0, 0, replace(P, use_tempo=False))
    assert r["rem_h"] == pytest.approx(1.5, rel=0.02) and r["rem_a"] == pytest.approx(1.2, rel=0.02)


def _node_ok() -> bool:
    node = shutil.which("node")
    if not node:
        return False
    v = subprocess.run([node, "--version"], capture_output=True, text=True).stdout.strip().lstrip("v").split(".")
    return int(v[0]) > 22 or (int(v[0]) == 22 and int(v[1]) >= 6)


@pytest.mark.skipif(not _node_ok(), reason="node >= 22.6 gerekli")
def test_typescript_model_matches_python(tmp_path):
    ts = Path(__file__).resolve().parents[2] / "web" / "lib" / "live" / "model.ts"
    (tmp_path / "model.ts").write_text(ts.read_text(encoding="utf-8"), encoding="utf-8")
    runner = tmp_path / "run.ts"
    runner.write_text(
        "import { rates, outputs, DEFAULT_PARAMS } from './model.ts';\n"
        f"const cases = {json.dumps(CASES)};\n"
        "const res = cases.map(c => { const r = rates(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8], c[9], DEFAULT_PARAMS);"
        " return outputs(r, c[6], c[7]); });\n"
        "console.log(JSON.stringify(res));\n", encoding="utf-8")
    out = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", str(runner)],
                         capture_output=True, text=True, cwd=tmp_path, timeout=60)
    assert out.returncode == 0, out.stderr
    js = json.loads(out.stdout)
    # Varsayılan parametreler iki tarafta aynı olmalı
    for c, j in zip(CASES, js, strict=False):
        py = outputs(rates(*c[:6], *c[6:], P), c[6], c[7])
        for k in ("p_goal", "p_next10", "next_home", "next_away"):
            assert j[k] == pytest.approx(py[k], abs=1e-9), k
        for k in ("1", "X", "2"):
            assert j["result"][k] == pytest.approx(py["result"][k], abs=1e-9)
        assert [x[1] for x in j["over"]] == pytest.approx(list(py["over"].values()), abs=1e-9)
        assert math.isclose(j["top_scores"][0][1], py["top_scores"][0][1], abs_tol=1e-9)
