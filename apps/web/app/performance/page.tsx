"use client";

import Loading from "@/app/loading";
import { CalibrationChart, HitRateChart } from "@/components/performance-charts";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadPerformance, useLoad } from "@/lib/data";
import type { AccRow } from "@/lib/types";
import { cn, odds, pct, signedPct } from "@/lib/utils";

export default function PerformancePage() {
  const res = useLoad(() => loadPerformance(120), []);
  if (res.loading) return <Loading />;
  if (!res.data) return <Alert tone="error" title="Veri alınamadı">{res.error ?? "Henüz performans verisi yok."}</Alert>;
  const p = res.data;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Model performansı</h1>
        <p className="text-sm text-muted-foreground">
          {p.since} tarihinden bu yana · {p.total_predictions} sonuçlanmış tahmin
          {p.brier !== null && ` · Brier skoru ${p.brier.toFixed(3)}`}
        </p>
      </div>

      {p.clv && (
        <Card>
          <CardHeader>
            <CardTitle>Kapanış oranı karşılaştırması (CLV)</CardTitle>
            <CardDescription>
              Önerdiğimiz oran, maç başlamadan önceki son orandan yüksekse piyasadan önce doğru tarafı bulmuşuz demektir.
              Uzun vadede kârlılığın en güvenilir erken göstergesidir.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {p.clv.n === 0 ? (
              <p className="text-sm text-muted-foreground">
                Henüz veri yok. Oran geçmişi bugünden itibaren kaydediliyor; ilk sonuçlar maçlar başladıkça gelecek.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-muted/60 p-3">
                  <div className="text-[11px] text-muted-foreground">Ortalama fark</div>
                  <div className={cn("text-2xl font-extrabold tabular", (p.clv.avg ?? 0) >= 0 ? "text-win" : "text-loss")}>
                    {signedPct(p.clv.avg)}
                  </div>
                </div>
                <div className="rounded-2xl bg-muted/60 p-3">
                  <div className="text-[11px] text-muted-foreground">Kapanışı yenen</div>
                  <div className="text-2xl font-extrabold tabular">{pct(p.clv.beat, 0)}</div>
                </div>
                <div className="rounded-2xl bg-muted/60 p-3">
                  <div className="text-[11px] text-muted-foreground">Seçim</div>
                  <div className="text-2xl font-extrabold tabular">{p.clv.n}</div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {p.legs && p.legs.by_family.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Seçimler tutuyor mu?</CardTitle>
            <CardDescription>
              Kuponlardaki seçimlerin gerçek isabeti ile modelin beklediği isabet. Çubuk gerçek, çizgi beklenen.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-2">
            <AccTable title="Market türüne göre" rows={p.legs.by_family} name={(k) => FAMILY_NAMES[k] ?? k} />
            <AccTable title="Güç göstergesine göre" rows={p.legs.by_strength} name={(k) => `Güç ${k}`} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Strateji bazında</CardTitle>
          <CardDescription>ROI: her kupona 1 birim yatırıldığında birim başına kâr/zarar</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm tabular">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="py-2 text-left font-normal">Strateji</th>
                <th className="text-right font-normal">Kupon</th>
                <th className="text-right font-normal">Sonuçlanan</th>
                <th className="text-right font-normal">Tutan</th>
                <th className="text-right font-normal">Tutma</th>
                <th className="text-right font-normal">Beklenen</th>
                <th className="text-right font-normal">Ort. oran</th>
                <th className="text-right font-normal">ROI</th>
              </tr>
            </thead>
            <tbody>
              {p.strategies.map((s) => (
                <tr key={s.strategy} className="border-b last:border-0">
                  <td className="py-1.5 font-medium">{s.name}</td>
                  <td className="text-right">{s.coupons}</td>
                  <td className="text-right">{s.settled}</td>
                  <td className="text-right">{s.won}</td>
                  <td className="text-right">{pct(s.hit_rate, 1)}</td>
                  <td className="text-right text-muted-foreground">{pct(s.expected_hit_rate, 1)}</td>
                  <td className="text-right">{odds(s.avg_odds)}</td>
                  <td className={cn("text-right font-semibold", (s.roi_flat ?? 0) > 0 ? "text-win" : "text-loss")}>
                    {signedPct(s.roi_flat)}
                  </td>
                </tr>
              ))}
              {!p.strategies.length && (
                <tr>
                  <td colSpan={8} className="py-4 text-center text-muted-foreground">
                    Henüz kupon yok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {(p.systems?.length ?? 0) > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Sistem kuponları</CardTitle>
            <CardDescription>ROI: kolon başına 1 birim yatırıldığında yatırılan birim başına kâr/zarar</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-sm tabular">
              <thead className="text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 text-left font-normal">Sistem</th>
                  <th className="text-right font-normal">Kupon</th>
                  <th className="text-right font-normal">Sonuçlanan</th>
                  <th className="text-right font-normal">Bir şey döndü</th>
                  <th className="text-right font-normal">Kâr etti</th>
                  <th className="text-right font-normal">Beklenen ROI</th>
                  <th className="text-right font-normal">ROI</th>
                </tr>
              </thead>
              <tbody>
                {p.systems?.map((s) => (
                  <tr key={s.key} className="border-b last:border-0">
                    <td className="py-1.5 font-medium">{s.name}</td>
                    <td className="text-right">{s.count}</td>
                    <td className="text-right">{s.settled}</td>
                    <td className="text-right">{s.any_return}</td>
                    <td className="text-right">{s.profit}</td>
                    <td className="text-right text-muted-foreground">{signedPct(s.expected_roi)}</td>
                    <td className={cn("text-right font-semibold", (s.roi ?? 0) > 0 ? "text-win" : "text-loss")}>{signedPct(s.roi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tutma oranı: beklenen ve gerçekleşen</CardTitle>
            <CardDescription>Model iyi kalibre ise iki çubuk birbirine yakın olur</CardDescription>
          </CardHeader>
          <CardContent>
            <HitRateChart rows={p.strategies} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Olasılık kalibrasyonu</CardTitle>
            <CardDescription>1X2, Alt/Üst, KG, çifte şans ve basketbol sonuç tahminleri; kesikli çizgi ideal</CardDescription>
          </CardHeader>
          <CardContent>
            <CalibrationChart rows={p.calibration} />
          </CardContent>
        </Card>
      </div>
      <Alert title="Nasıl okunur?">
        Gerçekleşen tutma oranı beklenenin belirgin altındaysa model aşırı iyimserdir: admin panelinden model ağırlığını
        düşürün. Birkaç yüz sonuçlanmış tahmin olmadan sonuçlar büyük ölçüde şanstır.
      </Alert>
    </div>
  );
}

const FAMILY_NAMES: Record<string, string> = {
  result: "Maç sonucu",
  goals: "Gol (Alt/Üst)",
  btts: "Karşılıklı gol",
  corners: "Korner",
  cards: "Kart",
  shots: "Şut",
  first_half: "İlk yarı",
  handicap: "Handikap",
  "1X2": "Maç sonucu",
  OU: "Gol (Alt/Üst)",
  ML: "Basketbol MS",
  TOTAL: "Toplam sayı",
  SPREAD: "Handikap",
};

function AccTable({ title, rows, name }: { title: string; rows: AccRow[]; name: (k: string) => string }) {
  return (
    <div>
      <p className="mb-2 text-sm font-bold">{title}</p>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.key}>
            <div className="flex justify-between text-xs">
              <span className="font-semibold">{name(r.key)}</span>
              <span className="tabular text-muted-foreground">
                %{Math.round(r.hit * 100)} / beklenen %{Math.round(r.expected * 100)} · {r.n}
              </span>
            </div>
            <div className="relative mt-1 h-2.5 rounded-full bg-muted">
              <div
                className={cn("h-2.5 rounded-full", r.hit >= r.expected ? "bg-win" : "bg-loss")}
                style={{ width: `${Math.min(100, r.hit * 100)}%` }}
              />
              <div className="absolute top-[-3px] h-4 w-0.5 bg-foreground" style={{ left: `${Math.min(100, r.expected * 100)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
