/** Kasa planı hesapları (Python: app/coupons/bankroll.py ile aynı). */
export interface PlanEnd {
  end: string;
  steps_won: number;
  probability: number;
  return: number;
}
export interface PlanStep {
  step: number;
  odds: number;
  p: number;
  reach: number;
  on_table: number;
  banked: number;
  total_if_stop: number;
}
export interface Plan {
  steps: PlanStep[];
  ends: PlanEnd[];
  p_complete: number;
  max_return: number;
  expected_return: number;
  p_profit: number;
  p_any_return: number;
}

export function plan(odds: number[], probs: number[], stake = 100, bankFrac = 0): Plan {
  let balance = stake;
  let banked = 0;
  let reach = 1;
  const steps: PlanStep[] = [];
  const ends: PlanEnd[] = [];
  odds.forEach((o, i) => {
    const p = probs[i] ?? 0;
    ends.push({ end: `${i + 1}. adımda kayıp`, steps_won: i, probability: reach * (1 - p), return: banked });
    const profit = balance * (o - 1);
    banked += profit * bankFrac;
    balance += profit * (1 - bankFrac);
    reach *= p;
    steps.push({ step: i + 1, odds: o, p, reach, on_table: balance, banked, total_if_stop: balance + banked });
  });
  ends.push({ end: "zincir tamamlandı", steps_won: odds.length, probability: reach, return: balance + banked });
  const ev = ends.reduce((s, e) => s + e.probability * e.return, 0);
  return {
    steps,
    ends,
    p_complete: reach,
    max_return: balance + banked,
    expected_return: ev,
    p_profit: ends.filter((e) => e.return > stake).reduce((s, e) => s + e.probability, 0),
    p_any_return: ends.filter((e) => e.return > 0).reduce((s, e) => s + e.probability, 0),
  };
}
