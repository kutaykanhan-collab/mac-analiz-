"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import Loading from "@/app/loading";
import { PageShell } from "@/components/page-shell";
import { Alert } from "@/components/ui/alert";
import { leagueHref, loadTeam, matchHref, useLoad } from "@/lib/data";
import type { FormSummary, TeamPage } from "@/lib/types";
import { cn, time } from "@/lib/utils";

const RES_UI = { G: "bg-win text-white", B: "bg-muted-foreground/60 text-white", M: "bg-loss text-white" };

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl bg-muted/60 p-3">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="text-xl font-extrabold tabular">{value}</div>
      {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function Split({ title, s }: { title: string; s: FormSummary | null }) {
  if (!s) return null;
  return (
    <div className="rounded-2xl border bg-background/70 p-3">
      <div className="text-sm font-bold">{title}</div>
      <div className="mt-1 text-xs text-muted-foreground">
        Son {s.n} maç: {s.W}G {s.D}B {s.L}M
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div>
          <div className="text-[11px] text-muted-foreground">Puan/maç</div>
          <div className="font-extrabold tabular">{s.points_avg?.toFixed(2) ?? "–"}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Attığı</div>
          <div className="font-extrabold tabular">{s.scored.toFixed(1)}</div>
        </div>
        <div>
          <div className="text-[11px] text-muted-foreground">Yediği</div>
          <div className="font-extrabold tabular">{s.conceded.toFixed(1)}</div>
        </div>
      </div>
    </div>
  );
}

const P = (x: number | null | undefined) => (x === null || x === undefined ? "–" : `%${Math.round(x)}`);
const N = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? "–" : x.toFixed(d));

function TeamView({ t }: { t: TeamPage }) {
  const prof = t.profile?.overall;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Link href="/matches" className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> Maçlar
      </Link>
      <header className="rounded-3xl border bg-card p-5 shadow-soft">
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight">{t.name}</h1>
        {t.upcoming && (
          <Link href={matchHref(t.upcoming.match_id)} className="mt-2 block rounded-2xl bg-primary/10 p-3 text-sm hover:bg-primary/15">
            <span className="text-xs font-semibold text-primary">Sıradaki maç · {time(t.upcoming.kickoff)}</span>
            <span className="block font-bold">
              {t.upcoming.home} – {t.upcoming.away}
            </span>
            {t.upcoming.competition && (
              <span className="text-xs text-muted-foreground">{t.upcoming.competition}</span>
            )}
          </Link>
        )}
        <Link href={leagueHref(t.competition_key)} className="mt-2 inline-block text-xs font-semibold text-primary hover:underline">
          Lig eğilimleri ve puan durumu
        </Link>
      </header>

      <section className="rounded-3xl border bg-card p-4 shadow-soft">
        <h2 className="font-bold">Son maçlar</h2>
        <ul className="mt-3 divide-y">
          {t.last.map((m) => (
            <li key={m.date + m.opp} className="flex items-center gap-3 py-2">
              <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold", RES_UI[m.res])}>{m.res}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">
                  {m.venue === "E" ? "Evde" : "Deplasmanda"} · {m.opp}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {m.date.slice(8, 10)}.{m.date.slice(5, 7)} {m.competition && `· ${m.competition}`}
                </div>
              </div>
              <div className="text-right tabular">
                <div className="font-extrabold">
                  {m.gf}-{m.ga}
                </div>
                {m.ht && <div className="text-[11px] text-muted-foreground">İY {m.ht}</div>}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl border bg-card p-4 shadow-soft">
        <h2 className="font-bold">Gol eğilimleri</h2>
        <p className="text-xs text-muted-foreground">Son {t.trends.n} maç</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <Tile label="1.5 Üst" value={P(t.trends.over15)} />
          <Tile label="2.5 Üst" value={P(t.trends.over25)} />
          <Tile label="3.5 Üst" value={P(t.trends.over35)} />
          <Tile label="Karşılıklı gol" value={P(t.trends.btts)} />
          <Tile label="Gol yemedi" value={P(t.trends.clean_sheet)} />
          <Tile label="Gol atamadı" value={P(t.trends.failed_to_score)} />
        </div>
        {t.trends.ht_goals_avg !== null && (
          <p className="mt-2 text-xs text-muted-foreground">İlk yarılarda maç başı {t.trends.ht_goals_avg.toFixed(1)} gol.</p>
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <Split title="Genel" s={t.overall} />
        <Split title="İç saha" s={t.home} />
        <Split title="Deplasman" s={t.away} />
      </section>

      {prof && (prof.corners_for !== null || prof.shots_for !== null) && (
        <section className="rounded-3xl border bg-card p-4 shadow-soft">
          <h2 className="font-bold">Oyun istatistikleri</h2>
          <p className="text-xs text-muted-foreground">Maç başı ortalama (lehine / aleyhine)</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile label="Korner" value={`${N(prof.corners_for)} / ${N(prof.corners_against)}`} />
            <Tile label="Şut" value={`${N(prof.shots_for)} / ${N(prof.shots_against)}`} />
            <Tile label="İsabetli şut" value={`${N(prof.sot_for)} / ${N(prof.sot_against)}`} />
            <Tile label="Kart" value={`${N(prof.cards_for)} / ${N(prof.cards_against)}`} />
          </div>
        </section>
      )}
    </div>
  );
}

function Team() {
  const id = useSearchParams().get("id") ?? "";
  const res = useLoad(() => (id ? loadTeam(id) : Promise.resolve(null)), [id]);
  if (res.loading) return <Loading />;
  if (!res.data)
    return (
      <Alert title="Takım bulunamadı">Takım sayfaları yalnızca günün bültenindeki takımlar için hazırlanır.</Alert>
    );
  return <TeamView t={res.data} />;
}

export default function Page() {
  return (
    <PageShell>
      <Team />
    </PageShell>
  );
}
