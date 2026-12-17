"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import Loading from "@/app/loading";
import { CouponCard } from "@/components/coupon-card";
import { FilterBar } from "@/components/filter-bar";
import { MatchRow } from "@/components/match-row";
import { PageShell } from "@/components/page-shell";
import { SystemCard } from "@/components/system-card";
import { UpdatedAt } from "@/components/updated-at";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadDay, useDefaultDay, useLoad } from "@/lib/data";
import type { CouponOut, MatchSummary } from "@/lib/types";
import { dayLabel } from "@/lib/utils";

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

/** Öne çıkan maçlar: derbiler, veri kalitesi yüksek ve value'su olan maçlar. */
function featured(ms: MatchSummary[]) {
  const score = (m: MatchSummary) =>
    (m.is_derby ? 2 : 0) + (m.data_quality === "rich" ? 1.5 : m.data_quality === "thin" ? 1 : 0) + Math.max(m.best_edge ?? -1, -0.2) * 5;
  return ms
    .filter((m) => m.status !== "finished" && m.data_quality && !["none", "odds_only"].includes(m.data_quality))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 8);
}

function filterCoupons(cs: CouponOut[], sp: URLSearchParams) {
  const risk = sp.get("risk");
  const sport = sp.get("sport");
  const market = sp.get("market");
  return cs.filter(
    (c) =>
      (!risk || c.risk === risk) &&
      (!sport || c.legs.every((l) => l.sport === sport)) &&
      (!market || c.legs.some((l) => l.market === market)),
  );
}

function Home() {
  const sp = useSearchParams();
  const defDay = useDefaultDay();
  const day = sp.get("day") ?? defDay;
  const res = useLoad(() => (day ? loadDay(day) : Promise.resolve(null)), [day]);
  if (!day || res.loading) return <Loading />;

  const data = res.data;
  const coupons = filterCoupons(data?.coupons ?? [], sp);
  const allNegative = coupons.length > 0 && coupons.every((c) => c.expected_value <= 0);
  const top = featured(data?.matches ?? []);

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Günün kuponları</h1>
            <p className="text-sm text-muted-foreground">
              {dayLabel(day)}
              {data?.matches.length ? ` · ${data.matches.length} maç analiz edildi` : ""}
            </p>
            <UpdatedAt />
          </div>
          <FilterBar filters={COUPON_FILTERS} defaultDay={day} />
        </div>

        {res.error && (
          <Alert tone="error" title="Veri alınamadı">
            {res.error}
          </Alert>
        )}
        {allNegative && (
          <Alert tone="warn" title="Bugün model value görmüyor">
            Bütün kuponlarda beklenen değer negatif: iddaa marjı, modelin piyasadan ayrıştığı farktan büyük. Kuponlar en iyi
            olasılık/oran dengesini gösterir ama uzun vadede kâr beklenmez.
          </Alert>
        )}
        {!res.error && coupons.length === 0 && (
          <Alert title="Bu gün için kupon yok">Kuponlar her sabah üretilir. Filtreleri temizlemeyi ya da başka bir günü deneyin.</Alert>
        )}

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {coupons.map((c) => (
            <CouponCard key={c.id} c={c} />
          ))}
        </div>
      </section>

      {(data?.systems?.length ?? 0) > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight">Sistem kuponları</h2>
            <p className="text-sm text-muted-foreground">
              20, 30 ve 40 oranlı 4 maçlık kuponlar, sistem 2-3-4 ile oynanır: bir maç yatsa da bazı kolonlar kazanabilir.
            </p>
          </div>
          <Alert tone="warn" title="Sistem, kaybı azaltmaz; dağıtır">
            Sistem her kolonun beklenen değerini değiştirmez. iddaa marjı (~%23) her kolonda birikir, bu yüzden beklenen dönüş
            yatırımın altında kalır. Yalnızca eğlence bütçesiyle oyna.
          </Alert>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {data?.systems?.map((s) => <SystemCard key={s.id} s={s} />)}
          </div>
        </section>
      )}

      {top.length > 0 && (
        <section>
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <CardTitle>Öne çıkan maçlar</CardTitle>
              <Button asChild variant="outline" size="sm">
                <Link href={`/matches?day=${day}`}>Tüm maçlar</Link>
              </Button>
            </CardHeader>
            <CardContent className="divide-y p-2">
              {top.map((m) => (
                <MatchRow key={m.id} m={m} />
              ))}
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <PageShell>
      <Home />
    </PageShell>
  );
}
