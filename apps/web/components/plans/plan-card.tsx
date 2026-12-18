"use client";

import { CheckCircle2, Clock3, Radio, XCircle } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { AddToSlip } from "@/components/slip-button";
import { Strength } from "@/components/strength";
import { familyOf } from "@/lib/coupon-ui";
import { matchHref } from "@/lib/data";
import { legWins, liveLegProbability } from "@/lib/live/leg";
import { fetchMackolik, type LiveMatch } from "@/lib/live/sources";
import type { DayPlan, PlanStep } from "@/lib/types";
import { cn, odds, pct, time } from "@/lib/utils";

export const PLAN_UI: Record<string, { stripe: string; chip: string }> = {
  rolling: { stripe: "bg-primary", chip: "bg-primary/10 text-primary" },
  piramit: { stripe: "bg-cyan", chip: "bg-cyan/10 text-cyan" },
  paroli: { stripe: "bg-mid", chip: "bg-mid/10 text-mid" },
};

const CONF_UI: Record<string, string> = {
  yuksek: "bg-safe/15 text-safe",
  orta: "bg-mid/15 text-mid",
  dusuk: "bg-high/15 text-high",
};

const tl = (x: number) => `${x.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} ₺`;

/** Planlardaki maçları canlı takip eder (Maçkolik, dakikada bir). */
export function useLivePlans(plans: DayPlan[]) {
  const [live, setLive] = useState<Map<string, LiveMatch>>(new Map());
  const ids = new Set(plans.flatMap((p) => p.steps.map((s) => s.match_id)));
  const active = plans.some((p) =>
    p.steps.some((s) => {
      const k = new Date(s.kickoff).getTime();
      const now = Date.now();
      return s.outcome === "pending" && k - 5 * 60_000 < now && now < k + 150 * 60_000;
    }),
  );
  const refresh = useCallback(async () => {
    try {
      const all = await fetchMackolik(undefined, true);
      setLive(new Map(all.filter((m) => ids.has(m.id)).map((m) => [m.id, m])));
    } catch {
      /* canlı veri alınamazsa sessizce geç */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plans]);
  useEffect(() => {
    if (!active) return;
    refresh();
    const t = setInterval(refresh, 60_000);
    return () => clearInterval(t);
  }, [active, refresh]);
  return live;
}

function stepState(s: PlanStep, m: LiveMatch | undefined) {
  if (s.outcome !== "pending") return { kind: s.outcome } as const;
  if (!m) return { kind: new Date(s.kickoff).getTime() < Date.now() ? "waiting" : "upcoming" } as const;
  const probs = s.legs.map((l) => liveLegProbability(l, m, s.exp));
  const known = probs.every((x) => x !== null);
  const p = known ? probs.reduce((a, b) => (a ?? 1) * (b ?? 1), 1) : null;
  if (m.status === "FT" && known) {
    const won = s.legs.every((l) => legWins(l, m.gh, m.ga));
    return { kind: won ? "won" : "lost", m } as const;
  }
  return { kind: "live", m, p } as const;
}

function StepRow({ s, plan, live, onTable }: { s: PlanStep; plan: DayPlan; live: LiveMatch | undefined; onTable: number }) {
  const st = stepState(s, live);
  const icon =
    st.kind === "won" ? (
      <CheckCircle2 className="h-5 w-5 text-win" />
    ) : st.kind === "lost" ? (
      <XCircle className="h-5 w-5 text-loss" />
    ) : st.kind === "live" ? (
      <Radio className="h-5 w-5 animate-pulse text-loss" />
    ) : (
      <Clock3 className="h-5 w-5 text-muted-foreground" />
    );
  return (
    <li className="relative pl-9">
      <span className="absolute left-0 top-3">{icon}</span>
      <div
        className={cn(
          "rounded-2xl border bg-background/70 p-3",
          st.kind === "live" && "border-loss/40",
          st.kind === "won" && "border-win/40",
          st.kind === "lost" && "border-loss/40 opacity-75",
        )}
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-muted-foreground">
              {s.step}. adım · {time(s.kickoff)} · {s.competition}
            </div>
            <Link href={matchHref(s.match_id)} className="block truncate text-[15px] font-bold hover:underline">
              {s.home} – {s.away}
            </Link>
          </div>
          <div className="text-right">
            <div className="text-xl font-extrabold leading-none tabular">{odds(s.odds)}</div>
            <div className="mt-1 text-[11px] text-muted-foreground">%{Math.round(s.p * 100)}</div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {s.legs.map((l) => {
            const F = familyOf(l.market, l.family);
            return (
              <span key={l.label} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold", F.tint)}>
                <F.icon className="h-3.5 w-3.5" />
                {l.label}
                {l.odds_estimated && <span className="font-normal opacity-70">(tahmini oran)</span>}
                {st.kind === "upcoming" && (
                  <AddToSlip
                    compact
                    className="ml-1 h-5 w-5"
                    leg={{
                      match_id: l.match_id,
                      home: l.home,
                      away: l.away,
                      kickoff: l.kickoff,
                      market: l.market,
                      selection: l.selection,
                      line: l.line,
                      label: l.label,
                      odds: l.odds,
                      odds_estimated: l.odds_estimated,
                      p: l.p,
                      family: l.family,
                    }}
                  />
                )}
              </span>
            );
          })}
        </div>
        {st.kind === "live" && (
          <div className="mt-2 flex items-center justify-between rounded-xl bg-loss/5 px-3 py-2 text-sm">
            <span className="font-bold tabular">
              {st.m.minuteLabel} · {st.m.gh}-{st.m.ga}
            </span>
            {st.p !== null ? (
              <span className={cn("font-semibold", st.p >= 0.5 ? "text-win" : "text-loss")}>Tutma ihtimali şu an {pct(st.p, 0)}</span>
            ) : (
              <span className="text-xs text-muted-foreground">Bu market için canlı hesap yok</span>
            )}
          </div>
        )}
        {(st.kind === "won" || st.kind === "lost") && "m" in st && st.m && (
          <div className="mt-2 text-xs text-muted-foreground">Bitti: {st.m.gh}-{st.m.ga}</div>
        )}
        {st.kind === "upcoming" && s.legs[0]?.reasons.length ? (
          <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
            {s.legs.flatMap((l) => l.reasons.slice(0, s.legs.length > 1 ? 1 : 2)).map((r) => (
              <li key={r}>✓ {r}</li>
            ))}
          </ul>
        ) : null}
        <div className="mt-2 flex items-center justify-between border-t pt-2 text-xs">
          <Strength value={s.strength} />
          <span className="text-muted-foreground">
            100 ₺ ile başlarsan tutarsa: <b className="text-foreground">{tl(onTable)}</b>
            {plan.bank_frac > 0 && " masada"}
          </span>
        </div>
      </div>
    </li>
  );
}

export function PlanCard({ plan, live }: { plan: DayPlan; live: Map<string, LiveMatch> }) {
  const ui = PLAN_UI[plan.key] ?? PLAN_UI.rolling!;
  const won = plan.steps.filter((s) => s.outcome === "won").length;
  return (
    <article className="overflow-hidden rounded-3xl border bg-card shadow-soft">
      <div className={cn("h-1.5", ui.stripe)} />
      <div className="space-y-4 p-4 sm:p-5">
        <header className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-extrabold tracking-tight">{plan.name}</h2>
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", CONF_UI[plan.confidence])}>{plan.confidence_label}</span>
            {plan.status !== "pending" && (
              <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", plan.status === "won" ? "bg-win/15 text-win" : "bg-loss/10 text-loss")}>
                {plan.status === "won" ? "Tamamlandı" : `${won}. adımdan sonra koptu`}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{plan.description}</p>
        </header>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-muted/60 px-2 py-2.5">
            <div className="text-[11px] text-muted-foreground">Toplam oran</div>
            <div className="text-2xl font-extrabold tabular">{odds(plan.total_odds)}</div>
          </div>
          <div className="rounded-2xl bg-muted/60 px-2 py-2.5">
            <div className="text-[11px] text-muted-foreground">Hepsi tutar</div>
            <div className="text-2xl font-extrabold tabular">{pct(plan.p_complete, 0)}</div>
          </div>
          <div className="rounded-2xl bg-muted/60 px-2 py-2.5">
            <div className="text-[11px] text-muted-foreground">100 ₺ →</div>
            <div className="text-2xl font-extrabold tabular">{tl(plan.max_return)}</div>
          </div>
        </div>
        {plan.bank_frac > 0 && (
          <p className="rounded-xl bg-cyan/10 p-3 text-xs leading-relaxed text-cyan">
            Zincir koparsa bile kasaya ayrılan kâr kalır: kâra geçme ihtimali {pct(plan.p_profit, 0)}.
          </p>
        )}
        <ol className="space-y-3">
          {plan.steps.map((s, i) => (
            <StepRow key={s.step} s={s} plan={plan} live={live.get(s.match_id)} onTable={plan.ladder[i]?.on_table ?? 0} />
          ))}
        </ol>
        <details className="rounded-2xl bg-muted/40 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Nasıl oynanır?</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
            {plan.rules.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ol>
        </details>
      </div>
    </article>
  );
}
