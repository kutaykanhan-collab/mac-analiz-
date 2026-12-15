import type { Analysis, FormSummary, TeamForm } from "@/lib/types";
import { cn } from "@/lib/utils";

function Streak({ s }: { s: string }) {
  return (
    <span className="inline-flex gap-0.5">
      {s
        .slice(0, 10)
        .split("")
        .map((c, i) => (
          <span
            key={i}
            className={cn(
              "flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold text-background",
              c === "G" ? "bg-win" : c === "M" ? "bg-loss" : "bg-muted-foreground",
            )}
          >
            {c}
          </span>
        ))}
    </span>
  );
}

function Row({ label, f }: { label: string; f: FormSummary | null }) {
  if (!f) return null;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {label} · {f.n} maç · {f.W}G {f.D}B {f.L}M
        </span>
        <span className="tabular">
          {f.scored.toFixed(2)} / {f.conceded.toFixed(2)}
        </span>
      </div>
      <Streak s={f.streak} />
      <div className="flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
        {f.over25_pct !== undefined && <span>2.5 Üst %{f.over25_pct}</span>}
        {f.btts_pct !== undefined && <span>KG %{f.btts_pct}</span>}
        {f.clean_sheet_pct !== undefined && <span>Gol yemedi %{f.clean_sheet_pct}</span>}
        {f.corners !== undefined && <span>Korner {f.corners}</span>}
        {f.shots !== undefined && <span>Şut {f.shots}</span>}
      </div>
    </div>
  );
}

function TeamBlock({ name, f, venue }: { name: string; f: TeamForm | null; venue: "home" | "away" }) {
  if (!f) return <p className="text-sm text-muted-foreground">{name}: veri yok</p>;
  return (
    <div className="space-y-3">
      <p className="font-medium">{name}</p>
      <Row label="Genel" f={f.overall} />
      <Row label={venue === "home" ? "İç saha" : "Deplasman"} f={venue === "home" ? f.home : f.away} />
      {f.overall?.last.length ? (
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {f.overall.last.map((l, i) => (
            <li key={i} className="flex justify-between gap-2">
              <span className="truncate">
                {l.date.slice(5)} {l.venue === "E" ? "vs" : "@"} {l.opp}
              </span>
              <span className="tabular">{l.score}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function FormPanel({ a, home, away }: { a: Analysis; home: string; away: string }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <TeamBlock name={home} f={a.form?.home ?? null} venue="home" />
      <TeamBlock name={away} f={a.form?.away ?? null} venue="away" />
    </div>
  );
}

export function H2H({ rows }: { rows: Analysis["h2h"] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Veri setinde aralarında maç yok.</p>;
  return (
    <ul className="divide-y text-sm">
      {rows.map((r, i) => (
        <li key={i} className="flex justify-between gap-2 py-1.5">
          <span className="text-muted-foreground tabular">{r.date}</span>
          <span className="flex-1 truncate px-2">
            {r.home} – {r.away}
          </span>
          <span className="font-semibold tabular">{r.score}</span>
        </li>
      ))}
    </ul>
  );
}
