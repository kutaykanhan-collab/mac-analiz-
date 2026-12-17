"use client";

import { ChevronDown, Info } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { OutcomeIcon } from "@/components/badges";
import { Strength } from "@/components/strength";
import { familyOf, RISK_UI } from "@/lib/coupon-ui";
import { matchHref } from "@/lib/data";
import type { CouponOut, LegOut } from "@/lib/types";
import { cn, odds, pct, signedPct, time } from "@/lib/utils";

const STATUS: Record<string, { text: string; cls: string }> = {
  won: { text: "Tuttu", cls: "bg-safe text-white" },
  lost: { text: "Yattı", cls: "bg-high text-white" },
  void: { text: "İade", cls: "bg-muted text-muted-foreground" },
};

/** Kupon fişi: solda risk şeridi, seçimler, delikli ayraç, altta büyük rakamlarla oran / olasılık / değer. */
export function CouponCard({ c, showDay = false }: { c: CouponOut; showDay?: boolean }) {
  const [open, setOpen] = useState(false);
  const risk = RISK_UI[c.risk] ?? RISK_UI.medium;
  const matches = new Set(c.legs.map((l) => l.match_id)).size;
  const single = c.kind === "tekli";
  const st = STATUS[c.status];

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-border/70 bg-card shadow-soft transition-[box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift">
      <span className={cn("absolute inset-y-0 left-0 w-1.5", risk.stripe)} aria-hidden />

      <header className="flex items-start justify-between gap-3 py-4 pl-6 pr-4">
        <div className="min-w-0">
          <h3 className="truncate text-[17px] font-bold leading-tight">{c.name}</h3>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {showDay && <span>{c.day}, </span>}
            {c.legs.length} seçim{matches < c.legs.length ? `, ${matches} maç` : ""}
          </p>
          {c.strength !== null && c.strength !== undefined && <Strength value={c.strength} className="mt-2" />}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", risk.soft, risk.text)}>{risk.label}</span>
          {st && <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", st.cls)}>{st.text}</span>}
        </div>
      </header>

      <ul className="space-y-1 px-3 pb-3">
        {c.legs.map((l, i) => {
          const sameAsPrev = i > 0 && c.legs[i - 1]?.match_id === l.match_id;
          return <LegRow key={l.id} l={l} showTeams={!sameAsPrev} />;
        })}
      </ul>

      <div className="perforation" aria-hidden />

      <div className={cn("grid gap-2 px-5 py-4 text-center", single ? "grid-cols-2" : "grid-cols-3")}>
        <Figure label={single ? "Oran" : "Toplam oran"} value={odds(c.total_odds)} big estimated={c.odds_estimated} />
        <Figure label="Tutma ihtimali" value={pct(c.p_hit, c.p_hit < 0.1 ? 1 : 0)} big />
        {!single && (
          <Figure
            label="Beklenen değer"
            value={signedPct(c.expected_value, 0)}
            className={c.expected_value > 0 ? "text-safe" : "text-high"}
          />
        )}
      </div>

      <footer className="mt-auto space-y-2 border-t border-border/60 bg-muted/40 px-5 py-3 text-[13px]">
        <p className="text-muted-foreground">
          {c.odds_estimated
            ? "Oranlardan biri tahmini: oynamadan önce gerçek oranı kontrol et."
            : c.stake_pct > 0
              ? `Önerilen miktar: bankanın %${(c.stake_pct * 100).toFixed(1)}'i (çeyrek Kelly).`
              : "Önerilen miktar: sıfır. Model bu kuponda iddaa marjını aşan bir avantaj görmüyor."}
        </p>
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-1.5 font-medium text-primary"
          aria-expanded={open}
        >
          <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
          {open ? "Gerekçeyi gizle" : "Neden bu kupon?"}
        </button>
        {open && (
          <ul className="space-y-1.5 pb-1 text-muted-foreground">
            {c.rationale.map((r, i) => (
              <li key={i} className="leading-relaxed">
                {r}
              </li>
            ))}
          </ul>
        )}
      </footer>
    </article>
  );
}

function LegRow({ l, showTeams }: { l: LegOut; showTeams: boolean }) {
  const fam = familyOf(l.market, l.family);
  const Icon = fam.icon;
  const settled = l.outcome !== "pending";
  return (
    <li className="rounded-lg px-3 py-2.5 transition-colors hover:bg-muted/60">
      {showTeams && (
        <div className="mb-1.5 flex items-center justify-between gap-2 text-[13px] text-muted-foreground">
          <Link href={matchHref(l.match_id)} className="min-w-0 truncate font-semibold text-foreground hover:underline">
            {l.home} – {l.away}
          </Link>
          <span className="shrink-0 tabular">{time(l.kickoff)}</span>
        </div>
      )}
      <div className="flex items-center gap-3">
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", fam.tint)} title={fam.label}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold">{l.label}</p>
          <div className="mt-0.5 flex items-center gap-2">
            {l.strength ? <Strength value={l.strength} showLabel={false} /> : null}
            <span className="text-xs text-muted-foreground tabular">{pct(l.p)} olasılık</span>
          </div>
        </div>
        <div className="flex items-center gap-2 text-right">
          {settled && <OutcomeIcon outcome={l.outcome} />}
          <span className={cn("text-lg font-bold tabular", l.odds_estimated && "text-mid")}>
            {odds(l.odds)}
            {l.odds_estimated && <sup className="ml-0.5 text-[10px]">≈</sup>}
          </span>
        </div>
      </div>
      {l.reasons && l.reasons.length > 0 && (
        <p className="mt-1.5 flex gap-1.5 pl-11 text-[12.5px] leading-snug text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <span>{l.reasons[0]}</span>
        </p>
      )}
    </li>
  );
}

function Figure({ label, value, big, className, estimated }: { label: string; value: string; big?: boolean; className?: string; estimated?: boolean }) {
  return (
    <div>
      <p className={cn("font-extrabold tabular leading-none tracking-tight", big ? "text-[26px]" : "text-[22px] pt-1", className)}>
        {value}
        {estimated && <sup className="ml-0.5 text-xs font-bold text-mid">≈</sup>}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground">{label}</p>
    </div>
  );
}
