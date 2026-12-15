import { Flame } from "lucide-react";
import Link from "next/link";

import { QualityBadge } from "@/components/badges";
import { ProbBar } from "@/components/ui/prob-bar";
import { matchHref } from "@/lib/data";
import type { MatchSummary } from "@/lib/types";
import { cn, pct, time } from "@/lib/utils";

export function MatchRow({ m }: { m: MatchSummary }) {
  const finished = m.status === "finished" && m.home_score !== null;
  const hasProbs = m.p_home !== null;
  return (
    <Link
      href={matchHref(m.id)}
      className="grid grid-cols-[3rem_1fr_auto] items-center gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-accent sm:grid-cols-[3rem_1fr_14rem_auto]"
    >
      <span className="text-sm tabular text-muted-foreground">{time(m.kickoff)}</span>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 truncate text-sm font-medium">
          {m.is_derby && <Flame className="h-3.5 w-3.5 shrink-0 text-warn" aria-label="Derbi" />}
          <span className="truncate">
            {m.home.name} – {m.away.name}
          </span>
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {m.sport === "basketball" ? "🏀 " : ""}
          {m.competition}
        </p>
      </div>
      <div className="hidden sm:block">
        {hasProbs ? (
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] tabular text-muted-foreground">
              <span>1 {pct(m.p_home)}</span>
              {m.p_draw !== null && <span>X {pct(m.p_draw)}</span>}
              <span>2 {pct(m.p_away)}</span>
            </div>
            <ProbBar
              parts={[
                { value: m.p_home ?? 0, className: "bg-primary" },
                { value: m.p_draw ?? 0, className: "bg-muted-foreground/50" },
                { value: m.p_away ?? 0, className: "bg-sky-500" },
              ]}
            />
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )}
      </div>
      <div className="flex flex-col items-end gap-1">
        {finished ? (
          <span className="font-semibold tabular">
            {m.home_score}-{m.away_score}
          </span>
        ) : m.exp_home !== null && m.sport === "football" ? (
          <span className={cn("text-xs tabular text-muted-foreground")} title="Gol beklentisi">
            xG {m.exp_home?.toFixed(1)}-{m.exp_away?.toFixed(1)}
          </span>
        ) : null}
        <QualityBadge q={m.data_quality} />
      </div>
    </Link>
  );
}
