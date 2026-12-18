"use client";

import { useMemo, useState } from "react";

import Loading from "@/app/loading";
import { KellyCard, StakingSimulator } from "@/components/kasa/simulator";
import { BacktestNote } from "@/components/plans/backtest-note";
import { LiveAdd } from "@/components/plans/live-add";
import { PlanCard, useLivePlans } from "@/components/plans/plan-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { plan } from "@/lib/bankroll";
import { loadPlans, useLoad } from "@/lib/data";
import { cn, odds, pct } from "@/lib/utils";

const tl = (x: number) => `${x.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} ₺`;

function Num({ label, value, onChange, step, min, max }: { label: string; value: number; onChange: (v: number) => void; step: number; min: number; max: number }) {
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
    </label>
  );
}

function Calculator() {
  const [stake, setStake] = useState(100);
  const [o, setO] = useState(1.5);
  const [p, setP] = useState(65);
  const [n, setN] = useState(5);
  const [bank, setBank] = useState(50);
  const roll = useMemo(() => plan(Array(n).fill(o), Array(n).fill(p / 100), stake, 0), [n, o, p, stake]);
  const pyr = useMemo(() => plan(Array(n).fill(o), Array(n).fill(p / 100), stake, bank / 100), [n, o, p, stake, bank]);
  const rows = [
    { k: "Hepsi tutarsa", a: tl(roll.max_return), b: tl(pyr.max_return) },
    { k: "Zinciri tamamlama", a: pct(roll.p_complete, 1), b: pct(pyr.p_complete, 1) },
    { k: "Kâra geçme", a: pct(roll.p_profit, 1), b: pct(pyr.p_profit, 1) },
    { k: "Bir şey geri dönme", a: pct(roll.p_any_return, 1), b: pct(pyr.p_any_return, 1) },
    { k: "Beklenen dönüş", a: tl(roll.expected_return), b: tl(pyr.expected_return) },
  ];
  const fair = 100 / p;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Hesaplayıcı</CardTitle>
        <CardDescription>Kendi rakamlarınla rolling ve piramidi karşılaştır.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <Num label="Başlangıç (₺)" value={stake} onChange={setStake} step={10} min={1} max={100000} />
          <Num label="Adım oranı" value={o} onChange={setO} step={0.05} min={1.01} max={10} />
          <Num label="Tutma ihtimali (%)" value={p} onChange={setP} step={1} min={1} max={99} />
          <Num label="Adım sayısı" value={n} onChange={(v) => setN(Math.round(v))} step={1} min={1} max={15} />
          <Num label="Kasaya ayrılan (%)" value={bank} onChange={setBank} step={5} min={0} max={95} />
        </div>
        <table className="w-full text-sm tabular">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 text-left font-normal" />
              <th className="text-right font-semibold">Rolling</th>
              <th className="text-right font-semibold">Piramit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.k} className="border-b last:border-0">
                <td className="py-2 text-muted-foreground">{r.k}</td>
                <td className="text-right font-semibold">{r.a}</td>
                <td className="text-right font-semibold">{r.b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold">Adım adım piramit</summary>
          <table className="mt-2 w-full text-xs tabular">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="py-1.5 text-left font-normal">Adım</th>
                <th className="text-right font-normal">Buraya gelme</th>
                <th className="text-right font-normal">Masada</th>
                <th className="text-right font-normal">Kasada</th>
              </tr>
            </thead>
            <tbody>
              {pyr.steps.map((s) => (
                <tr key={s.step} className="border-b last:border-0">
                  <td className="py-1.5">{s.step}</td>
                  <td className="text-right">{pct(s.reach, 1)}</td>
                  <td className="text-right">{tl(s.on_table)}</td>
                  <td className="text-right">{tl(s.banked)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <p className={cn("rounded-xl p-3 text-xs leading-relaxed", o >= fair ? "bg-win/10 text-win" : "bg-loss/10 text-loss")}>
          %{p} ihtimal için adil oran {fair.toFixed(2)}.{" "}
          {o >= fair
            ? "Girdiğin oran bunun üstünde: adımlar değerli, zincir uzadıkça beklenen dönüş büyür."
            : "Girdiğin oran bunun altında: her adım değer kaybettirir ve zincir uzadıkça kayıp katlanır. Kasa planı bunu değiştirmez, yalnızca sonuçları farklı dağıtır."}
        </p>
      </CardContent>
    </Card>
  );
}

export default function KasaPage() {
  const res = useLoad(() => loadPlans(), []);
  const plans = res.data?.today ?? [];
  const [sel, setSel] = useState<string | null>(null);
  const live = useLivePlans(plans);
  const cur = plans.find((p) => p.key === sel) ?? plans[0];
  const perf = res.data?.performance ?? [];
  const hist = res.data?.history ?? [];
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Günün planları</h1>
        <p className="text-sm text-muted-foreground">
          Her plan gün içinde art arda oynanan adımlardır: bir adımın maçı bitmeden sonraki başlamaz. Maçlar oynanırken
          adımlar canlı takip edilir.
        </p>
      </div>
      {res.loading ? (
        <Loading />
      ) : plans.length === 0 ? (
        <p className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
          Bugün için plan yok. Planlar sabahki analizde, günün maçları arasında zamanlaması uyan güçlü seçimler varsa
          üretilir.
        </p>
      ) : (
        <>
          <div className="flex gap-1 rounded-full bg-muted p-1 text-sm font-semibold">
            {plans.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setSel(p.key)}
                className={cn(
                  "flex-1 rounded-full px-3 py-2",
                  cur?.key === p.key ? "bg-card shadow-soft" : "text-muted-foreground",
                )}
              >
                {p.short}
                <span className="ml-1.5 tabular text-muted-foreground">{odds(p.total_odds)}</span>
              </button>
            ))}
          </div>
          {cur && <PlanCard plan={cur} live={live} />}
        </>
      )}
      {!res.loading && (
        <LiveAdd plans={plans} />
      )}

      <BacktestNote />

      {(perf.length > 0 || hist.length > 0) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Planların geçmişi</CardTitle>
            <CardDescription>Son 60 gün. Dönüş: 100 birimle başlanan planın sonunda kalan.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {perf.length > 0 && (
              <table className="w-full text-sm tabular">
                <thead className="text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="py-2 text-left font-normal">Plan</th>
                    <th className="text-right font-normal">Biten</th>
                    <th className="text-right font-normal">Tamamlanan</th>
                    <th className="text-right font-normal">Beklenen</th>
                    <th className="text-right font-normal">ROI</th>
                  </tr>
                </thead>
                <tbody>
                  {perf.map((r) => (
                    <tr key={r.key} className="border-b last:border-0">
                      <td className="py-2 font-semibold">{r.name}</td>
                      <td className="text-right">{r.settled}</td>
                      <td className="text-right">{r.completed}</td>
                      <td className="text-right text-muted-foreground">
                        {r.expected_complete !== null ? (r.expected_complete * r.settled).toFixed(1) : "–"}
                      </td>
                      <td className={cn("text-right font-semibold", (r.roi ?? 0) >= 0 ? "text-win" : "text-loss")}>
                        {r.roi === null ? "–" : `${r.roi >= 0 ? "+" : ""}${Math.round(r.roi * 100)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="flex flex-wrap gap-1.5">
              {hist.slice(0, 30).map((p) => (
                <span
                  key={p.id}
                  title={`${p.name}: ${p.steps.map((s) => s.outcome).join(", ")}`}
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    p.status === "won" ? "bg-win/15 text-win" : p.status === "lost" ? "bg-loss/10 text-loss" : "bg-muted text-muted-foreground",
                  )}
                >
                  {p.day.slice(8, 10)}.{p.day.slice(5, 7)} {p.short} {p.steps.filter((s) => s.outcome === "won").length}/{p.steps.length}
                </span>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <details className="group rounded-3xl border bg-card p-4 shadow-soft">
        <summary className="cursor-pointer list-none">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-lg font-bold">Kasa yönetimi rehberi</div>
              <div className="text-sm text-muted-foreground">
                Bilgi amaçlı: rolling ve piramit hesaplayıcı, stake yöntemleri simülatörü, Kelly.
              </div>
            </div>
            <span className="text-2xl text-muted-foreground transition-transform group-open:rotate-45">+</span>
          </div>
        </summary>
        <div className="mt-4 space-y-4">
          <Calculator />
          <StakingSimulator />
          <KellyCard />
        </div>
      </details>
    </div>
  );
}
