import { CalibrationChart, HitRateChart } from "@/components/performance-charts";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getPerformance, safe } from "@/lib/api";
import { cn, odds, pct, signedPct } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Performans" };

export default async function PerformancePage({ searchParams }: { searchParams: { days?: string } }) {
  const days = Number(searchParams.days ?? 90);
  const res = await safe(getPerformance(days), null);
  if (!res.data) return <Alert tone="error" title="Veri alınamadı">{res.error}</Alert>;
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
