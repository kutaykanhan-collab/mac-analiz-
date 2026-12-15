"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ComposedChart, Tooltip, XAxis, YAxis } from "recharts";

import type { CalibrationBucket, StrategyPerf } from "@/lib/types";

const tip = { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", fontSize: 12 };
const tick = { fontSize: 11, fill: "hsl(var(--muted-foreground))" };

/** Gerçekleşen ve beklenen tutma oranı, strateji bazında. */
export function HitRateChart({ rows }: { rows: StrategyPerf[] }) {
  const data = rows
    .filter((r) => r.settled > 0)
    .map((r) => ({ name: r.name, gercek: +((r.hit_rate ?? 0) * 100).toFixed(1), beklenen: +((r.expected_hit_rate ?? 0) * 100).toFixed(1) }));
  if (!data.length) return <p className="text-sm text-muted-foreground">Henüz sonuçlanmış kupon yok.</p>;
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis dataKey="name" tick={tick} interval={0} angle={-15} textAnchor="end" height={50} />
          <YAxis tick={tick} unit="%" />
          <Tooltip contentStyle={tip} cursor={{ fill: "hsl(var(--accent))" }} />
          <Bar dataKey="beklenen" name="Model beklentisi" fill="hsl(var(--muted-foreground))" radius={[3, 3, 0, 0]} />
          <Bar dataKey="gercek" name="Gerçekleşen" fill="hsl(var(--primary))" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Kalibrasyon: tahmin edilen olasılık ile gerçekleşen oran; ideal çizgi y = x. */
export function CalibrationChart({ rows }: { rows: CalibrationBucket[] }) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">Sonuçlanmış tahmin yok.</p>;
  const data = rows.map((r) => ({ x: +(r.predicted * 100).toFixed(1), y: +(r.observed * 100).toFixed(1), n: r.n }));
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis type="number" dataKey="x" domain={[0, 100]} tick={tick} unit="%" name="Tahmin" />
          <YAxis type="number" domain={[0, 100]} tick={tick} unit="%" name="Gerçekleşen" />
          <ReferenceLine segment={[{ x: 0, y: 0 }, { x: 100, y: 100 }]} stroke="hsl(var(--muted-foreground))" strokeDasharray="4 4" />
          <Tooltip contentStyle={tip} formatter={(v, name) => [`%${String(v)}`, name === "y" ? "Gerçekleşen" : String(name)]} />
          <Line type="monotone" dataKey="y" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
          <Scatter dataKey="y" fill="hsl(var(--primary))" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Strateji bazında sabit stake ROI. */
export function RoiChart({ rows }: { rows: StrategyPerf[] }) {
  const data = rows.filter((r) => r.roi_flat !== null).map((r) => ({ name: r.name, roi: +((r.roi_flat ?? 0) * 100).toFixed(1) }));
  if (!data.length) return null;
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis dataKey="name" tick={tick} />
          <YAxis tick={tick} unit="%" />
          <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" />
          <Tooltip contentStyle={tip} />
          <Line dataKey="roi" name="ROI" stroke="hsl(var(--primary))" strokeWidth={2} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
