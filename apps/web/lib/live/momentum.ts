import type { LiveMatch } from "./sources";

/**
 * Canlı momentum: son ~10 dakikadaki baskı. Şut 1, isabetli şut 2, korner 0.7 puan.
 * Sayfa açıkken her yenilemede anlık görüntü tutulur; istatistik yoksa yalnızca goller izlenir.
 */
export interface Snap {
  t: number;
  minute: number;
  gh: number;
  ga: number;
  shots: [number, number] | null;
  sot: [number, number] | null;
  corners: [number, number] | null;
}

export interface Momentum {
  home: number; // baskı puanı (son pencere)
  away: number;
  share: number; // ev sahibinin payı 0-1
  label: string | null;
  goalNow: "home" | "away" | null; // son yenilemede gol
}

export function snap(m: LiveMatch): Snap {
  return { t: Date.now(), minute: m.minute + (m.half === 2 && m.minute < 45 ? 45 : 0), gh: m.gh, ga: m.ga, shots: m.stats.shots, sot: m.stats.sot, corners: m.stats.corners };
}

const d = (a: [number, number] | null, b: [number, number] | null, i: 0 | 1) => (a && b ? Math.max(0, a[i] - b[i]) : 0);

export function momentum(hist: Snap[], window = 10): Momentum | null {
  if (hist.length < 2) return null;
  const last = hist[hist.length - 1]!;
  const prev = hist[hist.length - 2]!;
  const base = [...hist].reverse().find((s) => last.minute - s.minute >= window) ?? hist[0]!;
  const p = (i: 0 | 1) => d(last.shots, base.shots, i) + 2 * d(last.sot, base.sot, i) + 0.7 * d(last.corners, base.corners, i);
  const home = p(0);
  const away = p(1);
  const tot = home + away;
  const share = tot > 0 ? home / tot : 0.5;
  let label: string | null = null;
  if (tot >= 4 && share >= 0.72) label = "Ev sahibi baskıda";
  else if (tot >= 4 && share <= 0.28) label = "Deplasman baskıda";
  else if (tot >= 7) label = "Karşılıklı tempo";
  const goalNow = last.gh > prev.gh ? "home" : last.ga > prev.ga ? "away" : null;
  return { home, away, share, label, goalNow };
}
