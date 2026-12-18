"use client";

import { ChevronLeft, ChevronRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

import Loading from "@/app/loading";
import { PageShell } from "@/components/page-shell";
import { AddToSlip } from "@/components/slip-button";
import { loadDay, loadMatch, matchHref, useDefaultDay, useLoad } from "@/lib/data";
import { buildCatalog, type Cat, CATS, NOT_MODELLED, type Row, shieldCombos } from "@/lib/markets/catalog";
import type { MatchDetail, MatchSummary } from "@/lib/types";
import { cn, pct, time } from "@/lib/utils";

const f2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : "–");

// ------------------------------------------------------------------ liste
function FavList() {
  const day = useDefaultDay();
  const res = useLoad(() => (day ? loadDay(day) : Promise.resolve(null)), [day]);
  if (res.loading || !day) return <Loading />;
  const now = Date.now();
  const list = (res.data?.matches ?? [])
    .filter((m) => m.sport === "football" && m.p_home !== null && m.p_away !== null && new Date(m.kickoff).getTime() > now - 100 * 60_000)
    .map((m) => ({ m, fav: Math.max(m.p_home ?? 0, m.p_away ?? 0) }))
    .filter((x) => x.fav >= 0.55 && x.m.data_quality !== "none" && x.m.data_quality !== "odds_only")
    .sort((a, b) => Number(b.m.data_quality === "rich") - Number(a.m.data_quality === "rich") || b.fav - a.fav);
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <ShieldCheck className="h-6 w-6 text-safe" /> Farklı kombin
        </h1>
        <p className="text-sm text-muted-foreground">
          Herkes favorinin maç sonucunu oynarken, maçın &quot;favori bastırır&quot; senaryosuna bağlı ama skora bağlı olmayan
          seçenekler: korner, şut, isabetli şut, rakibin kartları, dakika ve kombolar. Favori takılsa bile tutabilen kombinler.
        </p>
      </div>
      {list.length === 0 ? (
        <p className="rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">Bugün belirgin favorili analizli maç yok.</p>
      ) : (
        <ul className="space-y-2">
          {list.map(({ m, fav }) => {
            const favName = (m.p_home ?? 0) >= (m.p_away ?? 0) ? m.home.name : m.away.name;
            return (
              <li key={m.id}>
                <Link href={`/farkli?id=${encodeURIComponent(String(m.id))}`} className="flex items-center gap-3 rounded-2xl border bg-card p-3 shadow-soft hover:shadow-lift">
                  <span className="w-12 text-sm font-bold tabular text-muted-foreground">{time(m.kickoff)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">
                      {m.home.name} – {m.away.name}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      Favori {favName} %{Math.round(fav * 100)} · {m.data_quality === "rich" ? "korner, kart ve şut verisi var" : "yalnızca gol verisi"}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ maç
function MarketRow({ r, m, group }: { r: Row; m: MatchSummary; group: string }) {
  const [o, setO] = useState("");
  const site = parseFloat(o.replace(",", "."));
  const ev = Number.isFinite(site) && site > 1 ? r.p * site - 1 : null;
  return (
    <li className="flex items-center gap-2 py-1.5">
      <span className="min-w-0 flex-1 truncate text-sm">{r.label}</span>
      <span className="w-10 text-right text-xs tabular text-muted-foreground">%{Math.round(r.p * 100)}</span>
      <span className="w-12 text-right text-sm font-bold tabular">{f2(r.fair)}</span>
      <input
        inputMode="decimal"
        placeholder="oran"
        value={o}
        onChange={(e) => setO(e.target.value)}
        className="w-14 rounded-lg border bg-background px-1.5 py-1 text-center text-sm tabular"
        aria-label={`${r.label} için sitedeki oran`}
      />
      <span className={cn("w-12 text-right text-xs font-bold tabular", ev === null ? "text-muted-foreground" : ev > 0 ? "text-win" : "text-loss")}>
        {ev === null ? "" : `${ev > 0 ? "+" : ""}${Math.round(ev * 100)}%`}
      </span>
      <AddToSlip
        compact
        className="h-6 w-6"
        leg={{
          match_id: String(m.id),
          home: m.home.name,
          away: m.away.name,
          kickoff: m.kickoff,
          market: `X:${group}`,
          selection: r.key,
          line: null,
          label: `${group.split("|")[1] ?? ""}: ${r.label}`,
          odds: ev !== null ? site : Number(r.fair.toFixed(2)),
          odds_estimated: ev === null,
          p: r.p,
        }}
      />
    </li>
  );
}

function MatchView({ d }: { d: MatchDetail }) {
  const m = d.match;
  const a = d.analysis;
  const [cat, setCat] = useState<Cat>("korner");
  const groups = useMemo(() => (a ? buildCatalog(a, m.home.name, m.away.name) : []), [a, m.home.name, m.away.name]);
  const shield = useMemo(() => (a ? shieldCombos(a, m.home.name, m.away.name) : null), [a, m.home.name, m.away.name]);
  const cats = CATS.filter((c) => groups.some((g) => g.cat === c.key));
  const active = cats.some((c) => c.key === cat) ? cat : (cats[0]?.key ?? "mac");
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/farkli" className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> Farklı kombin
      </Link>
      <header className="rounded-3xl border bg-card p-4 shadow-soft">
        <div className="text-xs text-muted-foreground">
          {time(m.kickoff)} · {m.competition}
        </div>
        <Link href={matchHref(m.id)} className="block text-xl font-extrabold hover:underline">
          {m.home.name} – {m.away.name}
        </Link>
        {shield && (
          <p className="mt-1 text-sm text-muted-foreground">
            Model favorisi {shield.fav === "home" ? m.home.name : m.away.name} (%{Math.round(shield.pFav * 100)}). Maç sonucu
            oynayan herkes %{Math.round((1 - shield.pFav) * 100)} ihtimalle yanar.
          </p>
        )}
      </header>

      {shield && shield.combos.length > 0 && (
        <section className="rounded-3xl border border-safe/40 bg-safe/5 p-4 shadow-soft">
          <h2 className="flex items-center gap-2 font-bold">
            <ShieldCheck className="h-5 w-5 text-safe" /> Patlamaya dayanıklı kombinler
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            İkinci rakam: favori kazanamasa bile kombinin tutma ihtimali. Korner/şut/kart seçimleri skordan bağımsız kabul edildi.
          </p>
          <ul className="mt-3 space-y-2">
            {shield.combos.map((c) => (
              <li key={c.legs.map((l) => l.label).join("+")} className="rounded-2xl border bg-card p-3">
                <div className="space-y-0.5 text-sm font-semibold">
                  {c.legs.map((l) => (
                    <div key={l.label}>• {l.label}</div>
                  ))}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl bg-muted/60 p-1.5">
                    <div className="text-muted-foreground">Tutma</div>
                    <div className="text-base font-extrabold tabular">{pct(c.p, 0)}</div>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-1.5">
                    <div className="text-muted-foreground">Favori takılırsa</div>
                    <div className="text-base font-extrabold tabular text-safe">{pct(c.pIfNotWin, 0)}</div>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-1.5">
                    <div className="text-muted-foreground">Adil oran</div>
                    <div className="text-base font-extrabold tabular">{f2(c.fair)}</div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-3xl border bg-card p-4 shadow-soft">
        <h2 className="font-bold">Bütün marketler</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Modelin ihtimali ve adil oranı. Oynayacağın sitedeki oranı yaz: oran adil orandan yüksekse yeşil değer görünür.
        </p>
        <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {cats.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setCat(c.key)}
              className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold", active === c.key ? "border-foreground bg-foreground text-background" : "text-muted-foreground")}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="mt-3 space-y-4">
          {groups
            .filter((g) => g.cat === active)
            .map((g) => (
              <div key={g.id}>
                <div className="text-sm font-bold">{g.title}</div>
                {g.note && <div className="text-[11px] text-muted-foreground">{g.note}</div>}
                <ul className="divide-y">
                  {g.rows.map((r) => (
                    <MarketRow key={r.key} r={r} m={m} group={`${g.id}|${g.title.split(" (")[0]}`} />
                  ))}
                </ul>
              </div>
            ))}
          {!a?.distributions?.length && (active === "korner" || active === "kart") && (
            <p className="text-sm text-muted-foreground">Bu maçın liginde korner/kart/şut verisi yok.</p>
          )}
        </div>
      </section>

      <section className="rounded-3xl border bg-card p-4 text-sm shadow-soft">
        <h2 className="font-bold">Modellenmeyen marketler</h2>
        <ul className="mt-2 space-y-1 text-muted-foreground">
          {NOT_MODELLED.map((x) => (
            <li key={x.title}>
              <b className="text-foreground">{x.title}:</b> {x.why}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Farkli() {
  const id = useSearchParams().get("id");
  const res = useLoad(() => (id ? loadMatch(id) : Promise.resolve(null)), [id]);
  if (!id) return <FavList />;
  if (res.loading) return <Loading />;
  if (!res.data) return <p className="text-sm text-muted-foreground">Maç bulunamadı.</p>;
  return <MatchView d={res.data} />;
}

export default function Page() {
  return (
    <PageShell>
      <Farkli />
    </PageShell>
  );
}
