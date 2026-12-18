import { Check, Minus } from "lucide-react";

import { AddToSlip } from "@/components/slip-button";
import { Strength } from "@/components/strength";
import { familyOf } from "@/lib/coupon-ui";
import type { SlipLeg } from "@/lib/slip";
import type { MatchSummary, Recommendation } from "@/lib/types";
import { cn, odds, pct } from "@/lib/utils";

export const recLeg = (r: Recommendation, m: MatchSummary): SlipLeg => ({
  match_id: String(m.id),
  home: m.home.name,
  away: m.away.name,
  kickoff: m.kickoff,
  market: r.market,
  selection: r.selection,
  line: r.line,
  label: r.label,
  odds: r.odds,
  odds_estimated: r.odds_estimated,
  p: r.p,
  family: r.family,
});

/** Bu maç için en mantıklı seçenek: büyük kart, gerekçeler maddeler halinde. */
export function RecommendationHero({ r, m }: { r: Recommendation; m: MatchSummary }) {
  const fam = familyOf(r.market, r.family);
  const Icon = fam.icon;
  return (
    <section className="relative overflow-hidden rounded-xl border border-primary/25 bg-card shadow-lift">
      <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-cyan to-safe" aria-hidden />
      <div className="space-y-4 p-5 sm:p-6">
        <p className="text-sm font-semibold text-primary">Bu maç için en mantıklı seçenek</p>
        <div className="flex items-start gap-4">
          <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-xl", fam.tint)}>
            <Icon className="h-6 w-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[22px] font-extrabold leading-tight tracking-tight">{r.label}</h2>
            <Strength value={r.strength} className="mt-2" />
          </div>
          <div className="shrink-0 text-right">
            <p className={cn("text-[32px] font-extrabold leading-none tabular", r.odds_estimated && "text-mid")}>
              {odds(r.odds)}
              {r.odds_estimated && <sup className="text-sm">≈</sup>}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">tutma ihtimali {pct(r.p)}</p>
          </div>
        </div>
        <ul className="space-y-2">
          {r.reasons.map((x) => (
            <li key={x} className="flex gap-2.5 text-[15px] leading-snug">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-safe" aria-hidden />
              <span>{x}</span>
            </li>
          ))}
          {r.against.map((x) => (
            <li key={x} className="flex gap-2.5 text-[14px] leading-snug text-muted-foreground">
              <Minus className="mt-0.5 h-4 w-4 shrink-0 text-high" aria-hidden />
              <span>{x}</span>
            </li>
          ))}
        </ul>
        <AddToSlip leg={recLeg(r, m)} />
        {r.odds_estimated && (
          <p className="text-xs text-muted-foreground">
            Bu marketin iddaa oranı bültende yok; gösterilen oran tahmini. Bulduğun oran {r.fair_odds.toFixed(2)}&apos;in altındaysa değer
            yok demektir.
          </p>
        )}
      </div>
    </section>
  );
}

export function RecommendationSmall({ r, m }: { r: Recommendation; m: MatchSummary }) {
  const fam = familyOf(r.market, r.family);
  const Icon = fam.icon;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-card p-4 shadow-soft">
      <div className="flex items-center gap-3">
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", fam.tint)}>
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
        <p className="min-w-0 flex-1 text-[15px] font-bold leading-snug">{r.label}</p>
        <p className={cn("text-xl font-extrabold tabular", r.odds_estimated && "text-mid")}>
          {odds(r.odds)}
          {r.odds_estimated && <sup className="text-[10px]">≈</sup>}
        </p>
      </div>
      <div className="flex items-center justify-between">
        <Strength value={r.strength} />
        <AddToSlip leg={recLeg(r, m)} compact />
      </div>
      {r.reasons[0] && <p className="text-[13px] leading-snug text-muted-foreground">{r.reasons[0]}</p>}
    </div>
  );
}
