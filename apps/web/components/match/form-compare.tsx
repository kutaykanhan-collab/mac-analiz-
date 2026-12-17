import type { Analysis, TeamForm } from "@/lib/types";
import { cn } from "@/lib/utils";

interface Side {
  n: number;
  n_stats: number;
  goals_for: number | null;
  goals_against: number | null;
  win_pct: number | null;
  points: number | null;
  corners_for: number | null;
  cards_for: number | null;
  shots_for: number | null;
  xg_for: number | null;
}

const ROWS: { label: string; get: (s: Side) => number | null; fmt: (v: number) => string; lowerBetter?: boolean }[] = [
  { label: "Maç başı puan", get: (s) => s.points, fmt: (v) => v.toFixed(1) },
  { label: "Attığı gol", get: (s) => s.goals_for, fmt: (v) => v.toFixed(1) },
  { label: "Yediği gol", get: (s) => s.goals_against, fmt: (v) => v.toFixed(1), lowerBetter: true },
  { label: "Şut", get: (s) => s.shots_for, fmt: (v) => v.toFixed(1) },
  { label: "Şut temelli xG", get: (s) => s.xg_for, fmt: (v) => v.toFixed(2) },
  { label: "Korner", get: (s) => s.corners_for, fmt: (v) => v.toFixed(1) },
  { label: "Kart", get: (s) => s.cards_for, fmt: (v) => v.toFixed(1) },
];

/** İki takımın son maç ortalamaları yan yana çubuklarla (ev sahibi iç saha, deplasman dış saha). */
export function FormCompare({ a, home, away }: { a: Analysis; home: string; away: string }) {
  const p = a.profiles as { home: { venue: Side }; away: { venue: Side } } | null | undefined;
  if (!p) return null;
  const h = p.home.venue;
  const w = p.away.venue;
  const rows = ROWS.filter((r) => r.get(h) !== null && r.get(w) !== null);
  return (
    <div className="space-y-4">
      <div className="flex justify-between text-sm font-bold">
        <span className="truncate">{home}</span>
        <span className="truncate text-right">{away}</span>
      </div>
      {rows.map((r) => {
        const hv = r.get(h) ?? 0;
        const wv = r.get(w) ?? 0;
        const max = Math.max(hv, wv, 0.01);
        const hBetter = r.lowerBetter ? hv < wv : hv > wv;
        const wBetter = r.lowerBetter ? wv < hv : wv > hv;
        return (
          <div key={r.label}>
            <div className="mb-1 flex items-baseline justify-between text-sm tabular">
              <span className={cn("font-bold", hBetter && "text-primary")}>{r.fmt(hv)}</span>
              <span className="text-xs text-muted-foreground">{r.label}</span>
              <span className={cn("font-bold", wBetter && "text-cyan")}>{r.fmt(wv)}</span>
            </div>
            <div className="flex gap-1">
              <div className="flex h-2 flex-1 justify-end overflow-hidden rounded-l-full bg-muted">
                <div className={cn("h-full rounded-l-full", hBetter ? "bg-primary" : "bg-primary/40")} style={{ width: `${(hv / max) * 100}%` }} />
              </div>
              <div className="flex h-2 flex-1 overflow-hidden rounded-r-full bg-muted">
                <div className={cn("h-full rounded-r-full", wBetter ? "bg-cyan" : "bg-cyan/40")} style={{ width: `${(wv / max) * 100}%` }} />
              </div>
            </div>
          </div>
        );
      })}
      <p className="text-xs text-muted-foreground">
        {home} iç saha, {away} deplasman maçlarının ortalaması (son {h.n} ve {w.n} maç).
      </p>
    </div>
  );
}

/** Son 5 maç: renkli sonuç kutucukları ve skorlar. */
export function LastFive({ name, f }: { name: string; f: TeamForm | null }) {
  const last = f?.overall?.last ?? [];
  if (!last.length) return null;
  return (
    <div>
      <p className="mb-2 text-sm font-bold">{name}</p>
      <ul className="flex gap-1.5">
        {last.map((m, i) => {
          const [a, b] = m.score.split("-").map(Number);
          const res = (a ?? 0) > (b ?? 0) ? "G" : a === b ? "B" : "M";
          return (
            <li
              key={i}
              title={`${m.venue === "E" ? "Ev" : "Dep"}: ${m.opp} ${m.score}`}
              className={cn(
                "flex w-full flex-col items-center rounded-lg py-1.5 text-xs font-bold text-white",
                res === "G" ? "bg-safe" : res === "B" ? "bg-muted-foreground/60" : "bg-high",
              )}
            >
              <span>{res}</span>
              <span className="text-[10px] font-semibold opacity-90 tabular">{m.score}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
