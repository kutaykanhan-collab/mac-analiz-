"use client";

import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import type { OddsPoint } from "@/lib/types";

const COLORS = ["hsl(var(--primary))", "hsl(var(--muted-foreground))", "#38bdf8", "#f59e0b", "#a78bfa"];

/** Oran hareketi (1X2 ve 2.5 Alt/Üst). Tek çekim varsa grafik yerine not gösterilir. */
export function OddsHistory({ points }: { points: OddsPoint[] }) {
  const keyOf = (p: OddsPoint) => `${p.market === "OU" ? `${p.line} ${p.selection}` : p.selection}`;
  const wanted = points.filter((p) => p.market === "1X2" || (p.market === "OU" && p.line === 2.5) || p.market === "ML");
  const times = [...new Set(wanted.map((p) => p.captured_at))].sort();
  if (times.length < 2) return <p className="text-sm text-muted-foreground">Oran geçmişi için en az iki çekim gerekir.</p>;
  const keys = [...new Set(wanted.map(keyOf))];
  const data = times.map((t) => {
    const row: Record<string, number | string> = {
      t: new Date(t).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" }),
    };
    for (const p of wanted.filter((x) => x.captured_at === t)) row[keyOf(p)] = p.price;
    return row;
  });
  return (
    <div className="h-48">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: -20 }}>
          <XAxis dataKey="t" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} domain={["auto", "auto"]} />
          <Tooltip contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontSize: 12 }} />
          {keys.map((k, i) => (
            <Line key={k} type="stepAfter" dataKey={k} stroke={COLORS[i % COLORS.length]} dot={false} strokeWidth={2} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
