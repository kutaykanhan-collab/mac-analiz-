/**
 * Kasa yönetimi: stake yöntemleri ve Monte Carlo simülasyonu.
 * Her yöntem, o anki kasaya ve geçmiş sonuçlara bakıp sıradaki bahsin tutarını söyler.
 */

export const kellyFraction = (p: number, o: number) => (o <= 1 ? 0 : Math.max(0, (p * o - 1) / (o - 1)));

/** Kesirli Kelly'de kasanın bir gün başlangıcın `keep` katına düşme olasılığı: keep^(2/c−1). */
export const drawdownProbability = (c: number, keep: number) => (c <= 0 ? 0 : c >= 2 ? 1 : Math.pow(keep, 2 / c - 1));

export const growthRate = (p: number, o: number, f: number) =>
  f >= 1 ? -Infinity : p * Math.log1p(f * (o - 1)) + (1 - p) * Math.log1p(-f);

export interface Ctx {
  bank: number;
  start: number;
  unit: number; // başlangıç kasasının %1'i
  p: number;
  odds: number;
  history: boolean[]; // önceki sonuçlar (true = kazandı)
  state: Record<string, number | number[]>;
}

export interface Staking {
  key: string;
  name: string;
  family: "sabit" | "oransal" | "artan-kayıp" | "artan-kazanç";
  note: string;
  stake: (c: Ctx) => number;
  after?: (c: Ctx, won: boolean, stake: number) => void;
}

export const STAKINGS: Staking[] = [
  {
    key: "flat",
    name: "Sabit birim (%1)",
    family: "sabit",
    note: "Her bahiste başlangıç kasasının %1'i. Basit ve dayanıklı.",
    stake: (c) => c.unit,
  },
  {
    key: "pct2",
    name: "Sabit yüzde (%2)",
    family: "oransal",
    note: "Her bahiste o anki kasanın %2'si. Kasa küçüldükçe bahis de küçülür, iflas pratikte imkânsız.",
    stake: (c) => c.bank * 0.02,
  },
  {
    key: "kelly25",
    name: "Çeyrek Kelly",
    family: "oransal",
    note: "Kelly oranının dörtte biri. Model hatasına karşı güvenli tercih.",
    stake: (c) => (c.bank * kellyFraction(c.p, c.odds)) / 4,
  },
  {
    key: "kelly50",
    name: "Yarım Kelly",
    family: "oransal",
    note: "Büyümenin ~%75'ini, oynaklığın yarısıyla verir.",
    stake: (c) => (c.bank * kellyFraction(c.p, c.odds)) / 2,
  },
  {
    key: "kelly100",
    name: "Tam Kelly",
    family: "oransal",
    note: "Uzun vadede en hızlı büyüme, ama kasanın yarıya düşme ihtimali %50.",
    stake: (c) => c.bank * kellyFraction(c.p, c.odds),
  },
];

/** Tekrarlanabilir rastgele sayı üreteci (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SimInput {
  p: number;
  odds: number;
  bets: number;
  bank: number;
  paths?: number;
  seed?: number;
  /** Gerçek olasılık modelden farklıysa (model hatası) — stake model p'si ile, sonuç bununla. */
  trueP?: number;
}

export interface SimResult {
  key: string;
  median: number;
  p10: number;
  p90: number;
  pLoss: number; // başlangıcın altında bitirme
  pHalf: number; // bir noktada kasanın yarısını kaybetme
  pRuin: number; // kasanın %95'ini kaybetme ya da bahis yapamaz hale gelme
  medianMaxDD: number;
  medianPath: number[]; // 20 noktalı medyan yol
  maxStakeMedian: number; // tek bahiste yatırılan en büyük tutar (medyan)
}

const q = (xs: number[], k: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(k * (s.length - 1))))] ?? 0;
};

export function simulate(st: Staking, inp: SimInput): SimResult {
  const paths = inp.paths ?? 2000;
  const r = rng(inp.seed ?? 7);
  const trueP = inp.trueP ?? inp.p;
  const finals: number[] = [];
  const dds: number[] = [];
  const maxStakes: number[] = [];
  let half = 0;
  let ruin = 0;
  const marks = 20;
  const cols: number[][] = Array.from({ length: marks }, () => []);
  for (let k = 0; k < paths; k++) {
    const c: Ctx = { bank: inp.bank, start: inp.bank, unit: inp.bank / 100, p: inp.p, odds: inp.odds, history: [], state: {} };
    let peak = c.bank;
    let maxDD = 0;
    let hitHalf = false;
    let ruined = false;
    let maxStake = 0;
    const snap: number[] = [];
    const every = inp.bets / marks;
    for (let i = 0; i < inp.bets; i++) {
      if (c.bank < inp.bank * 0.05) {
        ruined = true;
        break;
      }
      const s = Math.min(c.bank, Math.max(0, st.stake(c)));
      maxStake = Math.max(maxStake, s);
      const won = r() < trueP;
      c.bank += won ? s * (inp.odds - 1) : -s;
      st.after?.(c, won, s);
      c.history.push(won);
      peak = Math.max(peak, c.bank);
      maxDD = Math.max(maxDD, peak > 0 ? 1 - c.bank / peak : 0);
      if (c.bank <= inp.bank * 0.5) hitHalf = true;
      while (snap.length < marks && i + 1 >= Math.round((snap.length + 1) * every)) snap.push(c.bank);
    }
    if (c.bank < inp.bank * 0.05) ruined = true;
    while (snap.length < marks) snap.push(c.bank);
    snap.forEach((v, m) => cols[m]!.push(v));
    finals.push(c.bank);
    dds.push(maxDD);
    maxStakes.push(maxStake);
    if (hitHalf) half++;
    if (ruined) ruin++;
  }
  return {
    key: st.key,
    median: q(finals, 0.5),
    p10: q(finals, 0.1),
    p90: q(finals, 0.9),
    pLoss: finals.filter((x) => x < inp.bank).length / paths,
    pHalf: half / paths,
    pRuin: ruin / paths,
    medianMaxDD: q(dds, 0.5),
    medianPath: cols.map((col) => (col.length ? q(col, 0.5) : inp.bank)),
    maxStakeMedian: q(maxStakes, 0.5),
  };
}
