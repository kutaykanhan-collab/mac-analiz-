"use client";

import { Sparkles, Ticket } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import Loading from "@/app/loading";
import { Strength } from "@/components/strength";
import { familyOf } from "@/lib/coupon-ui";
import { loadPicks, matchHref, useLoad } from "@/lib/data";
import { legId, readSlip, type SlipLeg } from "@/lib/slip";
import { cn, odds, pct, time } from "@/lib/utils";
import { type PoolPick, wizard } from "@/lib/wizard";

const TARGETS = [2, 3, 5, 10, 20];
const FAMS: { key: string; label: string }[] = [
  { key: "result", label: "Maç sonucu" },
  { key: "goals", label: "Gol" },
  { key: "btts", label: "KG" },
  { key: "corners", label: "Korner" },
  { key: "cards", label: "Kart" },
  { key: "shots", label: "Şut" },
];
const WINDOWS = [
  { key: "all", label: "Bütün gün" },
  { key: "3h", label: "3 saat içinde" },
  { key: "evening", label: "Akşam (18:00+)" },
];

function toSlip(p: PoolPick): SlipLeg {
  return {
    match_id: p.match_id,
    home: p.home,
    away: p.away,
    kickoff: p.kickoff,
    market: p.market,
    selection: p.selection,
    line: p.line,
    label: p.label,
    odds: p.odds,
    odds_estimated: p.odds_estimated,
    p: p.p,
    family: p.family,
  };
}

function addAll(legs: PoolPick[]) {
  const cur = readSlip();
  const ids = new Set(cur.map(legId));
  const merged = [...cur, ...legs.map(toSlip).filter((l) => !ids.has(legId(l)))];
  try {
    window.localStorage.setItem("kupon-v1", JSON.stringify(merged));
  } catch {
    /* yok say */
  }
  window.dispatchEvent(new Event("kupon-degisti"));
}

export default function WizardPage() {
  const res = useLoad(() => loadPicks(), []);
  const [target, setTarget] = useState(3);
  const [custom, setCustom] = useState("");
  const [maxLegs, setMaxLegs] = useState(4);
  const [fams, setFams] = useState<string[]>(FAMS.map((f) => f.key));
  const [win, setWin] = useState("all");
  const [realOnly, setRealOnly] = useState(false);
  const [added, setAdded] = useState<number | null>(null);

  const t = custom ? Math.max(1.3, parseFloat(custom.replace(",", ".")) || target) : target;
  const pool = useMemo(() => {
    const now = Date.now();
    return (res.data?.picks ?? []).filter((p) => {
      const k = new Date(p.kickoff);
      if (k.getTime() < now + 5 * 60_000) return false;
      if (!fams.includes(p.family)) return false;
      if (realOnly && p.odds_estimated) return false;
      if (win === "3h" && k.getTime() > now + 3 * 3600_000) return false;
      if (win === "evening" && k.getHours() < 18) return false;
      return true;
    });
  }, [res.data, fams, win, realOnly]);
  const results = useMemo(() => wizard(pool, t, maxLegs, t >= 2.6 ? 2 : 1), [pool, t, maxLegs]);

  if (res.loading) return <Loading />;
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <Sparkles className="h-6 w-6 text-primary" /> Kupon sihirbazı
        </h1>
        <p className="text-sm text-muted-foreground">
          Hedef oranı seç; günün güçlü seçimleri arasından o orana en yüksek tutma ihtimaliyle ulaşan kuponu kurayım.
        </p>
      </div>

      <section className="space-y-4 rounded-3xl border bg-card p-4 shadow-soft">
        <div>
          <div className="mb-2 text-sm font-semibold">Hedef oran</div>
          <div className="flex flex-wrap gap-2">
            {TARGETS.map((x) => (
              <button
                key={x}
                type="button"
                onClick={() => {
                  setTarget(x);
                  setCustom("");
                }}
                className={cn(
                  "rounded-full border px-4 py-2 text-sm font-bold tabular",
                  !custom && target === x ? "border-primary bg-primary text-primary-foreground" : "bg-background",
                )}
              >
                {x.toFixed(2)}
              </button>
            ))}
            <input
              inputMode="decimal"
              placeholder="Başka"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              className="w-24 rounded-full border bg-background px-4 py-2 text-sm font-bold tabular"
            />
          </div>
        </div>
        <div>
          <div className="mb-2 flex justify-between text-sm font-semibold">
            <span>En fazla maç</span>
            <span className="tabular">{maxLegs}</span>
          </div>
          <input type="range" min={1} max={6} value={maxLegs} onChange={(e) => setMaxLegs(Number(e.target.value))} className="w-full accent-[hsl(var(--primary))]" />
        </div>
        <div>
          <div className="mb-2 text-sm font-semibold">Marketler</div>
          <div className="flex flex-wrap gap-2">
            {FAMS.map((f) => {
              const on = fams.includes(f.key);
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFams(on ? fams.filter((x) => x !== f.key) : [...fams, f.key])}
                  className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", on ? "border-foreground bg-foreground text-background" : "text-muted-foreground")}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {WINDOWS.map((w) => (
            <button
              key={w.key}
              type="button"
              onClick={() => setWin(w.key)}
              className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", win === w.key ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground")}
            >
              {w.label}
            </button>
          ))}
          <label className="ml-auto flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={realOnly} onChange={(e) => setRealOnly(e.target.checked)} />
            Yalnızca gerçek oranlar
          </label>
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        Havuz: {pool.length} seçim · {new Set(pool.map((p) => p.match_id)).size} maç. Her maçtan en çok bir seçim alınır.
      </p>

      {results.length === 0 ? (
        <p className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
          Bu filtrelerle hedef orana ulaşan kupon kurulamadı. Maç sayısını artır, market ekle ya da hedefi değiştir.
        </p>
      ) : (
        results.map((r, i) => (
          <article key={i} className="overflow-hidden rounded-3xl border bg-card shadow-soft">
            <div className={cn("h-1.5", i === 0 ? "bg-primary" : "bg-muted-foreground/30")} />
            <div className="space-y-3 p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm font-bold">{i === 0 ? "En iyi kupon" : `Alternatif ${i}`}</div>
                <div className="flex gap-4 text-right">
                  <div>
                    <div className="text-[11px] text-muted-foreground">Oran</div>
                    <div className="text-xl font-extrabold tabular">{odds(r.odds)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-muted-foreground">İhtimal</div>
                    <div className="text-xl font-extrabold tabular">{pct(r.p, r.p < 0.1 ? 1 : 0)}</div>
                  </div>
                </div>
              </div>
              <ul className="space-y-2">
                {r.legs.map((l) => {
                  const F = familyOf(l.market, l.family);
                  return (
                    <li key={l.match_id + l.label} className="rounded-2xl border bg-background/70 p-3">
                      <div className="flex items-start gap-3">
                        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", F.tint)}>
                          <F.icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <Link href={matchHref(l.match_id)} className="block truncate text-sm font-bold hover:underline">
                            {l.home} – {l.away}
                          </Link>
                          <div className="text-xs font-semibold text-primary">{l.label}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {time(l.kickoff)} · {l.competition}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className={cn("font-extrabold tabular", l.odds_estimated && "text-mid")}>
                            {odds(l.odds)}
                            {l.odds_estimated && "≈"}
                          </div>
                          <div className="text-[11px] text-muted-foreground">%{Math.round(l.p * 100)}</div>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <Strength value={l.strength} showLabel={false} />
                        {l.reason && <span className="truncate text-[11px] text-muted-foreground">{l.reason}</span>}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="flex items-center justify-between gap-2">
                <span className={cn("text-xs font-semibold", r.ev >= 0 ? "text-win" : "text-muted-foreground")}>
                  Beklenen değer {r.ev >= 0 ? "+" : ""}
                  {(r.ev * 100).toFixed(1)}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    addAll(r.legs);
                    setAdded(i);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"
                >
                  <Ticket className="h-4 w-4" /> {added === i ? "Kuponuma eklendi" : "Kuponuma ekle"}
                </button>
              </div>
            </div>
          </article>
        ))
      )}
    </div>
  );
}
