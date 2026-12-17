import type { Analysis } from "@/lib/types";

interface Side {
  n: number;
  n_stats: number;
  goals_for: number | null;
  goals_against: number | null;
  over25_pct: number | null;
  btts_pct: number | null;
  win_pct: number | null;
  corners_for: number | null;
  corners_against: number | null;
  cards_for: number | null;
  shots_for: number | null;
  sot_for: number | null;
  xg_for: number | null;
  xga: number | null;
}

const ROWS: { label: string; get: (s: Side) => number | null; pct?: boolean; digits?: number }[] = [
  { label: "Galibiyet oranı", get: (s) => s.win_pct, pct: true },
  { label: "Attığı gol", get: (s) => s.goals_for },
  { label: "Yediği gol", get: (s) => s.goals_against },
  { label: "2.5 Üst biten maç", get: (s) => s.over25_pct, pct: true },
  { label: "KG Var biten maç", get: (s) => s.btts_pct, pct: true },
  { label: "Kullandığı korner", get: (s) => s.corners_for },
  { label: "Rakibe verdiği korner", get: (s) => s.corners_against },
  { label: "Gördüğü kart", get: (s) => s.cards_for },
  { label: "Şut", get: (s) => s.shots_for },
  { label: "İsabetli şut", get: (s) => s.sot_for },
  { label: "Şut temelli xG", get: (s) => s.xg_for, digits: 2 },
  { label: "Şut temelli xGA", get: (s) => s.xga, digits: 2 },
];

/** Takımların son maç ortalamaları: ev sahibinin iç saha, deplasmanın dış saha maçları. */
export function ProfilePanel({ a, home, away }: { a: Analysis; home: string; away: string }) {
  const p = a.profiles as { home: { venue: Side }; away: { venue: Side } } | null | undefined;
  if (!p) return <p className="text-sm text-muted-foreground">Bu maç için takım istatistiği yok.</p>;
  const h = p.home.venue;
  const w = p.away.venue;
  const fmt = (v: number | null, pc?: boolean, d = 1) => (v === null || v === undefined ? "–" : pc ? `%${Math.round(v * 100)}` : v.toFixed(d));
  const rows = ROWS.filter((r) => r.get(h) !== null || r.get(w) !== null);
  return (
    <div>
      <table className="w-full text-sm tabular">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th className="py-2 text-left font-medium">{home} (iç saha)</th>
            <th className="text-center font-medium" />
            <th className="text-right font-medium">{away} (deplasman)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-b last:border-0">
              <td className="py-2 text-left font-semibold">{fmt(r.get(h), r.pct, r.digits)}</td>
              <td className="text-center text-muted-foreground">{r.label}</td>
              <td className="text-right font-semibold">{fmt(r.get(w), r.pct, r.digits)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        Son {h.n} ve {w.n} maç{h.n_stats || w.n_stats ? `; korner, kart ve şut için ${h.n_stats} ve ${w.n_stats} maç` : ""}. xG,
        ücretsiz kaynaklarda olmadığı için şut sayısından tahmin edilir.
      </p>
    </div>
  );
}
