import type { SlipLeg } from "./slip";

// ---------------------------------------------------------------- ortak olasılık
const GOAL = new Set(["1X2", "DC", "OU", "BTTS", "EH"]);

function mask(l: Pick<SlipLeg, "market" | "selection" | "line">, i: number, j: number): boolean | null {
  switch (l.market) {
    case "1X2":
      return l.selection === "1" ? i > j : l.selection === "2" ? i < j : i === j;
    case "DC":
      return l.selection === "1X" ? i >= j : l.selection === "X2" ? i <= j : i !== j;
    case "OU":
      return l.line === null ? null : l.selection === "Üst" ? i + j > l.line : i + j < l.line;
    case "BTTS":
      return l.selection === "Var" ? i > 0 && j > 0 : !(i > 0 && j > 0);
    case "EH": {
      if (l.line === null) return null;
      const d = i - j + l.line;
      return l.selection === "1" ? d > 0 : l.selection === "2" ? d < 0 : d === 0;
    }
    default:
      return null;
  }
}

/**
 * Aynı maçtaki seçimlerin birlikte tutma olasılığı: gol marketleri skor matrisinden (birbirine bağlılar),
 * korner/kart/şut bağımsız kabul edilir. Farklı maçlar bağımsızdır.
 */
export function groupProbability(legs: SlipLeg[], matrix: number[][] | null): { p: number; exact: boolean } {
  const goal = legs.filter((l) => GOAL.has(l.market));
  const other = legs.filter((l) => !GOAL.has(l.market));
  let p = other.reduce((a, l) => a * l.p, 1);
  if (goal.length <= 1 || !matrix) return { p: p * goal.reduce((a, l) => a * l.p, 1), exact: goal.length <= 1 };
  let tot = 0;
  let hit = 0;
  for (let i = 0; i < matrix.length; i++) {
    const row = matrix[i] ?? [];
    for (let j = 0; j < row.length; j++) {
      const v = row[j] ?? 0;
      tot += v;
      if (goal.every((l) => mask(l, i, j))) hit += v;
    }
  }
  // Matristeki olasılık ile seçimin (kalibre) olasılığı farklıysa oransal düzeltme
  const rawEach = goal.map((l) => {
    let s = 0;
    for (let i = 0; i < matrix.length; i++) for (let j = 0; j < (matrix[i]?.length ?? 0); j++) if (mask(l, i, j)) s += matrix[i]![j] ?? 0;
    return tot > 0 ? s / tot : l.p;
  });
  const adj = goal.reduce((a, l, k) => a * (rawEach[k]! > 0 ? Math.min(1.25, l.p / rawEach[k]!) : 1), 1);
  p *= tot > 0 ? Math.min(1, (hit / tot) * adj) : 0;
  return { p, exact: true };
}
