"use client";

import { Trash2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Field } from "@/components/kasa/simulator";
import { familyOf } from "@/lib/coupon-ui";
import { loadMatch, matchHref } from "@/lib/data";
import { clearSlip, groupProbability, legId, removeLeg, type SlipLeg, useSlip } from "@/lib/slip";
import { cn, odds, pct, time } from "@/lib/utils";

export default function KuponPage() {
  const legs = useSlip();
  const [matrices, setMatrices] = useState<Record<string, number[][] | null>>({});
  const [bank, setBank] = useState(1000);

  // Aynı maçtan birden çok gol seçimi varsa skor matrisini yükle
  useEffect(() => {
    const need = new Map<string, number>();
    for (const l of legs) need.set(l.match_id, (need.get(l.match_id) ?? 0) + 1);
    for (const [id, n] of need) {
      if (n < 2 || id in matrices) continue;
      loadMatch(id)
        .then((d) => setMatrices((m) => ({ ...m, [id]: d?.analysis?.score_matrix ?? null })))
        .catch(() => setMatrices((m) => ({ ...m, [id]: null })));
    }
  }, [legs, matrices]);

  const groups = useMemo(() => {
    const g = new Map<string, SlipLeg[]>();
    for (const l of legs) g.set(l.match_id, [...(g.get(l.match_id) ?? []), l]);
    return [...g.entries()].sort((a, b) => (a[1][0]!.kickoff < b[1][0]!.kickoff ? -1 : 1));
  }, [legs]);

  const calc = useMemo(() => {
    let p = 1;
    let exact = true;
    for (const [id, ls] of groups) {
      const r = groupProbability(ls, matrices[id] ?? null);
      p *= r.p;
      exact &&= r.exact;
    }
    const total = legs.reduce((a, l) => a * l.odds, 1);
    const ev = p * total - 1;
    const kelly = total > 1 ? Math.max(0, (p * total - 1) / (total - 1)) : 0;
    const est = legs.some((l) => l.odds_estimated);
    const sameMatch = groups.some(([, ls]) => ls.length > 1);
    const naive = legs.reduce((a, l) => a * l.p, 1);
    return { p, exact, total, ev, kelly, est, sameMatch, naive };
  }, [groups, legs, matrices]);

  if (legs.length === 0)
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Kuponum</h1>
        <div className="rounded-3xl border bg-card p-6 text-center shadow-soft">
          <p className="text-[15px] font-semibold">Kuponun boş</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Bir maça gir, beğendiğin seçeneğin yanındaki + düğmesine dokun. Burada ortak tutma ihtimalini, adil oranı ve
            değerini görürsün.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link href="/sihirbaz" className="rounded-full bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground">
              Sihirbazla kur
            </Link>
            <Link href="/matches" className="rounded-full border px-5 py-2 text-sm font-semibold">
              Maçlara git
            </Link>
          </div>
        </div>
      </div>
    );

  const fair = calc.p > 0 ? 1 / calc.p : Infinity;
  const verdict =
    calc.ev > 0.03
      ? { tone: "bg-win/10 text-win", text: "Değerli kupon: oran, modelin hesapladığı ihtimale göre yüksek." }
      : calc.ev > -0.08
        ? { tone: "bg-mid/10 text-mid", text: "Başa baş: oran ihtimale aşağı yukarı denk." }
        : { tone: "bg-loss/10 text-loss", text: "Değersiz: oran, tutma ihtimaline göre düşük. Seçimleri gözden geçir." };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">Kuponum</h1>
        <button type="button" onClick={clearSlip} className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-loss">
          <Trash2 className="h-4 w-4" /> Temizle
        </button>
      </div>

      <section className="overflow-hidden rounded-3xl border bg-card shadow-soft">
        <div className="grid grid-cols-3 divide-x border-b text-center">
          <div className="p-3">
            <div className="text-[11px] text-muted-foreground">Toplam oran</div>
            <div className="text-2xl font-extrabold tabular">{odds(calc.total)}</div>
          </div>
          <div className="p-3">
            <div className="text-[11px] text-muted-foreground">Tutma ihtimali</div>
            <div className="text-2xl font-extrabold tabular">{pct(calc.p, calc.p < 0.1 ? 1 : 0)}</div>
          </div>
          <div className="p-3">
            <div className="text-[11px] text-muted-foreground">Adil oran</div>
            <div className="text-2xl font-extrabold tabular">{Number.isFinite(fair) ? fair.toFixed(2) : "–"}</div>
          </div>
        </div>
        <div className="space-y-2 p-4">
          <p className={cn("rounded-xl p-3 text-sm font-semibold", verdict.tone)}>
            {verdict.text} Beklenen değer {calc.ev >= 0 ? "+" : ""}
            {(calc.ev * 100).toFixed(1)}%.
          </p>
          {calc.sameMatch && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Aynı maçtan birden çok seçim var: gol seçimlerinin birlikte tutma ihtimali skor dağılımından hesaplandı
              (bağımsız sayılsaydı {pct(calc.naive, 1)} olurdu). iddaa aynı maçtan iki seçimi her zaman kabul etmeyebilir.
            </p>
          )}
          {calc.est && (
            <p className="text-xs text-muted-foreground">≈ işaretli oranlar tahmini; gerçek oranı kontrol et.</p>
          )}
        </div>
      </section>

      <ul className="space-y-2">
        {groups.map(([id, ls]) => (
          <li key={id} className="rounded-2xl border bg-card p-3 shadow-soft">
            <div className="flex items-center justify-between">
              <Link href={matchHref(id)} className="min-w-0 truncate font-bold hover:underline">
                {ls[0]!.home} – {ls[0]!.away}
              </Link>
              <span className="shrink-0 text-xs text-muted-foreground">{time(ls[0]!.kickoff)}</span>
            </div>
            <ul className="mt-2 space-y-1.5">
              {ls.map((l) => {
                const F = familyOf(l.market, l.family);
                return (
                  <li key={legId(l)} className="flex items-center gap-2">
                    <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg", F.tint)}>
                      <F.icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{l.label}</span>
                    <span className="text-xs text-muted-foreground">%{Math.round(l.p * 100)}</span>
                    <span className={cn("w-12 text-right font-extrabold tabular", l.odds_estimated && "text-mid")}>
                      {odds(l.odds)}
                      {l.odds_estimated && "≈"}
                    </span>
                    <button type="button" onClick={() => removeLeg(legId(l))} aria-label="Çıkar" className="rounded-full p-1 text-muted-foreground hover:text-loss">
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ul>

      <section className="rounded-3xl border bg-card p-4 shadow-soft">
        <h2 className="font-bold">Ne kadar yatırmalı?</h2>
        <div className="mt-3 grid grid-cols-2 items-end gap-3">
          <Field label="Kasan (₺)" value={bank} onChange={setBank} step={100} min={10} max={1000000} />
          <div className="rounded-xl bg-muted/60 p-3 text-center">
            <div className="text-[11px] text-muted-foreground">Önerilen (çeyrek Kelly)</div>
            <div className="text-xl font-extrabold tabular">
              {calc.kelly > 0 ? `${Math.max(1, Math.round((bank * calc.kelly) / 4)).toLocaleString("tr-TR")} ₺` : "0 ₺"}
            </div>
          </div>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
          {calc.kelly > 0
            ? `Kelly kasanın %${((calc.kelly / 4) * 100).toFixed(1)}'ini öneriyor. Tahmin hatasına karşı tam Kelly yerine dörtte biri kullanılır.`
            : "Beklenen değer negatif olduğu için Kelly hiç yatırma diyor. Oynayacaksan yalnızca eğlence bütçesinden, kasanın %0.5'ini geçmeyecek bir tutar."}
        </p>
      </section>
    </div>
  );
}
