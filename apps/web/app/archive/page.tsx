"use client";

import { useSearchParams } from "next/navigation";

import Loading from "@/app/loading";
import { CouponCard } from "@/components/coupon-card";
import { FilterBar } from "@/components/filter-bar";
import { PageShell } from "@/components/page-shell";
import { SystemCard } from "@/components/system-card";
import { Alert } from "@/components/ui/alert";
import { loadArchive, loadSystemArchive, useLoad } from "@/lib/data";

const FILTERS = [
  {
    key: "range",
    label: "Dönem",
    options: [
      { value: "7", label: "Son 7 gün" },
      { value: "30", label: "Son 30 gün" },
      { value: "90", label: "Son 90 gün" },
    ],
  },
  {
    key: "status",
    label: "Durum",
    options: [
      { value: "won", label: "Tuttu" },
      { value: "lost", label: "Yattı" },
      { value: "pending", label: "Bekliyor" },
    ],
  },
  {
    key: "strategy",
    label: "Strateji",
    options: [
      { value: "guvenli", label: "Güvenli" },
      { value: "dengeli", label: "Dengeli" },
      { value: "yuksek", label: "Yüksek getiri" },
      { value: "futbol", label: "Sadece futbol" },
      { value: "basketbol", label: "Sadece basketbol" },
      { value: "karisik", label: "Karışık" },
      { value: "korner_kart", label: "Korner & kart" },
    ],
  },
];

function Archive() {
  const sp = useSearchParams();
  const range = Number(sp.get("range") ?? 30);
  const status = sp.get("status");
  const strategy = sp.get("strategy");
  const res = useLoad(() => loadArchive(range), [range]);
  const sys = useLoad(() => loadSystemArchive(range), [range]);
  if (res.loading) return <Loading />;

  const list = (res.data ?? []).filter((c) => (!status || c.status === status) && (!strategy || c.strategy === strategy));
  const settled = list.filter((c) => c.status === "won" || c.status === "lost");
  const won = settled.filter((c) => c.status === "won");
  const roi = settled.length ? (won.reduce((s, c) => s + (c.settled_odds ?? 0), 0) - settled.length) / settled.length : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Kupon arşivi</h1>
          <p className="text-sm text-muted-foreground tabular">
            {list.length} kupon · sonuçlanan {settled.length} · tutan {won.length}
            {settled.length > 0 && ` (%${((won.length / settled.length) * 100).toFixed(0)})`}
            {roi !== null && ` · sabit stake ROI ${roi > 0 ? "+" : ""}${(roi * 100).toFixed(1)}%`}
          </p>
        </div>
        <FilterBar filters={FILTERS} withDay={false} />
      </div>
      {res.error && <Alert tone="error" title="Veri alınamadı">{res.error}</Alert>}
      {!res.error && list.length === 0 && <Alert title="Kupon yok" />}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((c) => (
          <CouponCard key={c.id} c={c} showDay />
        ))}
      </div>
      {(sys.data?.length ?? 0) > 0 && !strategy && (
        <>
          <h2 className="pt-4 text-xl font-bold tracking-tight">Sistem kuponları</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sys.data?.map((s) => <SystemCard key={s.id} s={s} showDay />)}
          </div>
        </>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <PageShell>
      <Archive />
    </PageShell>
  );
}
