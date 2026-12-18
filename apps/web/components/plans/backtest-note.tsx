"use client";

import { useEffect, useState } from "react";

import { BASE } from "@/lib/data";

interface Row {
  key: string;
  name: string;
  n: number;
  completed: number;
  expected_completed: number;
  roi: number | null;
  step_hit: number | null;
  step_expected: number | null;
}

/** Planların geçmiş bültenlerle geri test sonucu (docs/PLANS_BACKTEST.md). */
export function BacktestNote() {
  const [d, setD] = useState<{ period: string; rows: Row[] } | null>(null);
  useEffect(() => {
    fetch(`${BASE}/backtest/plans.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then(setD)
      .catch(() => undefined);
  }, []);
  if (!d) return null;
  return (
    <section className="rounded-3xl border bg-card p-4 shadow-soft">
      <h2 className="text-lg font-bold">Geri test</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">
        Planlar {d.period} arasındaki bültenlerde, gerçek iddaa oranlarıyla oynansaydı:
      </p>
      <table className="mt-3 w-full text-sm tabular">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="py-2 text-left font-normal">Plan</th>
            <th className="text-right font-normal">Tamamlanan</th>
            <th className="text-right font-normal">Adım isabeti</th>
            <th className="text-right font-normal">ROI</th>
          </tr>
        </thead>
        <tbody>
          {d.rows.map((r) => (
            <tr key={r.key} className="border-b last:border-0">
              <td className="py-2 font-semibold">{r.name}</td>
              <td className="text-right">
                {r.completed}/{r.n} <span className="text-xs text-muted-foreground">(beklenen {r.expected_completed})</span>
              </td>
              <td className="text-right">
                %{Math.round((r.step_hit ?? 0) * 100)}{" "}
                <span className="text-xs text-muted-foreground">(%{Math.round((r.step_expected ?? 0) * 100)})</span>
              </td>
              <td className={(r.roi ?? 0) >= 0 ? "text-right font-semibold text-win" : "text-right font-semibold text-loss"}>
                {r.roi === null ? "–" : `${r.roi >= 0 ? "+" : ""}${Math.round(r.roi * 100)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
        Adımlar modelin beklediğinden biraz daha sık tuttu. Örneklem küçük ve iddaa marjı yüksek; uzun vadeli kâr garantisi
        yoktur.
      </p>
    </section>
  );
}
