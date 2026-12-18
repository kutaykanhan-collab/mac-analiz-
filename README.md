# Spor Analiz & Günlük Kupon Platformu

Günün bültenindeki **bütün futbol ve basketbol maçlarını** istatistiksel modellerle analiz eden ve her gün farklı risk seviyelerinde kupon önerileri üreten web platformu. Model açıklanabilir: her olasılığın nereden geldiği, hangi düzeltmenin uygulandığı ve piyasayla farkı görünür. Derin öğrenme yoktur. Ücretli API gerektirmez.

> **Önemli:** Hiçbir model kazanç garantisi vermez. iddaa oranlarındaki marj yüksektir (1X2'de genelde %15-20). Bu yüzden kuponların çoğunda beklenen değer negatif çıkar. Platform bunu gizlemez: kuponda beklenen değer negatifse Kelly önerisi 0'dır ve gerekçede açıkça yazar. Sorumlu oyna. 18 yaş altı bahis oynayamaz.

## İçindekiler
- [Mimari](#mimari)
- [Kurulum](#kurulum)
- [Veri kaynakları ve API anahtarları](#veri-kaynakları-ve-api-anahtarları)
- [Model nasıl çalışır](#model-nasıl-çalışır)
- [Kuponlar nasıl üretilir](#kuponlar-nasıl-üretilir)
- [Zamanlanmış işler](#zamanlanmış-işler)
- [API](#api)
- [Deployment](#deployment)
- [Yasal uyarı](#yasal-uyarı)

## Mimari

```
[Celery Beat] ─► [Worker: sonuç çek → analiz → kupon → sonuçlandır]
                         │                │
                 Provider'lar        PostgreSQL ◄─► Redis (kuyruk)
            (Maçkolik, football-data,      │
             Open-Meteo, Odds API)     [FastAPI] ──OpenAPI──► [Next.js 14 (apps/web)]
```

| Klasör | İçerik |
|---|---|
| `apps/api/app/analysis` | Saf analiz motoru (framework'ten bağımsız, tamamen test edilebilir) |
| `apps/api/app/providers` | Veri kaynakları: ortak HTTP katmanı (yeniden deneme, hız sınırı, önbellek, kota) |
| `apps/api/app/coupons` | Strateji tanımları, kupon üretici (beam search), sonuçlandırma |
| `apps/api/app/pipeline` | Günlük akış, kaynaklar arası takım eşleştirme, veritabanı yazımı, işler |
| `apps/api/app/models` | PostgreSQL şeması (SQLAlchemy 2) |
| `apps/api/app/routers` | REST uçları (public + admin) |
| `apps/api/app/workers` | Celery görevleri ve zamanlama |
| `apps/web` | Next.js 14 arayüzü: günün kuponları, maç detayı, arşiv, performans, admin ([ayrıntı](apps/web/README.md)) |

Ayrıntılı tasarım: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

## Kurulum

### En kolay yol: GitHub Actions + GitHub Pages (sunucusuz, ücretsiz)

Sunucu, veritabanı ya da hesap gerekmez. GitHub her gün 5 kez (09:17, 13:17, 16:17, 20:47, 01:47) bülteni çeker, analiz eder, sabah kuponları üretir, biten maçları sonuçlandırır ve siteyi yayınlar.

1. Repo **Public** olmalı (ücretsiz planda Pages için).
2. **Settings → Pages → Source: GitHub Actions**.
3. **Actions → Günlük analiz → Run workflow** (ya da bir sonraki zamanlanmış çalışmayı bekle).
4. Telefondan `https://KULLANICI.github.io/REPO/` adresini aç. "Ana ekrana ekle" ile uygulama gibi kullanabilirsin.

Kalıcı durum `data/` klasöründe tutulur ([ayrıntı](data/README.md)). İlk çalıştırmalarda geçmiş sonuçlar parça parça doldurulduğu için modelin ilk birkaç gün "az veri" seviyesinde kalması normaldir. Bu modda admin paneli yoktur; aşağıdaki tam kurulum ise admin dahil her şeyi içerir.

### Tam kurulum (API + veritabanı + admin)

### Docker ile (önerilen)

```bash
cp .env.example .env
# .env içinde ADMIN_TOKEN ve SECRET_KEY'i doldur:
docker compose run --rm api python -m app.core.security   # SECRET_KEY üretir
docker compose up --build -d
docker compose exec api python -m scripts.run backfill --days 365   # ilk kurulum, ~20 dk
docker compose exec api python -m scripts.run analyze
```

API: http://localhost:8000/docs · Arayüz: http://localhost:3000

`backfill` geçmiş bir yılın sonuçlarını doldurur. Bunu yapmadan da sistem çalışır, ama ilk haftalarda takımların çoğu "az veri" (cold) seviyesinde kalır.

### Docker olmadan

```bash
cd apps/api
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
uvicorn app.main:app --reload
celery -A app.workers.tasks worker -l info   # ayrı terminal
celery -A app.workers.tasks beat -l info     # ayrı terminal
```

### Veritabanı olmadan model denemesi

Maçkolik arşiv dosyaları (`mackolik_YYYY-MM-DD.json`) ve football-data CSV'leri bir klasördeyse:

```bash
cd apps/api
python -m scripts.run offline --archive ./data/raw --date 2026-12-15 --out sonuc.json
```

### Testler

```bash
cd apps/api && pytest -q && ruff check app tests scripts
```

## Veri kaynakları ve API anahtarları

| Kaynak | Ne için | Anahtar | Not |
|---|---|---|---|
| **Maçkolik bülteni** | Günün bütün maçları (futbol + basketbol), iddaa 1X2 ve 2.5 Alt/Üst oranları, biten maç skorları | Gerekmez | Resmi API değil, bkz. [Yasal uyarı](#yasal-uyarı) |
| **football-data.co.uk** | ~20 Avrupa liginde şut, isabetli şut, korner, kart, hakem | Gerekmez | Ücretsiz CSV |
| **Open-Meteo** | Maç saatindeki yağış, kar, rüzgâr | Gerekmez | Stadyum koordinatı ev sahibi takımın şehrinden bulunur |
| The Odds API | Basketbol oranları (NBA, EuroLeague) | Opsiyonel (ücretsiz plan) | Basketbolda bültende oran yok |
| API-Football / SportMonks | Oyuncu, sakatlık, derin istatistik | Opsiyonel (ücretli) | Bağlantı noktası hazır (`analysis/players.py`), provider eklenince devreye girer |

Anahtarlar `.env` dosyasına ya da admin panelinden (şifreli saklanır) girilebilir.

**Ücretsiz verinin sınırları:**
- Oyuncu bazlı şut/gol olasılıkları için ücretsiz kaynak yok. Model hazır, veri sağlayan bir anahtar girildiğinde çalışır.
- Korner/kart/şut modeli yalnızca football-data'nın kapsadığı liglerde (`rich` kalite) çalışır.
- Bültenin geri kalanında gol modeli yalnızca skorlarla kurulur (`thin`/`cold` kalite).
- Geçmiş verisi olmayan maçlarda olasılıklar iddaa oranından türetilir (`odds_only`). Bu maçlar kuponlara alınmaz.

## Model nasıl çalışır

Her maç için bir **veri kalitesi** belirlenir:

| Kalite | Anlamı | Nihai olasılıkta model payı |
|---|---|---|
| `rich` | Gol modeli + korner/kart/şut istatistiği | %25 (gerisi piyasa) |
| `thin` | İki takımın da en az 4 maçı var, yalnızca skor | %15 |
| `cold` | Az maç; tahmin lig ortalamasına çekilir | %5 |
| `odds_only` | Geçmiş veri yok, yalnızca oran | %0 |
| `none` | Ne veri ne oran | analiz yok |

**Futbol gol modeli** (`analysis/ratings.py`, `analysis/poisson.py`)
- Gol beklentisi: `log λ_ev = μ + turnuva seviyesi + ev avantajı + hücum_ev − savunma_dep`
- Takım güçleri bültenin bütün liglerinden, zaman ağırlıklı Poisson regresyonuyla bulunur. Yakın maçlar daha etkilidir (~230 gün yarı ömür).
- Ridge cezası az maçlı takımı ortalamaya çeker. Kupa maçlarında alt lig takımları, kendi liglerinin seviyesiyle karşılaştırılır.
- Dixon-Coles düzeltmesi düşük skorları (0-0, 1-1) düzeltir. 0-10 arası skor matrisinden şunlar çıkar: 1X2, çifte şans, Alt/Üst (0.5-4.5), KG, beraberlikte iade, handikap, takım golleri, ilk yarı ve en olası skorlar.

**Piyasa karışımı** (`analysis/value.py`)
1. Oranlardaki bahis marjı temizlenir. Varsayılan yöntem "power"dır; uzun oranlardaki fazla marjı daha çok kırpar.
2. Nihai olasılık `w × model + (1 − w) × piyasa` olarak hesaplanır.
3. Gol beklentileri bu karışıma yeniden oturtulur. Böylece KG, skor, handikap gibi türev marketler de tutarlı kalır.

Model ağırlıkları, eski sistemin 30 haftalık geri testinde log-loss'u en düşük çıkan değerlerdir.

**Korner, kart, şut, isabetli şut** (`analysis/counts.py`)
- Beklenen değer = turnuva ortalaması × üretme katsayısı × rakibin izin verme katsayısı.
- Dağılım: saçılım ortalamadan büyükse Negatif Binom, değilse Poisson. Çıktı olarak %60 aralık ve Alt/Üst çizgileri verilir.
- Kartta hakem katsayısı da kullanılır (hakem verisi olan liglerde).

**Basketbol** (`analysis/basketball.py`)
- Hücum/savunma puanları ridge en küçük karelerle bulunur.
- Fark ve toplam sayı normal dağılımla modellenir. Standart sapmalar turnuvanın kendi geçmişinden ölçülür.

**Maç dışı etkenler** (`analysis/adjustments.py`)
- Kuvvetli yağış, kar ve rüzgâr gol beklentisini düşürür.
- Derbilerde gol biraz azalır, kart artar. Derbi listesi `DERBY_GROUPS` içindedir.
- Kupa maçlarında kart artar.
- Eksik oyuncu, takım gollerindeki payıyla orantılı olarak hücum gücünü düşürür.

Her düzeltme analizde "etken" olarak gösterilir. Bütün katsayılar admin panelinden versiyonlu olarak değiştirilebilir.

## Kuponlar nasıl üretilir

`coupons/picks.py`, `coupons/engine.py`

1. **Takım profili** (`analysis/teamstats.py`): Her takımın son 10 maçı ayrı ayrı (genel, iç saha, deplasman) özetlenir:
   - gol, 1.5/2.5/3.5 Üst ve KG Var oranları, ilk yarı golleri, galibiyet ve puan ortalaması
   - korner, kart, şut, isabetli şut ve şut temelli xG/xGA (football-data liglerinde)
2. **Form sinyalleri:** Her seçim için 3-5 somut sinyal bakılır. Örnek, 9.5 Korner Üst için:
   - iki takımın korner ortalamalarının toplamı
   - ev sahibinin iç saha maçlarındaki toplam korner
   - deplasmanın dış saha maçlarındaki toplam korner
   - üretilen ve yenen kornerden beklenen
3. **Güç göstergesi (1-5):** Destekleyen sinyal sayısı (en çok 4), olasılık %68 üstündeyse +1, iki veya daha fazla sinyal karşı çıkıyorsa −1.
4. **Kuponlar:** Sıralamada önce güç göstergesi, sonra olasılık gelir.

   | Tür | Sayı | Yapı |
   |---|---|---|
   | Güvenli | 2 | 2 seçim, farklı maçlar, her seçim güç ≥4 ve olasılık ≥%68 |
   | Dengeli | 2 | 3 seçim, en az 2 farklı market türü (korner/kart/KG/şut'tan biri varsa zorunlu) |
   | Yüksek getiri | 1 | 4 seçim, en az 3 farklı market türü |
   | Maç kombisi | 2 | aynı maçtan 2-3 seçim (ör. MS 1 + 2.5 Üst + 8.5 Korner Üst) |
   | Tekli öneri | ≤6 | kupon dışında tek başına güçlü seçimler |
   | Basketbol | 1 | maç sonucu |

5. **Aynı maçtan birden fazla seçim:**
   - MS, Alt/Üst, KG ve handikap birbirine bağlıdır. Bunların ortak olasılığı skor matrisinden hesaplanır (ör. MS 1 ile 2.5 Üst birlikte daha olasıdır).
   - Korner ve kart gol sonucundan bağımsız kabul edilir.
   - iddaa aynı maçtan iki ayrı tahmini tek kupona almayabilir. "MS ve Alt/Üst", "MS ve KG" gibi hazır kombine marketler bunun yerini tutar.
6. **Tahmini oranlar:** Bültende yalnızca 1X2 ve 2.5 Alt/Üst oranı var. Diğer marketlerde adil oran, maçtaki iddaa marjı kadar düşürülür ve "≈" ile gösterilir.
7. **Kelly:** Çeyrek Kelly ile hesaplanır. Beklenen değer negatifse önerilen miktar 0'dır.
8. **Sistem kuponları:** 20/30/40 oran, 4 maç, sistem 2-3-4 (`coupons/systems.py`).

Kuponlar her sabah bir kez üretilir, gece sonuçlandırılır.

## Geri test sonuçları

45 günlük gerçek iddaa oranlarıyla yapılan geri testin ayrıntıları: [docs/BACKTEST.md](docs/BACKTEST.md). Kısaca:
- iddaa marjı ~%23.
- Model + piyasa karışımı piyasadan biraz daha isabetli, ama marjı aşmıyor.
- Yalnızca Güvenli strateji başa baş civarında kaldı; uzun kombineler ve sistemler belirgin zararda.

## Zamanlanmış işler

| Saat (İstanbul) | İş |
|---|---|
| 02:07, 06:13, 18:51, 23:51 | Biten maç sonuçları |
| 02:37, 19:55, 23:55 | Kupon ve tahmin sonuçlandırma |
| 10:03 | Bülten + analiz + **günün kuponları** |
| 12:23-22:23 (2 saatte bir) | Oran ve analiz tazeleme |

## API

`http://localhost:8000/docs` adresinde etkileşimli dokümantasyon bulunur. Başlıca uçlar:

- `GET /api/coupons?day=&risk=&strategy=&sport=&market=`
- `GET /api/coupons/archive?start=&end=&status=`
- `GET /api/matches?day=&sport=&competition=&quality=&q=`
- `GET /api/matches/{id}`: tam analiz, skor matrisi, dağılımlar, form, H2H, oran geçmişi
- `GET /api/performance?days=90`
- Admin uçları (`Authorization: Bearer ADMIN_TOKEN`):
  - `/api/admin/params`: model parametreleri, versiyonlu
  - `/api/admin/keys`: API anahtarları
  - `/api/admin/coupons`: manuel kupon
  - `/api/admin/jobs`: işleri elle tetikleme ve geçmişi

## Deployment

- **Veritabanı:** Neon, Railway veya Render PostgreSQL. `DATABASE_URL` `postgresql+psycopg://` ile başlamalı.
- **Redis:** Upstash veya Railway Redis (`REDIS_URL`).
- **API + worker + beat (Railway / Render / Fly.io):** Aynı `apps/api` imajından üç servis kurulur:
  1. Web servisi: varsayılan komut (migration + uvicorn)
  2. `celery -A app.workers.tasks worker -l info`
  3. `celery -A app.workers.tasks beat -l info`
  - Fly.io: `fly launch --dockerfile apps/api/Dockerfile`, ardından worker ve beat için `[processes]` tanımlanır.
- **Arayüz (Vercel):** Root directory `apps/web`, `NEXT_PUBLIC_API_URL` = API adresi. API'de `CORS_ORIGINS` içine Vercel adresi eklenir.
- **İlk kurulum:** `python -m scripts.run backfill --days 365`

## Yasal uyarı

- **Maçkolik verisi:** Kullanılan adres, sitenin kendi sayfasının kullandığı veri adresidir; resmi ya da belgelenmiş bir API değildir.
  - Sitenin kullanım koşulları otomatik erişimi kısıtlayabilir. Veri, veritabanı hakları dahil fikri mülkiyet korumasına tabi olabilir.
  - Platform bu kaynağı düşük frekansla kullanır: günde birkaç istek, istekler arası 3 sn, önbellekli.
  - Kişisel ve ticari olmayan analiz amacı gözetilmiştir. **Veriyi yeniden yayınlamayın ve ticari amaçla kullanmayın.**
  - Kaynak `MACKOLIK_ENABLED=false` ile kapatılabilir. Bu durumda bülten için lisanslı bir sağlayıcı (API-Football, SportMonks) eklenmelidir.
- **Nesine, Flashscore, Sahadan** scraping'i bu projede **yoktur**. Bu sitelerin koşulları scraping'i yasaklar. Eklenmesi önerilmez.
- **football-data.co.uk** ve **Open-Meteo** ücretsiz kullanıma açıktır; kaynak gösterilmelidir.
- **Bahis:** Türkiye'de yasal bahis yalnızca lisanslı kanallardan (iddaa bayileri ve lisanslı siteler) oynanabilir. Lisanssız sitelerde bahis suçtur.
- Bu yazılım bahis tavsiyesi değildir, istatistiksel bir araçtır. Kazanç garantisi yoktur. Kumar bağımlılığı için destek hattı: **Yeşilay Danışmanlık Merkezi (YEDAM) 115**.

## Lisans

MIT

## Kasa planları (rolling ve piramit)

`/kasa` sayfası iki zinciri günlük olarak takip eder:

- **Zincir (rolling):** Her gün tek bir güçlü seçim (oran 1.40–1.85, olasılık ≥ %60). Kazanınca bütün dönüş ertesi güne devreder; 5 adımda tamamlanır, tek kayıpta biter.
- **Piramit:** Aynı seçim, ama her kazançta kârın %50'si kasaya ayrılır. Zincir koparsa kasadaki para kalır.

Zincir durumu `data/rolling/chains.json` dosyasında tutulur (`app/pipeline/static_site.py: update_rolling`). Hesaplar `app/coupons/bankroll.py` içinde kesin olarak yapılır: N adımlık zincirin N+1 olası sonu vardır. Sayfadaki hesaplayıcı aynı formülü tarayıcıda çalıştırır. Kasa planları seçimlerin beklenen değerini değiştirmez; yalnızca sonuçların dağılımını değiştirir.

## 18 Aralık gece eklemeleri

| Özellik | Nerede | Kod |
|---|---|---|
| Gün içi planlar: Rolling, Piramit, Paroli (zaman sıralı adımlar, güven seviyesi, canlı takip) | Planlar | `app/coupons/plans.py`, `components/plans/` |
| Canlıdan ekle (canlı maçlardan %60–77 ihtimalli ara adımlar, en az oynanacak oran) | Planlar | `lib/live/opportunities.ts` |
| Planların geri testi | Planlar, `docs/PLANS_BACKTEST.md` | `scripts/backtest.py` |
| Kasa yönetimi rehberi: rolling/piramit hesaplayıcı, Monte Carlo stake simülatörü (Kelly, sabit, Martingale, Fibonacci, D'Alembert, Labouchere, Oscar's Grind, Paroli, 1-3-2-6) | Planlar (bilgi bölümü) | `lib/staking.ts`, `app/coupons/bankroll.py` |
| Oran hareketleri ve kapanış oranı (CLV) takibi | Maçlar, Performans, maç sayfası | `app/pipeline/odds_track.py` |
| Sürpriz alarmı | Maçlar | `app/analysis/upsets.py` |
| Seçim isabeti (market türü ve güç göstergesine göre) | Performans | `static_site.leg_accuracy` |
| Kendi kuponunu yap (ortak olasılık, adil oran, Kelly) | Kuponum | `lib/slip.ts`, `lib/joint.ts` |
| Kupon sihirbazı (hedef oran → en yüksek ihtimalli kupon) | Ana sayfa | `lib/wizard.ts` |
| Takım sayfaları, lig eğilimleri ve puan durumu | Maç sayfası bağlantıları, Ligler | `app/pipeline/teams.py` |
| Canlı baskı göstergesi, gol kokusu, gol bildirimi, favoriler | Canlı | `lib/live/momentum.ts`, `lib/favorites.ts` |
| Ana ekrana eklenebilir uygulama (PWA) | — | `public/manifest.webmanifest`, `public/sw.js` |
| Günün bülteni ve dünün karnesi | Ana sayfa | `app/pipeline/brief.py` |
