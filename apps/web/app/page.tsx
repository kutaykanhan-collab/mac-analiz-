"use client";

import { ChevronLeft, ChevronRight, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import Loading from "@/app/loading";
import { BriefCard } from "@/components/brief-card";
import { CouponCard } from "@/components/coupon-card";
import { MatchRow } from "@/components/match-row";
import { PageShell } from "@/components/page-shell";
import { Strength } from "@/components/strength";
import { SystemCard } from "@/components/system-card";
import { UpdatedAt } from "@/components/updated-at";
import { Alert } from "@/components/ui/alert";
import { familyOf } from "@/lib/coupon-ui";
import { PLAN_UI } from "@/components/plans/plan-card";
import { useFavs } from "@/lib/favorites";
import { loadDay, loadPlans, matchHref, useDefaultDay, useLoad } from "@/lib/data";
import type { CouponOut, MatchSummary } from "@/lib/types";
import { cn, dayLabel, odds, pct, shiftDay, time } from "@/lib/utils";

const TABS: { key: string; label: string; test: (c: CouponOut) => boolean }[] = [
  { key: "", label: "Tümü", test: (c) => c.kind !== "tekli" },
  { key: "guvenli", label: "Güvenli", test: (c) => c.strategy === "guvenli" },
  { key: "dengeli", label: "Dengeli", test: (c) => c.strategy === "dengeli" },
  { key: "yuksek", label: "Yüksek getiri", test: (c) => c.strategy === "yuksek" },
  { key: "kombi", label: "Maç kombisi", test: (c) => c.kind === "mac_kombi" },
  { key: "basketbol", label: "Basketbol", test: (c) => c.strategy === "basketbol" },
];

/** Öne çıkan maçlar: derbiler, veri kalitesi yüksek ve value'su olan maçlar. */
function featured(ms: MatchSummary[]) {
  const score = (m: MatchSummary) =>
    (m.is_derby ? 2 : 0) + (m.data_quality === "rich" ? 1.5 : m.data_quality === "thin" ? 1 : 0) + Math.max(m.best_edge ?? -1, -0.2) * 5;
  return ms
    .filter((m) => m.status !== "finished" && m.data_quality && !["none", "odds_only"].includes(m.data_quality))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 8);
}

function Home() {
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const defDay = useDefaultDay();
  const day = sp.get("day") ?? defDay;
  const tab = sp.get("tur") ?? "";
  const res = useLoad(() => (day ? loadDay(day) : Promise.resolve(null)), [day]);

  const go = (key: string, value: string | null) => {
    const p = new URLSearchParams(sp.toString());
    if (value) p.set(key, value);
    else p.delete(key);
    router.push(`${path}?${p.toString()}`, { scroll: false });
  };

  if (!day || res.loading) return <Loading />;
  const data = res.data;
  const all = data?.coupons ?? [];
  const current = TABS.find((t) => t.key === tab) ?? TABS[0]!;
  const coupons = all.filter(current.test);
  const singles = all.filter((c) => c.kind === "tekli");
  const top = featured(data?.matches ?? []);

  return (
    <div className="space-y-10">
      <section className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[28px] font-extrabold leading-tight tracking-tight sm:text-[32px]">Günün kuponları</h1>
            <p className="mt-1 text-[15px] text-muted-foreground">
              {dayLabel(day)}
              {data?.matches.length ? `, ${data.matches.length} maç incelendi` : ""}
            </p>
            <UpdatedAt />
          </div>
          <div className="flex items-center gap-1 rounded-full border bg-card p-1 shadow-soft">
            <button className="rounded-full p-2 hover:bg-muted" onClick={() => go("day", shiftDay(day, -1))} aria-label="Önceki gün">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-1 text-sm font-medium">{dayLabel(day).split(" ").slice(0, 2).join(" ")}</span>
            <button className="rounded-full p-2 hover:bg-muted" onClick={() => go("day", shiftDay(day, 1))} aria-label="Sonraki gün">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <BriefCard day={day} />
        <PlansStrip day={day} />
        <Link
          href="/sihirbaz"
          className="flex items-center gap-3 rounded-3xl border border-primary/30 bg-primary/5 p-4 shadow-soft transition-shadow hover:shadow-lift"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Sparkles className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">Kupon sihirbazı</span>
            <span className="block text-sm text-muted-foreground">Hedef oranını seç, en yüksek ihtimalli kuponu kurayım.</span>
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <Link
          href="/farkli"
          className="flex items-center gap-3 rounded-3xl border border-safe/30 bg-safe/5 p-4 shadow-soft transition-shadow hover:shadow-lift"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-safe text-white">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">Farklı kombin</span>
            <span className="block text-sm text-muted-foreground">Favorinin MS&apos;i yerine korner, şut, kart, dakika: patlamaya dayanıklı seçenekler.</span>
          </span>
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </Link>
        <FavStrip matches={data?.matches ?? []} />

        <nav className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" aria-label="Kupon türü">
          {TABS.map((t) => {
            const n = all.filter(t.test).length;
            if (t.key && n === 0) return null;
            const active = t.key === current.key;
            return (
              <button
                key={t.key || "all"}
                onClick={() => go("tur", t.key || null)}
                aria-pressed={active}
                className={cn(
                  "shrink-0 rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                  active ? "border-foreground bg-foreground text-background" : "bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {t.label}
                <span className={cn("ml-1.5 tabular", active ? "opacity-70" : "opacity-60")}>{n}</span>
              </button>
            );
          })}
        </nav>

        {res.error && (
          <Alert tone="error" title="Veri alınamadı">
            {res.error}
          </Alert>
        )}
        {!res.error && coupons.length === 0 && (
          <Alert title="Bu gün için kupon yok">Kuponlar her sabah 09:17&apos;de üretilir. Başka bir günü ya da türü seç.</Alert>
        )}

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {coupons.map((c) => (
            <CouponCard key={c.id} c={c} />
          ))}
        </div>
        {coupons.length > 0 && coupons.every((c) => c.expected_value <= 0) && (
          <p className="max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
            Bugünkü kuponların hiçbirinde iddaa marjını aşan bir avantaj yok; seçimler form ve istatistik desteği en güçlü olanlar. Uzun
            vadede kâr beklenmez, yalnızca eğlence bütçesiyle oyna.
          </p>
        )}
      </section>

      {singles.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight">Alternatif tekli öneriler</h2>
            <p className="mt-1 text-sm text-muted-foreground">Kupon dışında tek başına en güçlü görünen seçimler.</p>
          </div>
          <ul className="grid gap-3 md:grid-cols-2">
            {singles.map((c) => (
              <SingleRow key={c.id} c={c} />
            ))}
          </ul>
        </section>
      )}

      {(data?.systems?.length ?? 0) > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight">Sistem kuponları</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              4 maç, sistem 2-3-4: bir maç yatsa da bazı kolonlar kazanabilir. Sistem kaybı azaltmaz, dağıtır.
            </p>
          </div>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {data?.systems?.map((s) => <SystemCard key={s.id} s={s} />)}
          </div>
        </section>
      )}

      {top.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <h2 className="text-xl font-extrabold tracking-tight">Öne çıkan maçlar</h2>
            <Link href={`/matches?day=${day}`} className="text-sm font-semibold text-primary hover:underline">
              Bütün maçlar
            </Link>
          </div>
          <div className="divide-y rounded-xl border border-border/70 bg-card p-2 shadow-soft">
            {top.map((m) => (
              <MatchRow key={m.id} m={m} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function SingleRow({ c }: { c: CouponOut }) {
  const l = c.legs[0];
  if (!l) return null;
  const fam = familyOf(l.market, l.family);
  const Icon = fam.icon;
  return (
    <li className="flex items-center gap-3 rounded-xl border border-border/70 bg-card p-3.5 shadow-soft">
      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", fam.tint)}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={matchHref(l.match_id)} className="block truncate text-[13px] text-muted-foreground hover:underline">
          {time(l.kickoff)} {l.home} – {l.away}
        </Link>
        <p className="truncate text-[15px] font-semibold">{l.label}</p>
        {l.reasons?.[0] && <p className="truncate text-xs text-muted-foreground">{l.reasons[0]}</p>}
      </div>
      <div className="shrink-0 text-right">
        <p className={cn("text-lg font-extrabold tabular", l.odds_estimated && "text-mid")}>
          {odds(l.odds)}
          {l.odds_estimated && <sup className="text-[10px]">≈</sup>}
        </p>
        <p className="text-xs text-muted-foreground tabular">{pct(l.p)}</p>
        <Strength value={l.strength} showLabel={false} className="mt-1" />
      </div>
    </li>
  );
}

export default function Page() {
  return (
    <PageShell>
      <Home />
    </PageShell>
  );
}

/** Günün planlarına (rolling / piramit / paroli) kısa geçiş. */
function PlansStrip({ day }: { day: string }) {
  const res = useLoad(() => loadPlans(), []);
  const plans = res.data?.day === day ? res.data.today : [];
  if (!plans.length) return null;
  return (
    <Link href="/kasa" className="block rounded-3xl border bg-card p-4 shadow-soft transition-shadow hover:shadow-lift">
      <div className="flex items-center justify-between">
        <div className="text-[15px] font-bold">Günün planları</div>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {plans.map((p) => (
          <div key={p.key} className="rounded-2xl bg-muted/60 p-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <span className={cn("h-2 w-2 rounded-full", PLAN_UI[p.key]?.stripe)} />
              {p.short}
            </div>
            <div className="mt-1 text-lg font-extrabold tabular">{odds(p.total_odds)}</div>
            <div className="text-[11px] text-muted-foreground">
              {p.steps.length} adım · %{Math.round(p.p_complete * 100)}
            </div>
          </div>
        ))}
      </div>
    </Link>
  );
}

/** Yıldızlanan maçlar. */
function FavStrip({ matches }: { matches: MatchSummary[] }) {
  const favs = useFavs();
  const list = matches.filter((m) => favs.includes(String(m.id)));
  if (!list.length) return null;
  return (
    <section className="rounded-3xl border bg-card p-4 shadow-soft">
      <div className="text-[15px] font-bold">Favorilerim</div>
      <ul className="mt-2 divide-y">
        {list.map((m) => (
          <li key={m.id}>
            <Link href={matchHref(m.id)} className="flex items-center gap-3 py-2">
              <span className="w-12 text-sm font-bold tabular text-muted-foreground">{time(m.kickoff)}</span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                {m.home.name} – {m.away.name}
              </span>
              {m.best_pick && (
                <span className="shrink-0 text-xs text-muted-foreground">
                  {m.best_pick.label.split(": ").pop()} <b className="text-foreground">{odds(m.best_pick.odds)}</b>
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
