"use client";

import { Bar, BarChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { STAT_LABEL } from "@/lib/labels";
import type { Distribution } from "@/lib/types";

/** Korner / kart / şut toplamının olasılık dağılımı; %60 aralığı vurgulanır. */
export function DistributionChart({ d }: { d: Distribution }) {
  const data = d.pmf_total.map((p, k) => ({ k, p: +(p * 100).toFixed(1) }));
  const [lo, hi] = d.interval_60;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between text-sm">
        <span className="font-medium">{STAT_LABEL[d.stat] ?? d.stat}</span>
        <span className="tabular text-muted-foreground">
          beklenen {d.exp_total.toFixed(1)} ({d.exp_home.toFixed(1)} + {d.exp_away.toFixed(1)}) · %60 aralık {lo}–{hi}
        </span>
      </div>
      <div className="h-32">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -28 }}>
            <ReferenceArea x1={lo} x2={hi} fill="hsl(var(--primary))" fillOpacity={0.08} />
            <XAxis dataKey="k" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} interval="preserveStartEnd" />
            <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} unit="%" />
            <Tooltip
              cursor={{ fill: "hsl(var(--accent))" }}
              contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontSize: 12 }}
              formatter={(v) => [`%${String(v)}`, "Olasılık"]}
              labelFormatter={(k) => `Toplam ${k}`}
            />
            <Bar dataKey="p" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
