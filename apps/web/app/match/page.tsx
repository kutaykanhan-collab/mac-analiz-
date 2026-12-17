"use client";

import { Flame } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import Loading from "@/app/loading";
import { QualityBadge } from "@/components/badges";
import { DistributionChart } from "@/components/match/distribution-chart";
import { FormPanel, H2H } from "@/components/match/form-panel";
import { MarketTable } from "@/components/match/market-table";
import { OddsHistory } from "@/components/match/odds-history";
import { ProfilePanel } from "@/components/match/profile-panel";
import { ScoreMatrix } from "@/components/match/score-matrix";
import { PageShell } from "@/components/page-shell";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProbBar } from "@/components/ui/prob-bar";
import { loadMatch, useLoad } from "@/lib/data";
import type { Analysis, MarketPrediction } from "@/lib/types";
import { dayLabel, pct, time } from "@/lib/utils";

function find(a: Analysis, market: string, sel: string, line: number | null = null): MarketPrediction | undefined {
  return a.markets.find((m) => m.market === market && m.selection === sel && (line === null || m.line === line));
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
        Maç detayları yalnızca güncel bülten için saklanır. <Link href="/" className="underline">Ana sayfaya dön</Link>
      </Alert>
    );
  const { match: m, analysis: a } = d;
  const isFb = m.sport === "football";
  const home = m.home.name;
  const away = m.away.name;

  return (
    <div className="space-y-4">
      <Link href={`/matches?day=${m.kickoff.slice(0, 10)}`} className="text-sm text-muted-foreground hover:text-foreground">
        ← Maçlar
      </Link>

      {/* Başlık */}
      <Card>
        <CardContent className="space-y-4 pt-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{m.competition}</span>
            <span>·</span>
            <span>
              {dayLabel(m.kickoff)} {time(m.kickoff)}
            </span>
            <QualityBadge q={m.data_quality} />
            {m.is_derby && (
              <Badge tone="weak">
                <Flame className="h-3 w-3" /> Derbi
              </Badge>
            )}
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 text-center">
            <p className="text-lg font-semibold sm:text-2xl">{home}</p>
            <div className="tabular">
              {m.status === "finished" && m.home_score !== null ? (
                <p className="text-3xl font-bold">
                  {m.home_score} - {m.away_score}
                </p>
              ) : a?.exp_home !== null && a?.exp_home !== undefined ? (
                <div>
                  <p className="text-2xl font-bold">
                    {isFb ? a.exp_home.toFixed(2) : a.exp_home.toFixed(0)} – {isFb ? a.exp_away?.toFixed(2) : a.exp_away?.toFixed(0)}
                  </p>
                  <p className="text-xs text-muted-foreground">{isFb ? "gol beklentisi" : "beklenen sayı"}</p>
                </div>
              ) : (
                <p className="text-xl text-muted-foreground">vs</p>
              )}
            </div>
            <p className="text-lg font-semibold sm:text-2xl">{away}</p>
          </div>
          {m.p_home !== null && (
            <div className="space-y-1">
              <ProbBar
                className="h-3"
                parts={[
                  { value: m.p_home ?? 0, className: "bg-primary", label: home },
                  { value: m.p_draw ?? 0, className: "bg-muted-foreground/50", label: "Beraberlik" },
                  { value: m.p_away ?? 0, className: "bg-sky-500", label: away },
                ]}
              />
              <div className="flex justify-between text-sm tabular">
                <span>{pct(m.p_home)}</span>
                {m.p_draw !== null && <span className="text-muted-foreground">X {pct(m.p_draw)}</span>}
                <span>{pct(m.p_away)}</span>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {!a || a.data_quality === "none" ? (
        <Alert title="Bu maç için analiz yok">{a?.notes.join(" ") || "Veri ya da oran bulunamadı."}</Alert>
      ) : (
        <>
          {/* Özet kutular */}
          {isFb && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["2.5 Üst", find(a, "OU", "Üst", 2.5)],
                ["KG Var", find(a, "BTTS", "Var")],
                ["İY 0.5 Üst", find(a, "HT_OU", "Üst", 0.5)],
                ["3.5 Üst", find(a, "OU", "Üst", 3.5)],
              ].map(([label, mk]) => (
                <Card key={label as string}>
                  <CardContent className="pt-4">
                    <p className="text-2xl font-bold tabular">{pct((mk as MarketPrediction | undefined)?.p_final)}</p>
                    <p className="text-xs text-muted-foreground">{label as string}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
            <Card>
              <CardHeader>
                <CardTitle>Marketler</CardTitle>
                <CardDescription>Model, marjı temizlenmiş piyasa ve ikisinin karışımı (nihai)</CardDescription>
              </CardHeader>
              <CardContent>
                <MarketTable markets={a.markets} home={home} away={away} />
              </CardContent>
            </Card>

            <div className="space-y-4">
              {isFb && a.score_matrix && (
                <Card>
                  <CardHeader>
                    <CardTitle>Skor olasılıkları</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <ScoreMatrix m={a.score_matrix} home={home} away={away} />
                    <div className="flex flex-wrap gap-1">
                      {a.top_scores.slice(0, 5).map(([s, p]) => (
                        <Badge key={s} tone="outline">
                          {s} · {pct(p, 1)}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
              <Card>
                <CardHeader>
                  <CardTitle>Neden bu tahmin?</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  {a.factors.length > 0 && (
                    <ul className="space-y-1">
                      {a.factors.map((f, i) => (
                        <li key={i} className="flex justify-between gap-2">
                          <span>
                            <b>{f.name}</b> <span className="text-muted-foreground">— {f.reason}</span>
                          </span>
                          <span className="tabular text-muted-foreground">×{f.multiplier.toFixed(2)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                    {a.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">Model versiyonu: {a.model_version}</p>
                </CardContent>
              </Card>
            </div>
          </div>

          {a.distributions.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Korner, kart ve şut dağılımları</CardTitle>
                <CardDescription>Toplam sayının olasılık dağılımı; gölgeli alan olasılığın %60&apos;ını kapsar</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-6 md:grid-cols-2">
                {a.distributions.map((x) => (
                  <DistributionChart key={x.stat} d={x} />
                ))}
              </CardContent>
            </Card>
          )}

          {a.profiles && (
            <Card>
              <CardHeader>
                <CardTitle>Takım istatistikleri</CardTitle>
                <CardDescription>Son maç ortalamaları; kupon gerekçeleri bu tablodan gelir</CardDescription>
              </CardHeader>
              <CardContent>
                <ProfilePanel a={a} home={home} away={away} />
              </CardContent>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Form</CardTitle>
              </CardHeader>
              <CardContent>
                <FormPanel a={a} home={home} away={away} />
              </CardContent>
            </Card>
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Aralarındaki maçlar</CardTitle>
                </CardHeader>
                <CardContent>
                  <H2H rows={a.h2h} />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Oran hareketi</CardTitle>
                </CardHeader>
                <CardContent>
                  <OddsHistory points={d.odds_history} />
                </CardContent>
              </Card>
            </div>
          </div>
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
