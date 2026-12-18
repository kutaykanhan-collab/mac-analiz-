import { Siren } from "lucide-react";
import Link from "next/link";

import { matchHref } from "@/lib/data";
import type { UpsetAlert } from "@/lib/types";
import { cn, odds, time } from "@/lib/utils";

/** Piyasanın favorisi, model ve forma göre şüpheli görünen maçlar. */
export function UpsetAlerts({ alerts }: { alerts: UpsetAlert[] }) {
  if (!alerts.length) return null;
  return (
    <section className="rounded-3xl border bg-card p-4 shadow-soft">
      <div className="flex items-center gap-2">
        <Siren className="h-5 w-5 text-high" />
        <h2 className="text-lg font-bold">Sürpriz alarmı</h2>
      </div>
      <p className="mt-0.5 text-sm text-muted-foreground">
        Piyasa favoriye modelden çok daha fazla şans veriyor ve form da bunu desteklemiyor. Favori oranı değersiz
        olabilir; favoriyi kuponlarda kullanmadan önce iki kez düşün.
      </p>
      <ul className="mt-3 space-y-2">
        {alerts.map((a) => (
          <li key={a.match_id} className={cn("rounded-2xl border p-3", a.level === "guclu" ? "border-high/40 bg-high/5" : "bg-background/70")}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-muted-foreground">
                  {time(a.kickoff)} · {a.competition}
                </div>
                <Link href={matchHref(a.match_id)} className="block truncate font-bold hover:underline">
                  {a.home} – {a.away}
                </Link>
              </div>
              <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold", a.level === "guclu" ? "bg-high/15 text-high" : "bg-mid/15 text-mid")}>
                {a.level === "guclu" ? "Güçlü alarm" : "Dikkat"}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-center text-xs">
              <div className="rounded-xl bg-muted/60 p-2">
                <div className="text-muted-foreground">Piyasa: {a.favorite}</div>
                <div className="text-base font-extrabold tabular">%{Math.round(a.p_market * 100)}</div>
                <div className="text-muted-foreground">oran {odds(a.fav_odds)}</div>
              </div>
              <div className="rounded-xl bg-muted/60 p-2">
                <div className="text-muted-foreground">Model: {a.favorite}</div>
                <div className="text-base font-extrabold tabular text-high">%{Math.round(a.p_model * 100)}</div>
                <div className="text-muted-foreground">{Math.round(a.gap * 100)} puan düşük</div>
              </div>
            </div>
            <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
              {a.signs.map((s) => (
                <li key={s}>• {s}</li>
              ))}
            </ul>
            {a.hedge && (
              <div className="mt-2 text-xs">
                Alternatif: <b>{a.hedge.label}</b>{" "}
                {a.hedge.odds ? `@ ${odds(a.hedge.odds)}` : `(adil oran ${a.hedge.fair.toFixed(2)}; bunun üstünde değerli)`}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
