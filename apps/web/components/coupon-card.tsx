"use client";

import { AlertTriangle, ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { OutcomeBadge, OutcomeIcon, RiskBadge } from "@/components/badges";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { matchHref } from "@/lib/data";
import { ProbBar } from "@/components/ui/prob-bar";
import type { CouponOut } from "@/lib/types";
import { cn, odds, pct, signedPct, time } from "@/lib/utils";

export function CouponCard({ c, showDay = false }: { c: CouponOut; showDay?: boolean }) {
  const [open, setOpen] = useState(false);
  const ev = c.expected_value;
  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">{c.name}</CardTitle>
            <p className="text-xs text-muted-foreground">
              {showDay && `${c.day} · `}
              {c.legs.length} seçim{c.source === "manual" && " · manuel"}
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <RiskBadge risk={c.risk} />
            {c.status !== "pending" && <OutcomeBadge outcome={c.status} />}
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <ul className="divide-y rounded-md border">
          {c.legs.map((l) => (
            <li key={l.id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <OutcomeIcon outcome={l.outcome} />
              <div className="min-w-0 flex-1">
                <Link href={matchHref(l.match_id)} className="block truncate font-medium hover:underline">
                  {l.home} – {l.away}
                </Link>
                <p className="truncate text-xs text-muted-foreground">
                  {time(l.kickoff)} · {l.label}
                </p>
              </div>
              <div className="text-right tabular">
                <p className={cn("font-semibold", l.odds_estimated && "text-warn")}>
                  {odds(l.odds)}
                  {l.odds_estimated && "*"}
                </p>
                <p className="text-xs text-muted-foreground">{pct(l.p)}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Toplam oran" value={odds(c.total_odds)} />
          <Stat label="Tutma ihtimali" value={pct(c.p_hit, 1)} />
          <Stat
            label="Beklenen değer"
            value={signedPct(ev)}
            className={ev > 0 ? "text-win" : "text-loss"}
            title="Olasılık × oran − 1. Negatifse uzun vadede kayıp beklenir."
          />
        </div>
        <ProbBar parts={[{ value: c.p_hit, className: "bg-primary" }, { value: 1 - c.p_hit, className: "bg-transparent" }]} />

        <div className="rounded-md bg-muted/60 px-3 py-2 text-xs">
          <span className="font-medium">Bankroll önerisi: </span>
          {c.odds_estimated ? (
            <span className="text-warn">Oranlar tahmini; gerçek oranı görmeden stake hesaplanmaz.</span>
          ) : c.stake_pct > 0 ? (
            <span>
              bankanın <b>%{(c.stake_pct * 100).toFixed(2)}</b>&apos;i (çeyrek Kelly)
            </span>
          ) : (
            <span>Kelly&apos;ye göre <b>0</b> — model bu kuponda value görmüyor.</span>
          )}
        </div>

        {c.odds_estimated && (
          <p className="flex items-start gap-1.5 text-xs text-warn">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />* Bültende oranı olmayan market; adil orandan tahmin edildi.
          </p>
        )}

        <button
          onClick={() => setOpen((o) => !o)}
          className="mt-auto flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          aria-expanded={open}
        >
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
          Gerekçe
        </button>
        {open && (
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            {c.rationale.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, className, title }: { label: string; value: string; className?: string; title?: string }) {
  return (
    <div className="rounded-md border px-2 py-1.5" title={title}>
      <p className={cn("text-base font-semibold tabular", className)}>{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}
