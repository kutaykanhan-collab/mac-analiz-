import { Suspense } from "react";

import { FilterBar } from "@/components/filter-bar";
import { MatchRow } from "@/components/match-row";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCompetitions, getMatches, safe } from "@/lib/api";
import type { CompetitionOut, MatchSummary } from "@/lib/types";
import { todayIso } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Maçlar" };

type SP = { day?: string; sport?: string; competition?: string; quality?: string; q?: string };

export default async function MatchesPage({ searchParams }: { searchParams: SP }) {
  const day = searchParams.day ?? todayIso();
  const [matches, comps] = await Promise.all([
    safe(getMatches({ ...searchParams, day }), [] as MatchSummary[]),
    safe(getCompetitions(day), [] as CompetitionOut[]),
  ]);

  // Lige göre grupla
  const groups = new Map<string, MatchSummary[]>();
  for (const m of matches.data) {
    const g = groups.get(m.competition) ?? [];
    g.push(m);
    groups.set(m.competition, g);
  }

  const filters = [
    { key: "sport", label: "Spor", options: [{ value: "football", label: "Futbol" }, { value: "basketball", label: "Basketbol" }] },
    {
      key: "quality",
      label: "Veri",
      options: [
        { value: "rich", label: "Tam veri" },
        { value: "thin", label: "Skor verisi" },
        { value: "cold", label: "Az veri" },
        { value: "odds_only", label: "Yalnızca oran" },
        { value: "none", label: "Analiz yok" },
      ],
    },
    {
      key: "competition",
      label: "Lig",
      options: comps.data
        .filter((c) => !searchParams.sport || c.sport === searchParams.sport)
        .map((c) => ({ value: c.key, label: c.name })),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Maçlar</h1>
        <Suspense>
          <FilterBar filters={filters} withSearch />
        </Suspense>
      </div>
      {matches.error && <Alert tone="error" title="Veri alınamadı">{matches.error}</Alert>}
      <p className="text-sm text-muted-foreground">{matches.data.length} maç</p>
      <div className="space-y-4">
        {[...groups.entries()].map(([comp, ms]) => (
          <Card key={comp}>
            <CardHeader className="pb-0">
              <CardTitle className="text-sm text-muted-foreground">{comp}</CardTitle>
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
