"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import Loading from "@/app/loading";
import { PageShell } from "@/components/page-shell";
import { loadLeagues, teamHref, useLoad } from "@/lib/data";
import type { LeagueTrend } from "@/lib/types";
import { cn } from "@/lib/utils";

const P = (x: number | null) => (x === null ? "–" : `%${x}`);

function Bar({ parts }: { parts: { v: number | null; cls: string; label: string }[] }) {
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full">
        {parts.map((p) => (
          <div key={p.label} className={p.cls} style={{ width: `${p.v ?? 0}%` }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        {parts.map((p) => (
          <span key={p.label}>
            {p.label} {P(p.v)}
          </span>
        ))}
      </div>
    </div>
  );
}

function LeagueCard({ l, open, onToggle }: { l: LeagueTrend; open: boolean; onToggle: () => void }) {
  return (
    <article className="rounded-3xl border bg-card p-4 shadow-soft">
      <button type="button" onClick={onToggle} className="w-full text-left">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate font-bold">{l.name}</h2>
            <p className="text-xs text-muted-foreground">
              Bugün {l.today} maç · son {l.n} maçın verisi
            </p>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-xl font-extrabold tabular">{l.avg_goals.toFixed(2)}</div>
            <div className="text-[11px] text-muted-foreground">gol/maç</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
          {[
            ["1.5 Üst", l.over15],
            ["2.5 Üst", l.over25],
            ["3.5 Üst", l.over35],
            ["KG Var", l.btts],
          ].map(([k, v]) => (
            <div key={k as string} className="rounded-xl bg-muted/60 py-2">
              <div className="text-muted-foreground">{k}</div>
              <div className="text-base font-extrabold tabular">{P(v as number | null)}</div>
            </div>
          ))}
        </div>
        <div className="mt-3">
          <Bar
            parts={[
              { v: l.home_win, cls: "bg-primary", label: "Ev" },
              { v: l.draw, cls: "bg-muted-foreground/50", label: "X" },
              { v: l.away_win, cls: "bg-cyan", label: "Dep" },
            ]}
          />
        </div>
      </button>
      {open && l.table.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <p className="mb-1 text-[11px] text-muted-foreground">Puan durumu (son 5 ayın sonuçlarından hesaplandı)</p>
          <table className="w-full text-xs tabular">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="py-1.5 text-left font-normal">#</th>
                <th className="text-left font-normal">Takım</th>
                <th className="text-right font-normal">O</th>
                <th className="text-right font-normal">G-B-M</th>
                <th className="text-right font-normal">Av</th>
                <th className="text-right font-normal">P</th>
              </tr>
            </thead>
            <tbody>
              {l.table.map((r, i) => (
                <tr key={r.id} className="border-b last:border-0">
                  <td className="py-1.5 text-muted-foreground">{i + 1}</td>
                  <td className="max-w-[150px] truncate font-semibold">
                    <Link href={teamHref(r.id)} className="hover:underline">
                      {r.name}
                    </Link>
                  </td>
                  <td className="text-right">{r.p}</td>
                  <td className="text-right">
                    {r.w}-{r.d}-{r.l}
                  </td>
                  <td className="text-right">{r.gf - r.ga > 0 ? `+${r.gf - r.ga}` : r.gf - r.ga}</td>
                  <td className="text-right font-bold">{r.pts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </article>
  );
}

function Leagues() {
  const sel = useSearchParams().get("lig");
  const res = useLoad(() => loadLeagues(), []);
  const [open, setOpen] = useState<string | null>(sel);
  const [sort, setSort] = useState<"today" | "goals" | "btts">("today");
  if (res.loading) return <Loading />;
  const list = [...(res.data?.leagues ?? [])];
  if (sort === "goals") list.sort((a, b) => b.avg_goals - a.avg_goals);
  if (sort === "btts") list.sort((a, b) => (b.btts ?? 0) - (a.btts ?? 0));
  if (sel) list.sort((a, b) => (a.key === sel ? -1 : b.key === sel ? 1 : 0));
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Lig eğilimleri</h1>
        <p className="text-sm text-muted-foreground">Bugün maçı olan ligler. Karta dokun, puan durumu açılsın.</p>
      </div>
      <div className="flex gap-1 rounded-full bg-muted p-1 text-sm font-semibold">
        {(
          [
            ["today", "Bugün"],
            ["goals", "En gollü"],
            ["btts", "En çok KG"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSort(k)}
            className={cn("flex-1 rounded-full px-3 py-1.5", sort === k ? "bg-card shadow-soft" : "text-muted-foreground")}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {list.map((l) => (
          <LeagueCard key={l.key} l={l} open={open === l.key} onToggle={() => setOpen(open === l.key ? null : l.key)} />
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <PageShell>
      <Leagues />
    </PageShell>
  );
}
