"use client";

import { CheckCircle2, Sunrise, XCircle } from "lucide-react";

import { loadBrief, useLoad } from "@/lib/data";
import { cn, odds } from "@/lib/utils";

/** Günün bülteni ve dünün karnesi. */
export function BriefCard({ day }: { day: string }) {
  const res = useLoad(() => loadBrief(), []);
  const b = res.data;
  if (!b || b.day !== day) return null;
  const y = b.yesterday;
  return (
    <section className="overflow-hidden rounded-3xl border bg-card shadow-soft">
      <div className="space-y-2 p-4">
        <div className="flex items-center gap-2 text-[15px] font-bold">
          <Sunrise className="h-5 w-5 text-mid" /> Günün bülteni
        </div>
        <ul className="space-y-1.5 text-sm leading-snug">
          {b.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
      {y && y.settled + y.plans.length > 0 && (
        <div className="border-t bg-muted/40 p-4">
          <div className="text-sm font-bold">Dünün karnesi</div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-card p-2">
              <div className="text-[11px] text-muted-foreground">Kupon</div>
              <div className="text-lg font-extrabold tabular">
                {y.won}/{y.settled}
              </div>
            </div>
            <div className="rounded-2xl bg-card p-2">
              <div className="text-[11px] text-muted-foreground">Seçim isabeti</div>
              <div className="text-lg font-extrabold tabular">
                {y.legs_hit}/{y.legs_total}
              </div>
            </div>
            <div className="rounded-2xl bg-card p-2">
              <div className="text-[11px] text-muted-foreground">En iyi kupon</div>
              <div className="text-lg font-extrabold tabular">{y.best ? odds(y.best.odds) : "–"}</div>
            </div>
          </div>
          {y.plans.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {y.plans.map((p) => (
                <span
                  key={p.short}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold",
                    p.status === "won" ? "bg-win/15 text-win" : p.status === "lost" ? "bg-loss/10 text-loss" : "bg-muted text-muted-foreground",
                  )}
                >
                  {p.status === "won" ? <CheckCircle2 className="h-3.5 w-3.5" /> : p.status === "lost" ? <XCircle className="h-3.5 w-3.5" /> : null}
                  {p.short} {p.steps_won}/{p.steps} adım
                </span>
              ))}
            </div>
          )}
          {y.top_hits.length > 0 && (
            <p className="mt-2 text-xs text-muted-foreground">
              Tutanlardan: {y.top_hits.map((h) => `${h.home}–${h.away} ${h.label.split(": ").pop()} (${odds(h.odds)})`).join(" · ")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
