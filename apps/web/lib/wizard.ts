/**
 * Kupon sihirbazı: hedef orana en yüksek tutma ihtimaliyle ulaşan kombinasyonu bulur.
 * Her maçtan en çok bir seçim alınır (farklı maçlar bağımsız kabul edilir). Dinamik programlama:
 * durum = (seçim sayısı, log-oran kovası), değer = toplam log-ihtimal.
 */
export interface PoolPick {
  match_id: string;
  home: string;
  away: string;
  competition: string;
  kickoff: string;
  market: string;
  selection: string;
  line: number | null;
  label: string;
  family: string;
  odds: number;
  odds_estimated: boolean;
  p: number;
  strength: number;
  reason: string | null;
}

export interface WizardResult {
  legs: PoolPick[];
  odds: number;
  p: number;
  ev: number;
}

const STEP = 0.02;

function best(picks: PoolPick[], target: number, maxLegs: number, minLegs: number, banned: Set<string>): WizardResult | null {
  const lo = Math.log(target * 0.92);
  const hi = Math.log(target * 1.12);
  const B = Math.ceil(hi / STEP) + 1;
  const byMatch = new Map<string, PoolPick[]>();
  for (const p of picks) if (!banned.has(p.match_id)) byMatch.set(p.match_id, [...(byMatch.get(p.match_id) ?? []), p]);
  // dp[k][b] = [logp, seçimler]
  type Cell = { lp: number; legs: PoolPick[] } | undefined;
  let dp: Cell[][] = Array.from({ length: maxLegs + 1 }, () => new Array<Cell>(B));
  dp[0]![0] = { lp: 0, legs: [] };
  for (const [, ps] of byMatch) {
    const next = dp.map((row) => row.slice());
    for (let k = 0; k < maxLegs; k++) {
      for (let b = 0; b < B; b++) {
        const c = dp[k]![b];
        if (!c) continue;
        for (const p of ps) {
          const nb = b + Math.round(Math.log(p.odds) / STEP);
          if (nb >= B) continue;
          const lp = c.lp + Math.log(p.p) + 0.004 * p.strength - (p.odds_estimated ? 0.01 : 0);
          const cur = next[k + 1]![nb];
          if (!cur || lp > cur.lp) next[k + 1]![nb] = { lp, legs: [...c.legs, p] };
        }
      }
    }
    dp = next;
  }
  let out: WizardResult | null = null;
  for (let k = Math.max(1, minLegs); k <= maxLegs; k++) {
    for (let b = Math.floor(lo / STEP); b < B; b++) {
      const c = dp[k]![b];
      if (!c) continue;
      const odds = c.legs.reduce((a, l) => a * l.odds, 1);
      if (odds < target * 0.92 || odds > target * 1.12) continue;
      const p = c.legs.reduce((a, l) => a * l.p, 1);
      if (!out || p > out.p) out = { legs: c.legs, odds, p, ev: p * odds - 1 };
    }
  }
  if (out) out.legs = [...out.legs].sort((a, b) => (a.kickoff < b.kickoff ? -1 : 1));
  return out;
}

/** En iyi kupon ve birbirinden farklı maçlar kullanan iki alternatif. */
export function wizard(picks: PoolPick[], target: number, maxLegs: number, minLegs = 1, n = 3): WizardResult[] {
  const out: WizardResult[] = [];
  const banned = new Set<string>();
  for (let i = 0; i < n; i++) {
    const r = best(picks, target, maxLegs, minLegs, banned);
    if (!r) break;
    out.push(r);
    // Alternatifler tamamen farklı maçlardan kurulur (çeşitlilik ve risk dağıtımı)
    for (const l of r.legs) banned.add(l.match_id);
  }
  return out;
}
