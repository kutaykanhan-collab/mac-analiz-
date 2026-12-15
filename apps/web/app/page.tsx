import { Suspense } from "react";
import Link from "next/link";

import { CouponCard } from "@/components/coupon-card";
import { FilterBar } from "@/components/filter-bar";
import { MatchRow } from "@/components/match-row";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCoupons, getMatches, safe } from "@/lib/api";
import type { CouponOut, MatchSummary } from "@/lib/types";
import { dayLabel, todayIso } from "@/lib/utils";

export const dynamic = "force-dynamic";

type SP = { day?: string; risk?: string; sport?: string; market?: string };

const COUPON_FILTERS = [
  { key: "risk", label: "Risk", options: [{ value: "low", label: "Düşük" }, { value: "medium", label: "Orta" }, { value: "high", label: "Yüksek" }] },
  { key: "sport", label: "Spor", options: [{ value: "football", label: "Futbol" }, { value: "basketball", label: "Basketbol" }] },
  {
    key: "market",
    label: "Market",
    options: [
      { value: "1X2", label: "Maç sonucu" },
      { value: "OU", label: "Alt/Üst" },
      { value: "BTTS", label: "Karşılıklı gol" },
      { value: "CORNERS_OU", label: "Korner" },
      { value: "CARDS_OU", label: "Kart" },
      { value: "ML", label: "Basketbol sonuç" },
    ],
  },
];

/** Öne çıkan maçlar: tam/skor verili, derbi ya da en yüksek edge'li maçlar. */
function featured(ms: MatchSummary[]) {
  const score = (m: MatchSummary) =>
    (m.is_derby ? 2 : 0) + (m.data_quality === "rich" ? 1.5 : m.data_quality === "thin" ? 1 : 0) + Math.max(m.best_edge ?? -1, -0.2) * 5;
  return ms
    .filter((m) => m.status !== "finished" && m.data_quality && !["none", "odds_only"].includes(m.data_quality))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 8);
}

export default async function Home({ searchParams }: { searchParams: SP }) {
  const day = searchParams.day ?? todayIso();
  const [coupons, matches] = await Promise.all([
    safe(getCoupons({ ...searchParams, day }), [] as CouponOut[]),
    safe(getMatches({ day }), [] as MatchSummary[]),
  ]);
  const err = coupons.error ?? matches.error;
  const allNegative = coupons.data.length > 0 && coupons.data.every((c) => c.expected_value <= 0);
  const top = featured(matches.data);

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Günün kuponları</h1>
            <p className="text-sm text-muted-foreground">
              {dayLabel(day)} · {matches.data.length} maç analiz edildi
            </p>
          </div>
          <Suspense>
            <FilterBar filters={COUPON_FILTERS} />
          </Suspense>
        </div>

        {err && (
          <Alert tone="error" title="Veri alınamadı">
            {err}. API çalışıyor mu? (NEXT_PUBLIC_API_URL)
          </Alert>
        )}
        {allNegative && (
          <Alert tone="warn" title="Bugün model value görmüyor">
            Bütün kuponlarda beklenen değer negatif: iddaa marjı, modelin piyasadan ayrıştığı farktan büyük. Kuponlar en iyi
            olasılık/oran dengesini gösterir ama uzun vadede kâr beklenmez.
          </Alert>
        )}
        {!err && coupons.data.length === 0 && (
          <Alert title="Bu gün için kupon yok">Kuponlar her sabah 10:00 civarında üretilir. Filtreleri temizlemeyi deneyin.</Alert>
        )}

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {coupons.data.map((c) => (
            <CouponCard key={c.id} c={c} />
          ))}
        </div>
      </section>

      <section>
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Öne çıkan maçlar</CardTitle>
            <Button asChild variant="outline" size="sm">
              <Link href={`/matches?day=${day}`}>Tüm maçlar</Link>
            </Button>
          </CardHeader>
          <CardContent className="divide-y p-2">
            {top.length ? top.map((m) => <MatchRow key={m.id} m={m} />) : <p className="p-4 text-sm text-muted-foreground">Maç yok.</p>}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
