"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";

import Loading from "@/app/loading";
import { FilterBar } from "@/components/filter-bar";
import { MatchRow } from "@/components/match-row";
import { OddsMoves } from "@/components/odds-moves";
import { UpsetAlerts } from "@/components/upset-alerts";
import { PageShell } from "@/components/page-shell";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadDay, useDefaultDay, useLoad } from "@/lib/data";
import type { MatchSummary } from "@/lib/types";

const QUALITY_OPTS = [
  { value: "rich", label: "Tam veri" },
  { value: "thin", label: "Skor verisi" },
  { value: "cold", label: "Az veri" },
  { value: "odds_only", label: "Yalnızca oran" },
  { value: "none", label: "Analiz yok" },
];

function Matches() {
  const sp = useSearchParams();
  const defDay = useDefaultDay();
  const day = sp.get("day") ?? defDay;
  const res = useLoad(() => (day ? loadDay(day) : Promise.resolve(null)), [day]);

  const sport = sp.get("sport");
  const comp = sp.get("competition");
  const quality = sp.get("quality");
  const q = sp.get("q")?.toLocaleLowerCase("tr");

  const all = res.data?.matches ?? [];
  const list = all.filter(
    (m) =>
      (!sport || m.sport === sport) &&
      (!comp || m.competition_key === comp) &&
      (!quality || m.data_quality === quality) &&
      (!q || `${m.home.name} ${m.away.name} ${m.competition}`.toLocaleLowerCase("tr").includes(q)),
  );

  const comps = useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of all) if (!sport || m.sport === sport) seen.set(m.competition_key, m.competition);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], "tr")).map(([value, label]) => ({ value, label }));
  }, [all, sport]);

  const groups = new Map<string, MatchSummary[]>();
  for (const m of list) groups.set(m.competition, [...(groups.get(m.competition) ?? []), m]);

  if (!day || res.loading) return <Loading />;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold tracking-tight">Maçlar</h1>
          <Link href="/ligler" className="rounded-full border bg-card px-3 py-1.5 text-sm font-semibold shadow-soft">
            Lig eğilimleri
          </Link>
        </div>
        <FilterBar
          defaultDay={day}
          withSearch
          filters={[
            { key: "sport", label: "Spor", options: [{ value: "football", label: "Futbol" }, { value: "basketball", label: "Basketbol" }] },
            { key: "quality", label: "Veri", options: QUALITY_OPTS },
            { key: "competition", label: "Lig", options: comps },
          ]}
        />
      </div>
      {res.error && <Alert tone="error" title="Veri alınamadı">{res.error}</Alert>}
      {!res.error && all.length === 0 && <Alert title="Bu gün için maç listesi yok">Geçmiş günlerde yalnızca kuponlar saklanır.</Alert>}
      {!sport && !comp && !q && <UpsetAlerts alerts={res.data?.upsets ?? []} />}
      {!sport && !comp && !q && <OddsMoves moves={res.data?.moves ?? []} />}
      <p className="text-sm text-muted-foreground">{list.length} maç</p>
      <div className="space-y-4">
        {[...groups.entries()].map(([name, ms]) => (
          <Card key={name}>
            <CardHeader className="pb-0">
              <CardTitle className="text-sm text-muted-foreground">{name}</CardTitle>
            </CardHeader>
            <CardContent className="divide-y p-2">
              {ms.map((m) => (
                <MatchRow key={m.id} m={m} />
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <PageShell>
      <Matches />
    </PageShell>
  );
}
