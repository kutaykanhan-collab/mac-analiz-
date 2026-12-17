"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { OutcomeIcon } from "@/components/badges";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { matchHref } from "@/lib/data";
import type { SystemCouponOut } from "@/lib/types";
import { cn, odds, pct, time } from "@/lib/utils";

/** Sistem kuponu: seçimler, kolon sayısı ve "kaç maç tutarsa ne döner" tablosu. */
export function SystemCard({ s, showDay = false }: { s: SystemCouponOut; showDay?: boolean }) {
  const [open, setOpen] = useState(false);
  const settled = s.settled_return !== null;
  return (
    <Card className="relative flex flex-col overflow-hidden transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      <span className="absolute inset-y-0 left-0 w-1.5 bg-high" aria-hidden />
      <CardHeader className="pl-6">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-base">{s.name}</CardTitle>
            <p className="text-xs text-muted-foreground">
              {showDay && `${s.day} · `}
              {s.legs.length} maç · {s.columns} kolon · toplam oran {odds(s.total_odds)}
            </p>
          </div>
          {settled ? (
            <Badge tone={(s.settled_return ?? 0) > 1 ? "good" : (s.settled_return ?? 0) > 0 ? "weak" : "bad"}>
              {(s.settled_return ?? 0) > 0 ? `Dönüş ×${(s.settled_return ?? 0).toFixed(2)}` : "Yattı"}
            </Badge>
          ) : (
            <Badge tone="weak">Yüksek risk</Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <ul className="divide-y rounded-md border">
          {s.legs.map((l) => (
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
                <p className="font-semibold">{odds(l.odds)}</p>
                <p className="text-xs text-muted-foreground">{pct(l.p)}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="perforation -mx-4 my-1" aria-hidden />
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Kolon başına 1 birim yatırırsan ({s.columns} birim):</p>
          <table className="w-full text-sm tabular">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-1 text-left font-normal">Tutan maç</th>
                <th className="text-right font-normal">Olasılık</th>
                <th className="text-right font-normal">Dönüş (yatırımın katı)</th>
              </tr>
            </thead>
            <tbody>
              {[...s.table].reverse().map((r) => (
                <tr key={r.correct} className="border-b last:border-0">
                  <td className="py-1">
                    {r.correct}/{s.legs.length}
                  </td>
                  <td className="text-right">{pct(r.probability, 1)}</td>
                  <td className={cn("text-right font-medium", r.return_max >= 1 ? "text-win" : r.return_max > 0 ? "text-warn" : "text-muted-foreground")}>
                    {r.return_max === 0
                      ? "0"
                      : r.return_min === r.return_max
                        ? `×${r.return_max.toFixed(2)}`
                        : `×${r.return_min.toFixed(2)}–${r.return_max.toFixed(2)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <Mini label="Bir şey döner" value={pct(s.p_any_return)} />
          <Mini label="Kâra geçer" value={pct(s.p_profit)} />
          <Mini
            label="Beklenen dönüş"
            value={`%${(s.expected_return * 100).toFixed(0)}`}
            className={s.expected_return >= 1 ? "text-win" : "text-loss"}
          />
        </div>

        <button
          onClick={() => setOpen((o) => !o)}
          className="mt-auto flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          aria-expanded={open}
        >
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
          Açıklama
        </button>
        {open && (
          <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
            {s.rationale.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function Mini({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="rounded-md border px-2 py-1.5">
      <p className={cn("text-base font-semibold tabular", className)}>{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}
