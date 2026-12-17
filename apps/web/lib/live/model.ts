// Canlı gol modeli. apps/api/app/live/model.py ile birebir aynı formül (tests/test_live.py karşılaştırır).

export interface LiveParams {
  T0: number;
  trail: number;
  lead: number;
  red_self: number;
  red_opp: number;
  stoppage1: number;
  stoppage2: number;
  window: number;
  g: number;
  scale: number;
  xg_per_shot: number;
  use_tempo: boolean;
}

export const DEFAULT_PARAMS: LiveParams = {
  T0: 300,
  trail: 1.15,
  lead: 0.95,
  red_self: 0.7,
  red_opp: 1.15,
  stoppage1: 2,
  stoppage2: 5,
  window: 10,
  g: 0.4,
  scale: 1,
  xg_per_shot: 0.108,
  use_tempo: true,
};

export interface Rates {
  rem_h: number;
  rem_a: number;
  next_h: number;
  next_a: number;
  R: number;
}

export interface LiveOutputs {
  p_goal: number;
  p_no_goal: number;
  p_next10: number;
  next_home: number;
  next_away: number;
  result: { "1": number; X: number; "2": number };
  over: [number, number][];
  top_scores: [string, number][];
  exp_rem_home: number;
  exp_rem_away: number;
}

const W = (u: number, total: number, g: number) => u + g * ((u * u) / (2 * total) - 0.5 * u);

export function remainingMinutes(minute: number, half: number, p: LiveParams) {
  if (half === 1) return Math.max(0.5, 45 - minute) + p.stoppage1 * (minute < 45 ? 1 : 0.5) + 45 + p.stoppage2;
  return Math.max(0.5, 90 - minute) + (minute < 90 ? p.stoppage2 : p.stoppage2 / 2);
}

export function elapsedMinutes(minute: number, half: number, p: LiveParams) {
  return half === 1 ? Math.max(minute, 0.5) : minute + p.stoppage1;
}

export function rates(
  lh: number,
  la: number,
  minute: number,
  half: number,
  xgH: number | null,
  xgA: number | null,
  gh: number,
  ga: number,
  redH: number,
  redA: number,
  p: LiveParams,
): Rates {
  const total = 90 + p.stoppage1 + p.stoppage2;
  const bh = (p.scale * lh) / total;
  const ba = (p.scale * la) / total;
  const e = elapsedMinutes(minute, half, p);
  const R = remainingMinutes(minute, half, p);
  const soFar = W(e, total, p.g);
  let fh = 1;
  let fa = 1;
  if (p.use_tempo && xgH !== null && xgA !== null) {
    fh = (p.T0 * bh + xgH) / (p.T0 * bh + bh * soFar);
    fa = (p.T0 * ba + xgA) / (p.T0 * ba + ba * soFar);
  }
  let rh = bh * fh;
  let ra = ba * fa;
  const d = gh - ga;
  if (d < 0) {
    rh *= p.trail;
    ra *= p.lead;
  } else if (d > 0) {
    rh *= p.lead;
    ra *= p.trail;
  }
  rh *= Math.pow(p.red_self, redH) * Math.pow(p.red_opp, redA);
  ra *= Math.pow(p.red_self, redA) * Math.pow(p.red_opp, redH);
  const w = Math.min(p.window, R);
  const wNext = W(e + w, total, p.g) - soFar;
  const wAll = W(e + R, total, p.g) - soFar;
  return { rem_h: rh * wAll, rem_a: ra * wAll, next_h: rh * wNext, next_a: ra * wNext, R };
}

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800];
const pois = (k: number, l: number) => (Math.exp(-l) * Math.pow(l, k)) / (FACT[k] ?? 1);

export function outputs(r: Rates, gh: number, ga: number): LiveOutputs {
  const lam = r.rem_h + r.rem_a;
  const pGoal = 1 - Math.exp(-lam);
  const share = lam > 0 ? r.rem_h / lam : 0.5;
  const result = { "1": 0, X: 0, "2": 0 };
  const tot = new Map<number, number>();
  const scores: [string, number][] = [];
  for (let i = 0; i <= 10; i++) {
    const pi = pois(i, r.rem_h);
    for (let j = 0; j <= 10; j++) {
      const pr = pi * pois(j, r.rem_a);
      const fh = gh + i;
      const fa = ga + j;
      result[fh > fa ? "1" : fh === fa ? "X" : "2"] += pr;
      tot.set(fh + fa, (tot.get(fh + fa) ?? 0) + pr);
      scores.push([`${fh}-${fa}`, pr]);
    }
  }
  const cur = gh + ga;
  const over: [number, number][] = [0, 1, 2].map((k) => {
    const line = cur + k + 0.5;
    let s = 0;
    for (const [t, v] of tot) if (t > line) s += v;
    return [line, s];
  });
  scores.sort((a, b) => b[1] - a[1]);
  return {
    p_goal: pGoal,
    p_no_goal: 1 - pGoal,
    p_next10: 1 - Math.exp(-(r.next_h + r.next_a)),
    next_home: pGoal * share,
    next_away: pGoal * (1 - share),
    result,
    over,
    top_scores: scores.slice(0, 5),
    exp_rem_home: r.rem_h,
    exp_rem_away: r.rem_a,
  };
}

/** Maç öncesi oranlardan (1X2 ve 2.5 Alt/Üst) yaklaşık gol beklentisi: bağımsız Poisson ile ikili arama. */
export function priorFromOdds(o1: number, ox: number, o2: number, under?: number, overOdd?: number): [number, number] | null {
  // iddaa aşırı favoride 1.00 gösterir; diğer iki oran yüksekse 1.01 sayılır (sunucu tarafındaki kuralla aynı)
  if (o1 === 1 && ox >= 5 && o2 >= 5) o1 = 1.01;
  if (o2 === 1 && ox >= 5 && o1 >= 5) o2 = 1.01;
  if (under === 1 && overOdd && overOdd >= 3) under = 1.01;
  if (overOdd === 1 && under && under >= 3) overOdd = 1.01;
  if (!(o1 > 1 && ox > 1 && o2 > 1)) return null;
  const s = 1 / o1 + 1 / ox + 1 / o2;
  const sup = (1 / o1 - 1 / o2) / s;
  let pOver = 0.52;
  if (under && overOdd && under > 1 && overOdd > 1) pOver = 1 / overOdd / (1 / overOdd + 1 / under);
  // Toplam gol: P(T > 2.5) = pOver
  const overOf = (t: number) => 1 - Math.exp(-t) * (1 + t + (t * t) / 2);
  let lo = 0.3;
  let hi = 6;
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2;
    if (overOf(m) < pOver) lo = m;
    else hi = m;
  }
  const T = (lo + hi) / 2;
  const supOf = (share: number) => {
    const a = T * share;
    const b = T * (1 - share);
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
      const pr = pois(i, a) * pois(j, b);
      if (i > j) p1 += pr;
      else if (j > i) p2 += pr;
    }
    return p1 - p2;
  };
  lo = 0.02;
  hi = 0.98;
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2;
    if (supOf(m) < sup) lo = m;
    else hi = m;
  }
  const sh = (lo + hi) / 2;
  return [T * sh, T * (1 - sh)];
}
