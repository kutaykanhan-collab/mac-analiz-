# Gece geliştirme planı (18 Aralık 2026, 02:00–09:40)

Her 35 dakikada bir tur: araştır → ekle → test → pushla.

| # | Konu | Durum |
|---|------|-------|
| 1 | Kasa planları: rolling (zincir) + piramit (kârın bir kısmını kasaya ayırma), canlı zincir takibi, hesaplayıcı | ✅ 02:30 |
| 2 | Kasa yönetimi araştırması I: Kelly (tam/kesirli), eşzamanlı Kelly (aynı gün birden çok bahis), sabit yüzde, sabit birim; iflas riski ve düşüş (drawdown) matematiği; Monte Carlo kasa simülatörü | ✅ 03:05 |
| 2b | Kasa yönetimi araştırması II: Martingale, Fibonacci, D'Alembert, Labouchere, Oscar's Grind, Paroli, 1-3-2-6 — kesin/simülasyonla iflas riski, beklenen düşüş, "neden çalışmaz / ne zaman işe yarar" | ✅ 03:40 |
| 2c | Kombine sistemler: Trixie, Patent, Yankee, Lucky 15/31/63, Heinz, Dutching; mevcut sistem 2-3-4 ile birlikte | |
| 2d | Kişisel kasa: kullanıcı kasasını girer → günün kuponlarına önerilen stake (kesirli Kelly + üst sınır), stop-loss / kâr al kuralları, günlük risk bütçesi | |
| 3 | Oran hareketi: günlük çalıştırmalar arasında düşen/yükselen oranlar (dropping odds) | |
| 4 | Kapanış oranı değeri (CLV) takibi: önerilen oran vs maç öncesi son oran | |
| 5 | Kalibrasyon ve güvenilirlik grafiği performans sayfasında, market bazında isabet | |
| 6 | Sürpriz alarmı: favorinin zayıf göründüğü maçlar | |
| 7 | Kendi kuponunu yap: seçimleri ekle, ortak olasılık + adil oran + değer | |
| 8 | Takım sayfası: son maçlar, ev/deplasman profili | |
| 9 | Lig bazında market eğilimleri (gol/korner/kart ortalamaları, KG oranı) | |
| 10 | Canlı: momentum ve alarm iyileştirmeleri | |
| 11 | Ana ekrana eklenebilir uygulama (PWA), favori maçlar | |
| 12 | Gece özeti ve belgeler | |

## Yön değişikliği (03:25, kullanıcı isteği)

Araştırma bölümleri "bilgi amaçlı" rehbere taşındı. Öncelik: gerçek maçlarla oynanabilir planlar ve canlı takip.

| # | Konu | Durum |
|---|------|-------|
| A | Gün içi planlar: Rolling, Piramit, Paroli ayrı ayrı; adımlar zaman sırasıyla, güven seviyesi, canlı takip | ✅ 04:05 |
| B | Canlıdan ekleme: zincir koparsa ya da boşluk varsa canlı maçlardan yüksek ihtimalli devam seçeneği | ✅ 04:20 |
| C | Planları geçmiş verilerle geri test | ✅ 05:05 (docs/PLANS_BACKTEST.md) |
| D | Farklı kombin kuponları: korner+gol, kart+sonuç, iki maç kombinleri; güven seviyeleriyle | |
| E | Sistem kuponlarına güven seviyesi ve canlı takip | |

## Sıra (03:51, kullanıcı isteği)

1. Planların geri testi (C) — çalışıyor, bitince eşikler ayarlanacak.
2. Eski plandaki 3–11 sırayla: oran hareketi → CLV → kalibrasyon grafiği → sürpriz alarmı → kendi kuponunu yap → takım sayfası → lig eğilimleri → canlı momentum/alarm → PWA + favoriler.
3. Bunlar bitince derin araştırma turları (yeni model/özellik fikirleri).

İlerleme (Sıra 03:51): 3 oran hareketi ✅ · 4 CLV ✅ · C geri test ✅ · 5 market/güç isabeti ✅ · 6 sürpriz alarmı ✅ (05:25) · 7 kendi kuponun ✅ (05:55) · 8 takım sayfası ✅ · 9 lig eğilimleri + puan durumu ✅ (06:25) · 10 canlı momentum, gol kokusu, gol bildirimi ✅ · 11 PWA + favoriler ✅ (06:55)

## Derin araştırma turları
- D1 (07:25) Kupon sihirbazı: hedef oran → en yüksek tutma ihtimalli kombinasyon (dinamik programlama), filtreler, 2 alternatif ✅
- D2 (08:05) Değer avcısı araştırması: 24.693 geri test seçiminde model kalibrasyonu (isabet %39.3 / beklenen %39.4) mükemmel, ama iddaa marjı yüzünden pozitif değerli seçim neredeyse yok (20/24.693) → liste eklenmedi. Onun yerine ana sayfaya "Günün bülteni" ve "Dünün karnesi" ✅
