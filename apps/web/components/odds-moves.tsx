import { TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";

import { matchHref } from "@/lib/data";
import type { OddsMove } from "@/lib/types";
import { cn, odds, time } from "@/lib/utils";

/** Açılıştan bu yana en çok oynayan oranlar. Düşen oran = o tarafa para giriyor. */
export function OddsMoves({ moves, limit = 8 }: { moves: OddsMove[]; limit?: number }) {
  if (!moves.length) return null;
  return (
    <section className="rounded-3xl border bg-card p-4 shadow-soft">
      <h2 className="text-lg font-bold">Oran hareketleri</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">
        Sabahtan bu yana en çok oynayan oranlar. Düşen oran, o seçeneğe para girdiğini gösterir.
      </p>
      <ul className="mt-3 divide-y">
        {moves.slice(0, limit).map((m) => {
          const down = m.change_pts > 0;
          const Icon = down ? TrendingDown : TrendingUp;
          return (
            <li key={m.match_id} className="flex items-center gap-3 py-2.5">
              <Icon className={cn("h-5 w-5 shrink-0", down ? "text-win" : "text-loss")} />
              <div className="min-w-0 flex-1">
                <Link href={matchHref(m.match_id)} className="block truncate text-sm font-semibold hover:underline">
                  {m.home} – {m.away}
                </Link>
                <div className="truncate text-xs text-muted-foreground">
                  {time(m.kickoff)} · {m.label}
                  {m.model_agrees === true && down && <span className="ml-1 font-semibold text-win">· model de bu tarafta</span>}
                  {m.model_agrees === false && down && <span className="ml-1 font-semibold text-mid">· model karşı tarafta</span>}
                </div>
              </div>
              <div className="shrink-0 text-right tabular">
                <div className="text-sm">
                  <span className="text-muted-foreground line-through">{odds(m.open)}</span>{" "}
                  <b className={down ? "text-win" : "text-loss"}>{odds(m.now)}</b>
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {down ? "+" : "−"}
                  {Math.abs(m.change_pts * 100).toFixed(1)} puan
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
