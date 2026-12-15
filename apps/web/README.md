# apps/web: Next.js arayüzü

Next.js 14 (App Router), TypeScript (strict), Tailwind CSS, shadcn/ui tarzı bileşenler ve Recharts kullanır. Varsayılan tema koyu, arayüz mobil uyumlu.

```bash
cp ../../.env.example .env.local   # NEXT_PUBLIC_API_URL
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run gen:types  # API çalışırken OpenAPI şemasından lib/openapi.d.ts üretir
```

| Sayfa | İçerik |
|---|---|
| `/` | Günün kuponları (risk, spor ve market filtresi) ve öne çıkan maçlar |
| `/matches` | Bültenin tamamı: lige göre gruplu; spor, lig ve veri kalitesi filtresi; arama |
| `/matches/[id]` | Olasılıklar, market tablosu (model / piyasa / nihai / value), skor ısı haritası, korner-kart-şut dağılımları, form, H2H, oran hareketi, tahminin gerekçesi |
| `/archive` | Geçmiş kuponlar ve sonuçları |
| `/performance` | Strateji bazında tutma oranı ve ROI, olasılık kalibrasyonu |
| `/admin` | İşleri tetikleme, manuel kupon, model parametreleri (versiyonlu), API anahtarları |

**Ortam değişkenleri**
- `NEXT_PUBLIC_API_URL`: tarayıcının erişeceği API adresi.
- `API_URL` (opsiyonel): sunucu tarafında kullanılan iç adres, ör. Docker'da `http://api:8000`.
