import { DEFAULT_PARAMS, type LiveOutputs, type LiveParams, outputs, priorFromOdds, rates } from "./model";
import type { LiveMatch } from "./sources";
import type { MatchSummary } from "../types";

export const DEFAULT_SET = { shots: DEFAULT_PARAMS, xg: DEFAULT_PARAMS, base: { ...DEFAULT_PARAMS, use_tempo: false } };

export interface ParamSet {
  shots: LiveParams;
  xg: LiveParams;
  base: LiveParams;
}

export interface Row {
  m: LiveMatch;
  prior: [number, number];
  priorSource: "analiz" | "oran" | "varsayılan";
  tempo: "xG" | "şut" | "yok";
  out: LiveOutputs;
  hasAnalysis: boolean;
}

export const fair = (p: number) => (p > 0.01 ? (1 / p).toFixed(2) : "–");

export function compute(m: LiveMatch, pre: MatchSummary | undefined, P: ParamSet): Row {
  let prior: [number, number] = [1.35, 1.1];
  let priorSource: Row["priorSource"] = "varsayılan";
  if (pre && pre.exp_home !== null && pre.exp_away !== null && pre.sport === "football" && pre.data_quality !== "none") {
    prior = [pre.exp_home, pre.exp_away];
    priorSource = "analiz";
  } else if (m.odds) {
    const p = priorFromOdds(m.odds.o1, m.odds.ox, m.odds.o2, m.odds.under, m.odds.over);
    if (p) {
      prior = p;
      priorSource = "oran";
    }
  }
  let tempo: Row["tempo"] = "yok";
  let params = P.base;
  let xh: number | null = null;
  let xa: number | null = null;
  if (m.stats.xg) {
    tempo = "xG";
    params = P.xg;
    [xh, xa] = m.stats.xg;
  } else if (m.stats.shots) {
    tempo = "şut";
    params = P.shots;
    xh = m.stats.shots[0] * params.xg_per_shot;
    xa = m.stats.shots[1] * params.xg_per_shot;
  }
  const r = rates(prior[0], prior[1], m.minute, m.half, xh, xa, m.gh, m.ga, m.redH, m.redA, params);
  return { m, prior, priorSource, tempo, out: outputs(r, m.gh, m.ga), hasAnalysis: priorSource === "analiz" };
}

/** Olasılığı yüksek seçenekler (adil oranla). */
export function highlights(r: Row): { label: string; p: number }[] {
  const o = r.out;
  const list: { label: string; p: number }[] = [
    { label: `Başka gol olmaz (${r.m.gh}-${r.m.ga} biter)`, p: o.p_no_goal },
    { label: "Maçta en az bir gol daha", p: o.p_goal },
    { label: "Sonraki 10 dakikada gol olmaz", p: 1 - o.p_next10 },
    { label: `${r.m.home} kazanır`, p: o.result["1"] },
    { label: "Beraberlik", p: o.result.X },
    { label: `${r.m.away} kazanır`, p: o.result["2"] },
    { label: `${r.m.home} kaybetmez`, p: o.result["1"] + o.result.X },
    { label: `${r.m.away} kaybetmez`, p: o.result["2"] + o.result.X },
  ];
  for (const [line, p] of o.over) {
    list.push({ label: `${line} Üst`, p }, { label: `${line} Alt`, p: 1 - p });
  }
  return list.filter((x) => x.p >= 0.7 && x.p <= 0.97).sort((a, b) => b.p - a.p).slice(0, 3);
}


export interface Opportunity {
  row: Row;
  label: string;
  p: number;
  fair: number;
}

/**
 * Canlıdan eklenebilecek seçenekler: oyuna değer orana denk gelen ihtimal aralığında (adil oran ≈1.30–1.70),
 * yalnızca maç öncesi analizi olan maçlardan. Canlı oran adil oranın en az %5 üstündeyse oynanabilir.
 */
export function opportunities(rows: Row[], lo = 0.6, hi = 0.77): Opportunity[] {
  const out: Opportunity[] = [];
  for (const r of rows) {
    if (!r.hasAnalysis || r.m.status === "FT") continue;
    const o = r.out;
    const cands = [
      { label: `Başka gol olmaz (${r.m.gh}-${r.m.ga} biter)`, p: o.p_no_goal },
      { label: "Maçta en az bir gol daha", p: o.p_goal },
      { label: `${r.m.home} kazanır`, p: o.result["1"] },
      { label: `${r.m.away} kazanır`, p: o.result["2"] },
      { label: `${r.m.home} kaybetmez`, p: o.result["1"] + o.result.X },
      { label: `${r.m.away} kaybetmez`, p: o.result["2"] + o.result.X },
      ...o.over.flatMap(([line, p]) => [
        { label: `${line} Üst`, p },
        { label: `${line} Alt`, p: 1 - p },
      ]),
    ];
    const best = cands.filter((c) => c.p >= lo && c.p <= hi).sort((a, b) => b.p - a.p)[0];
    if (best) out.push({ row: r, label: best.label, p: best.p, fair: 1 / best.p });
  }
  return out.sort((a, b) => b.p - a.p);
}
