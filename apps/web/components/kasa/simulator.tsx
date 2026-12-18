"use client";

import { useMemo, useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { drawdownProbability, kellyFraction, PROGRESSIONS, simulate, STAKINGS } from "@/lib/staking";
import { cn, pct } from "@/lib/utils";

const tl = (x: number) => `${x.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} ₺`;
const COLORS = ["#64748b", "#0ea5e9", "#16a34a", "#f59e0b", "#e11d48", "#7c3aed", "#0891b2", "#be185d", "#4d7c0f", "#ea580c", "#475569", "#9333ea"];

export function Field({ label, value, onChange, step, min, max, hint }: { label: string; value: number; onChange: (v: number) => void; step: number; min: number; max: number; hint?: string }) {
  return (
    <label className="block">
      <span className="text-xs text-muted-foreground">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        value={value}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          const v = parseFloat(e.target.value.replace(",", "."));
          if (!Number.isNaN(v)) onChange(Math.min(max, Math.max(min, v)));
        }}
        className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-base font-semibold tabular"
      />
      {hint && <span className="mt-0.5 block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

function Paths({ series, start }: { series: { key: string; path: number[]; color: string }[]; start: number }) {
  const W = 320;
  const H = 140;
  const all = series.flatMap((s) => s.path).concat(start);
  const lo = Math.log(Math.max(1, Math.min(...all)));
  const hi = Math.log(Math.max(...all) * 1.05);
  const y = (v: number) => H - ((Math.log(Math.max(1, v)) - lo) / Math.max(1e-9, hi - lo)) * (H - 8) - 4;
  const x = (i: number, n: number) => (i / (n - 1)) * W;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-36 w-full" role="img" aria-label="Medyan kasa yolları">
      <line x1={0} x2={W} y1={y(start)} y2={y(start)} stroke="currentColor" strokeOpacity={0.25} strokeDasharray="4 4" />
      {series.map((s) => {
        const pts = [start, ...s.path];
        return (
          <polyline
            key={s.key}
            fill="none"
            stroke={s.color}
            strokeWidth={2}
            strokeLinejoin="round"
            points={pts.map((v, i) => `${x(i, pts.length).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}
          />
        );
      })}
    </svg>
  );
}

export function StakingSimulator() {
  const [bank, setBank] = useState(1000);
  const [odds, setOdds] = useState(1.9);
  const [p, setP] = useState(56);
  const [trueP, setTrueP] = useState(56);
  const [bets, setBets] = useState(300);
  const [group, setGroup] = useState<"oransal" | "progresyon">("oransal");
  const list = group === "oransal" ? STAKINGS : [STAKINGS[0]!, ...PROGRESSIONS];
  const results = useMemo(
    () => list.map((s) => ({ s, r: simulate(s, { p: p / 100, odds, bets, bank, trueP: trueP / 100, paths: 1500 }) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bank, odds, p, trueP, bets, group],
  );
  const worst = [...results].sort((a, b) => b.r.pRuin - a.r.pRuin)[0];
  const safest = [...results].sort((a, b) => a.r.pHalf - b.r.pHalf || b.r.median - a.r.median)[0];
  const kf = kellyFraction(p / 100, odds);
  const edge = (trueP / 100) * odds - 1;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Kasa simülatörü</CardTitle>
        <CardDescription>
          Aynı bahis serisini farklı stake yöntemleriyle 1.500 kez oynatır. Sonuçlar ortanca (tipik) kasa ve risklerdir.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Field label="Kasa (₺)" value={bank} onChange={setBank} step={100} min={10} max={1000000} />
          <Field label="Ortalama oran" value={odds} onChange={setOdds} step={0.05} min={1.05} max={20} />
          <Field label="Modelin ihtimali (%)" value={p} onChange={setP} step={1} min={1} max={99} />
          <Field label="Gerçek ihtimal (%)" value={trueP} onChange={setTrueP} step={1} min={1} max={99} hint="Model yanılıyorsa farklı gir" />
          <Field label="Bahis sayısı" value={bets} onChange={(v) => setBets(Math.round(v))} step={50} min={10} max={2000} />
        </div>
        <p className={cn("rounded-xl p-3 text-xs leading-relaxed", edge > 0 ? "bg-win/10 text-win" : "bg-loss/10 text-loss")}>
          Gerçek avantaj bahis başına {edge >= 0 ? "+" : ""}
          {(edge * 100).toFixed(1)}%. Modelin önerdiği tam Kelly: kasanın %{(kf * 100).toFixed(1)}&apos;i.{" "}
          {edge <= 0 && "Avantaj yoksa hiçbir stake yöntemi uzun vadede kazandıramaz; yöntemler yalnızca ne kadar hızlı ve ne kadar dalgalı kaybedileceğini belirler."}
        </p>
        <div className="flex gap-1 rounded-full bg-muted p-1 text-sm font-semibold">
          {(
            [
              ["oransal", "Sabit ve Kelly"],
              ["progresyon", "İlerlemeli sistemler"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setGroup(k)}
              className={cn("flex-1 rounded-full px-3 py-1.5", group === k ? "bg-card shadow-soft" : "text-muted-foreground")}
            >
              {label}
            </button>
          ))}
        </div>
        {group === "progresyon" && worst && safest && (
          <p className="rounded-xl bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
            Bu senaryoda en riskli yöntem <b className="text-foreground">{worst.s.name}</b>: yolların{" "}
            {pct(worst.r.pRuin, 0)} kadarında kasa bitiyor. En sakin yöntem <b className="text-foreground">{safest.s.name}</b>.
            Kayıptan sonra bahsi büyüten sistemler (Martingale, Labouchere, Fibonacci, D&apos;Alembert) çoğu zaman küçük
            kazandırır ama seyrek gelen uzun kayıp serilerinde kasayı bitirir; ortalamayı değiştiremezler.
          </p>
        )}
        <Paths series={results.map(({ s, r }, i) => ({ key: s.key, path: r.medianPath, color: COLORS[i % COLORS.length]! }))} start={bank} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm tabular">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 text-left font-normal">Yöntem</th>
                <th className="text-right font-normal">Tipik sonuç</th>
                <th className="text-right font-normal">Kötü %10</th>
                <th className="text-right font-normal">Zararda bitirme</th>
                <th className="text-right font-normal">Kasa yarıya iner</th>
                <th className="text-right font-normal">Batma</th>
              </tr>
            </thead>
            <tbody>
              {results.map(({ s, r }, i) => (
                <tr key={s.key} className="border-b last:border-0 align-top">
                  <td className="py-2">
                    <div className="flex items-center gap-2 font-semibold">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
                      {s.name}
                    </div>
                    <div className="mt-0.5 max-w-[240px] text-[11px] leading-snug text-muted-foreground">{s.note}</div>
                  </td>
                  <td className={cn("text-right font-semibold", r.median >= bank ? "text-win" : "text-loss")}>{tl(r.median)}</td>
                  <td className="text-right">{tl(r.p10)}</td>
                  <td className="text-right">{pct(r.pLoss, 0)}</td>
                  <td className="text-right">{pct(r.pHalf, 0)}</td>
                  <td className={cn("text-right", r.pRuin > 0.05 && "font-semibold text-loss")}>{pct(r.pRuin, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

export function KellyCard() {
  const rows = [1, 0.5, 0.25];
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Kelly neden kesirli oynanır?</CardTitle>
        <CardDescription>
          Kelly, kasanın uzun vadede en hızlı büyüdüğü stake oranını verir: f = (ihtimal × oran − 1) / (oran − 1). Ama
          ihtimal tahmini biraz yüksekse fazla bahis yapılır ve kasa sert düşer.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <table className="w-full text-sm tabular">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 text-left font-normal" />
              <th className="text-right font-normal">Büyüme hızı</th>
              <th className="text-right font-normal">Kasa bir gün yarıya iner</th>
              <th className="text-right font-normal">Kasa %70&apos;e iner</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c} className="border-b last:border-0">
                <td className="py-2 font-semibold">{c === 1 ? "Tam Kelly" : c === 0.5 ? "Yarım Kelly" : "Çeyrek Kelly"}</td>
                <td className="text-right">%{Math.round(c * (2 - c) * 100)}</td>
                <td className="text-right">{pct(drawdownProbability(c, 0.5), 1)}</td>
                <td className="text-right">{pct(drawdownProbability(c, 0.7), 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
          Büyüme hızı tam Kelly&apos;ye göredir. İki katı Kelly ile oynamak büyümeyi sıfıra indirir; daha fazlası kasayı
          eritir. Bu sitedeki kuponların stake önerisi çeyrek Kelly&apos;dir. Aynı gün birden çok kupon oynanıyorsa her birinin
          Kelly&apos;si tek başına hesaplanandan küçük olmalıdır (eşzamanlı Kelly).
        </p>
      </CardContent>
    </Card>
  );
}
