"use client";

import { Radio } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { BASE, loadDay, loadMeta, matchHref } from "@/lib/data";
import { compute, DEFAULT_SET, type Opportunity, opportunities, type ParamSet } from "@/lib/live/opportunities";
import { fetchMackolik } from "@/lib/live/sources";
import type { DayPlan, MatchSummary } from "@/lib/types";
import { pct, todayIso } from "@/lib/utils";

/**
 * Canlıdan ekleme: şu an oynanan ve maç öncesi analizi olan maçlardan, oynamaya değer orana
 * denk gelen (%60–77) seçenekler. Zincirde boşluk varsa ya da zincir koptuysa küçük bir canlı adım olarak kullanılır.
 */
export function LiveAdd({ plans }: { plans: DayPlan[] }) {
  const [P, setP] = useState<ParamSet>(DEFAULT_SET);
  const [pre, setPre] = useState<Map<string, MatchSummary>>(new Map());
  const [ops, setOps] = useState<Opportunity[]>([]);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    fetch(`${BASE}/live/params.json`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: ParamSet | null) => j && setP(j))
      .catch(() => undefined);
    (async () => {
      const meta = await loadMeta().catch(() => null);
      const data = await loadDay(meta?.today ?? todayIso()).catch(() => null);
      setPre(new Map((data?.matches ?? []).map((m) => [String(m.id), m])));
    })();
  }, []);

  const refresh = useCallback(async () => {
    if (!pre.size) return;
    try {
      const live = await fetchMackolik();
      const planned = new Set(plans.flatMap((p) => p.steps.map((s) => s.match_id)));
      const rows = live.filter((m) => pre.has(m.id) && !planned.has(m.id)).map((m) => compute(m, pre.get(m.id), P));
      setOps(opportunities(rows).slice(0, 4));
    } catch {
      setOps([]);
    }
    setChecked(true);
  }, [pre, P, plans]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 60_000);
    return () => clearInterval(t);
  }, [refresh]);

  const broken = plans.filter((p) => p.steps.some((s) => s.outcome === "lost"));
  if (!checked) return null;
  return (
    <section className="rounded-3xl border bg-card p-4 shadow-soft">
      <div className="flex items-center gap-2">
        <Radio className="h-5 w-5 text-loss" />
        <h2 className="text-lg font-bold">Canlıdan ekle</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {broken.length
          ? `${broken.map((p) => p.short).join(", ")} bugün koptu. Kalan gün için canlı maçlardan kısa bir zincir kurabilirsin.`
          : "Zincirde iki adım arasında uzun boşluk varsa, şu an oynanan maçlardan bir ara adım eklenebilir."}{" "}
        Canlı oran, yazan adil oranın en az %5 üstündeyse oynamaya değer.
      </p>
      {ops.length === 0 ? (
        <p className="mt-3 rounded-2xl bg-muted/60 p-3 text-sm text-muted-foreground">
          Şu an analizi olan canlı maçlarda uygun seçenek yok. Sayfa dakikada bir yenileniyor.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {ops.map((o) => (
            <li key={o.row.m.id} className="rounded-2xl border bg-background/70 p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-muted-foreground">
                    {o.row.m.minuteLabel} · {o.row.m.gh}-{o.row.m.ga} · {o.row.m.competition}
                  </div>
                  <Link href={matchHref(o.row.m.id)} className="block truncate font-bold hover:underline">
                    {o.row.m.home} – {o.row.m.away}
                  </Link>
                  <div className="text-sm font-semibold text-primary">{o.label}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[11px] text-muted-foreground">en az</div>
                  <div className="text-xl font-extrabold tabular">{(o.fair * 1.05).toFixed(2)}</div>
                  <div className="text-[11px] text-muted-foreground">ihtimal {pct(o.p, 0)}</div>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
