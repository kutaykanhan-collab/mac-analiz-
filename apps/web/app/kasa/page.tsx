"use client";

import { CheckCircle2, Circle, Clock3, Layers, Link2, XCircle } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import Loading from "@/app/loading";
import { KellyCard, StakingSimulator } from "@/components/kasa/simulator";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { plan } from "@/lib/bankroll";
import { loadRolling, matchHref, useLoad } from "@/lib/data";
import type { RollingChain, RollingRun, RollingStep } from "@/lib/types";
import { cn, odds, pct } from "@/lib/utils";

const tl = (x: number) => `${x.toLocaleString("tr-TR", { maximumFractionDigits: 0 })} ₺`;

function StepIcon({ o }: { o: RollingStep["outcome"] }) {
  if (o === "won") return <CheckCircle2 className="h-5 w-5 text-win" />;
  if (o === "lost") return <XCircle className="h-5 w-5 text-loss" />;
  if (o === "void") return <Circle className="h-5 w-5 text-muted-foreground" />;
  return <Clock3 className="h-5 w-5 text-mid" />;
}

function Ladder({ run, chain }: { run: RollingRun; chain: RollingChain }) {
  const slots = Array.from({ length: chain.target_steps }, (_, i) => run.steps[i]);
  return (
    <ol className="space-y-2">
      {slots.map((s, i) =>
        s ? (
          <li key={i} className="rounded-xl border bg-background/60 p-3">
            <div className="flex items-center gap-3">
              <StepIcon o={s.outcome} />
              <div className="min-w-0 flex-1">
                <Link href={matchHref(s.match_id)} className="block truncate text-sm font-semibold hover:underline">
                  {s.home} – {s.away}
                </Link>
                <div className="truncate text-xs text-muted-foreground">
                  {s.day.slice(8, 10)}.{s.day.slice(5, 7)} · {s.label}
                </div>
              </div>
              <div className="text-right">
                <div className="text-base font-extrabold tabular">{odds(s.odds)}</div>
                <div className="text-[11px] text-muted-foreground">%{Math.round(s.p * 100)}</div>
              </div>
            </div>
            {s.outcome === "pending" && s.reasons.length > 0 && (
              <ul className="mt-2 space-y-0.5 pl-8 text-xs text-muted-foreground">
                {s.reasons.slice(0, 2).map((r) => (
                  <li key={r}>✓ {r}</li>
                ))}
              </ul>
            )}
          </li>
        ) : (
          <li key={i} className="flex items-center gap-3 rounded-xl border border-dashed p-3 text-sm text-muted-foreground">
            <Circle className="h-5 w-5" /> {i + 1}. adım — önceki adım tutarsa ertesi gün seçilir
          </li>
        ),
      )}
    </ol>
  );
}

function ChainCard({ c }: { c: RollingChain }) {
  const run = c.active;
  const Icon = c.bank_frac > 0 ? Layers : Link2;
  return (
    <Card className="overflow-hidden">
      <div className={cn("h-1.5", c.bank_frac > 0 ? "bg-cyan" : "bg-primary")} />
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Icon className="h-5 w-5" /> {c.name}
        </CardTitle>
        <CardDescription>
          {c.bank_frac > 0
            ? `Her kazançta kârın %${Math.round(c.bank_frac * 100)}'i kasaya ayrılır, kalanı devreder. Zincir koparsa kasadaki para kalır.`
            : "Kazanınca bütün dönüş ertesi günün seçimine yatırılır. Tek kayıpta zincir biter."}{" "}
          Hedef {c.target_steps} adım, başlangıç {tl(c.stake)}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {run ? (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <Stat label="Masada" value={tl(run.balance)} />
              <Stat label="Kasada" value={tl(run.banked)} />
              <Stat label="Adım" value={`${run.steps.filter((s) => s.outcome === "won").length}/${c.target_steps}`} />
            </div>
            <Ladder run={run} chain={c} />
          </>
        ) : (
          <p className="rounded-xl bg-muted/60 p-3 text-sm text-muted-foreground">
            Şu an aktif zincir yok. Günün analizinde 1.40–1.85 oran aralığında, olasılığı en az %60 olan güçlü bir seçim
            çıktığında yeni zincir başlar.
          </p>
        )}
        <div className="rounded-xl bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
          Geçmiş adımlara göre (ort. oran {odds(c.projection.odds)}, olasılık %{Math.round(c.projection.p * 100)}) zincirin
          tamamlanma ihtimali <b className="text-foreground">{pct(c.projection.p_complete, 1)}</b>, kâra geçme ihtimali{" "}
          <b className="text-foreground">{pct(c.projection.p_profit, 1)}</b>. {tl(c.stake)} için beklenen dönüş{" "}
          {tl(c.projection.expected_return)}.
        </div>
        {c.stats.runs > 0 && (
          <div className="text-xs text-muted-foreground">
            Biten {c.stats.runs} zincir: {c.stats.completed} tamamlandı · yatırılan {tl(c.stats.staked)} · dönen{" "}
            {tl(c.stats.returned)} · adım isabeti {c.stats.steps_won}/{c.stats.steps_settled}
          </div>
        )}
        {c.history.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {c.history.map((r) => (
              <span
                key={r.id}
                title={`${r.start}: ${r.steps.length} adım`}
                className={cn(
                  "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                  r.status === "completed" ? "bg-win/15 text-win" : "bg-loss/10 text-loss",
                )}
              >
                {r.start.slice(8, 10)}.{r.start.slice(5, 7)} {r.final !== null ? tl(r.final) : ""}
              </span>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/60 px-2 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-base font-extrabold tabular">{value}</div>
    </div>
  );
}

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
  const res = useLoad(() => loadRolling(), []);
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Kasa planları</h1>
        <p className="text-sm text-muted-foreground">
          Rolling ve piramit, her gün tek bir güçlü seçimle ilerleyen zincirlerdir. Sistem her gün uygun seçimi kendisi
          seçer ve sonucunu işler.
        </p>
      </div>
      {res.loading ? (
        <Loading />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {(res.data?.chains ?? []).map((c) => (
            <ChainCard key={c.key} c={c} />
          ))}
          {!res.data?.chains?.length && (
            <p className="text-sm text-muted-foreground">Zincirler bir sonraki günlük analizde başlayacak.</p>
          )}
        </div>
      )}
      <Calculator />
      <StakingSimulator />
      <KellyCard />
    </div>
  );
}
