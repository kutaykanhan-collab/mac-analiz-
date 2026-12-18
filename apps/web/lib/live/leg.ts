import { DEFAULT_PARAMS, type LiveParams, rates } from "./model";
import type { LiveMatch } from "./sources";

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800];
const pois = (k: number, l: number) => (Math.exp(-l) * Math.pow(l, k)) / (FACT[k] ?? 1);

type Leg = { market: string; selection: string; line: number | null };

/** Skora bağlı bir seçimin final skora göre tutup tutmadığı (yalnızca gol marketleri). */
export function legWins(leg: Leg, fh: number, fa: number): boolean | null {
  const t = fh + fa;
  switch (leg.market) {
    case "1X2":
      return leg.selection === "1" ? fh > fa : leg.selection === "2" ? fh < fa : fh === fa;
    case "DC":
      return leg.selection === "1X" ? fh >= fa : leg.selection === "X2" ? fh <= fa : fh !== fa;
    case "OU":
      if (leg.line === null) return null;
      return leg.selection === "Üst" ? t > leg.line : t < leg.line;
    case "BTTS":
      return leg.selection === "Var" ? fh > 0 && fa > 0 : !(fh > 0 && fa > 0);
    default:
      return null;
  }
}

/** Canlı maçta seçimin tutma olasılığı (gol marketleri; diğerleri için null). */
export function liveLegProbability(leg: Leg, m: LiveMatch, exp: [number, number] | null, p: LiveParams = DEFAULT_PARAMS): number | null {
  if (legWins(leg, 0, 0) === null) return null;
  if (m.status === "FT") return legWins(leg, m.gh, m.ga) ? 1 : 0;
  const prior = exp ?? [1.35, 1.1];
  const r = rates(prior[0], prior[1], m.minute, m.half, null, null, m.gh, m.ga, m.redH, m.redA, { ...p, use_tempo: false });
  let s = 0;
  for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) if (legWins(leg, m.gh + i, m.ga + j)) s += pois(i, r.rem_h) * pois(j, r.rem_a);
  return s;
}
