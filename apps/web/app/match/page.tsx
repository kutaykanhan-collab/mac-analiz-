"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Flame } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import Loading from "@/app/loading";
import { FavButton } from "@/components/fav-button";
import { DistributionChart } from "@/components/match/distribution-chart";
import { H2H } from "@/components/match/form-panel";
import { FormCompare, LastFive } from "@/components/match/form-compare";
import { MarketTable } from "@/components/match/market-table";
import { OddsHistory } from "@/components/match/odds-history";
import { RecommendationHero, RecommendationSmall } from "@/components/match/recommendation";
import { ScoreMatrix } from "@/components/match/score-matrix";
import { PageShell } from "@/components/page-shell";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProbBar } from "@/components/ui/prob-bar";
import { leagueHref, loadMatch, teamHref, useLoad } from "@/lib/data";
import type { Analysis, MatchSummary } from "@/lib/types";
import { dayLabel, pct, time } from "@/lib/utils";

function Header({ m, a }: { m: MatchSummary; a: Analysis | null }) {
  const isFb = m.sport === "football";
  const finished = m.status === "finished" && m.home_score !== null;
  return (
    <section className="rounded-xl border border-border/70 bg-card p-5 shadow-soft sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground">
        <Link href={leagueHref(m.competition_key)} className="truncate hover:underline">
          {m.competition}
        </Link>
        <span className="flex items-center gap-2">
          {m.is_derby && (
            <span className="flex items-center gap-1 rounded-full bg-mid/15 px-2 py-0.5 font-semibold text-mid">
              <Flame className="h-3.5 w-3.5" /> Derbi
            </span>
          )}
          {dayLabel(m.kickoff)}
          <FavButton id={String(m.id)} className="-my-1 -mr-1.5" />
        </span>
      </div>
      <div className="mt-5 grid grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
        <Link href={teamHref(String(m.home.id))} className="text-[19px] font-extrabold leading-tight tracking-tight underline-offset-4 hover:underline sm:text-2xl">
          {m.home.name}
        </Link>
        <div className="min-w-[84px]">
          {finished ? (
            <p className="text-[34px] font-extrabold leading-none tabular">
              {m.home_score} - {m.away_score}
            </p>
          ) : (
            <p className="text-[28px] font-extrabold leading-none tabular">{time(m.kickoff)}</p>
          )}
        </div>
        <Link href={teamHref(String(m.away.id))} className="text-[19px] font-extrabold leading-tight tracking-tight underline-offset-4 hover:underline sm:text-2xl">
          {m.away.name}
        </Link>
      </div>
      {m.p_home !== null && (
        <div className="mt-6 space-y-1.5">
          <ProbBar
            className="h-2.5"
            parts={[
              { value: m.p_home ?? 0, className: "bg-primary", label: m.home.name },
              { value: m.p_draw ?? 0, className: "bg-muted-foreground/40", label: "Beraberlik" },
              { value: m.p_away ?? 0, className: "bg-cyan", label: m.away.name },
            ]}
          />
          <div className="flex justify-between text-[13px] tabular">
            <span className="font-semibold text-primary">Ev {pct(m.p_home)}</span>
            {m.p_draw !== null && <span className="text-muted-foreground">Beraberlik {pct(m.p_draw)}</span>}
            <span className="font-semibold text-cyan">Dep {pct(m.p_away)}</span>
          </div>
        </div>
      )}
      {a?.exp_home !== null && a?.exp_home !== undefined && isFb && (
        <p className="mt-3 text-center text-[13px] text-muted-foreground">
          Beklenen skor eğilimi {a.exp_home.toFixed(1)} – {a.exp_away?.toFixed(1)} gol
        </p>
      )}
    </section>
  );
}

function MatchView() {
  const id = useSearchParams().get("id") ?? "";
  const res = useLoad(() => (id ? loadMatch(id) : Promise.resolve(null)), [id]);
  if (res.loading) return <Loading />;
  if (res.error) return <Alert tone="error" title="Maç yüklenemedi">{res.error}</Alert>;
  const d = res.data;
  if (!d)
    return (
      <Alert title="Maç bulunamadı">
        Maç detayları yalnızca güncel bülten için saklanır.{" "}
        <Link href="/" className="underline">
          Ana sayfaya dön
        </Link>
      </Alert>
    );
  const { match: m, analysis: a } = d;
  const home = m.home.name;
  const away = m.away.name;
  const recs = a?.recommendations ?? [];
  const [best, ...rest] = recs;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href={`/matches?day=${m.kickoff.slice(0, 10)}`}
        className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" /> Maçlar
      </Link>

      <Header m={m} a={a} />

      {!a || a.data_quality === "none" ? (
        <Alert title="Bu maç için analiz yok">{a?.notes.join(" ") || "Takımlar için yeterli geçmiş veri ya da oran yok."}</Alert>
      ) : (
        <>
          {best ? (
            <>
              <RecommendationHero r={best} m={m} />
              {rest.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-lg font-extrabold tracking-tight">Diğer mantıklı seçenekler</h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {rest.map((r) => (
                      <RecommendationSmall key={r.label} r={r} m={m} />
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : (
            <Alert title="Bu maç için öneri yok">
              {a.profiles
                ? "Form ve istatistiklerin güçlü desteklediği, oranı 1.45 ve üstü bir seçenek bulunamadı. Bu maçı oynamamak da bir seçenek."
                : "Takımların son maç istatistikleri yetersiz; öneri yalnızca güçlü istatistik desteği olduğunda verilir."}
            </Alert>
          )}

          {m.sport === "football" && a.score_matrix && (
            <Link
              href={`/farkli?id=${encodeURIComponent(String(m.id))}`}
              className="flex items-center justify-between rounded-2xl border border-safe/30 bg-safe/5 px-4 py-3 text-sm font-semibold"
            >
              <span>Bütün marketler ve farklı kombinler (korner, şut, kart, dakika, kombo)</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          )}

          {(a.insights?.length ?? 0) > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Maç öncesi notlar</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2.5">
                  {a.insights?.map((t) => (
                    <li key={t} className="flex gap-2.5 text-[15px] leading-snug">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {a.profiles && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Form karşılaştırması</CardTitle>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <LastFive name={`${home}, son 5 maç`} f={a.form?.home ?? null} />
                  <LastFive name={`${away}, son 5 maç`} f={a.form?.away ?? null} />
                </div>
                <FormCompare a={a} home={home} away={away} />
              </CardContent>
            </Card>
          )}

          {a.h2h.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Aralarındaki son maçlar</CardTitle>
              </CardHeader>
              <CardContent>
                <H2H rows={a.h2h} />
              </CardContent>
            </Card>
          )}

          <details className="group rounded-xl border border-border/70 bg-card shadow-soft">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-5 text-[15px] font-bold">
              Tüm olasılıklar ve dağılımlar
              <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
            </summary>
            <div className="space-y-8 border-t border-border/60 p-5">
              <MarketTable markets={a.markets} home={home} away={away} matchId={String(m.id)} kickoff={m.kickoff} />
              {m.sport === "football" && a.score_matrix && (
                <div>
                  <p className="mb-2 text-sm font-bold">Skor olasılıkları</p>
                  <ScoreMatrix m={a.score_matrix} home={home} away={away} />
                </div>
              )}
              {a.distributions.length > 0 && (
                <div className="grid gap-6 md:grid-cols-2">
                  {a.distributions.map((x) => (
                    <DistributionChart key={x.stat} d={x} />
                  ))}
                </div>
              )}
              {d.odds_history.length > 1 && (
                <div>
                  <p className="mb-2 text-sm font-bold">Oran hareketi</p>
                  <OddsHistory points={d.odds_history} />
                </div>
              )}
              <ul className="space-y-1 text-[13px] text-muted-foreground">
                {a.factors.map((f, i) => (
                  <li key={`f${i}`}>
                    {f.name}: {f.reason} (×{f.multiplier.toFixed(2)})
                  </li>
                ))}
                {a.notes.map((n, i) => (
                  <li key={`n${i}`}>{n}</li>
                ))}
              </ul>
            </div>
          </details>
        </>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <PageShell>
      <MatchView />
    </PageShell>
  );
}
