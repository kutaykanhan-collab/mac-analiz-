# Mimari

## Akış

```
06:13  ingest_results   Maçkolik (dün + bugün biten maçlar) + football-data CSV  ─► matches (finished)
10:03  analyze          Maçkolik bülteni ─► fixtures + odds_snapshots
                        geçmiş sonuçlar (DB) ─► PoissonRatings / LinearRatings / CountModel
                        her maç ─► MatchAnalysis ─► analyses + predictions
                        aday ayaklar ─► strateji filtreleri ─► beam search ─► coupons + coupon_legs
12-22  analyze(no coupons)  oran tazeleme
02:37  settle           coupon_legs / coupons / predictions sonuçlandırma
```

## Katmanlar

1. **analysis/**: Saf Python + numpy/scipy. Veritabanı, HTTP ya da framework bilmez. Girdi ve çıktılar Pydantic modelleridir (`domain.py`). Bütün matematik burada ve testlerle korunur.
2. **providers/**: Her kaynak `HttpProvider`'dan türer. Ortak özellikler:
   - Hız sınırı (`min_interval`)
   - Yeniden deneme
   - Önbellek (TTL)
   - Günlük kota (`daily_quota`, ör. The Odds API)
3. **coupons/**: Strateji tanımı veri olarak tutulur (`strategies.py`). Yeni strateji eklemek kod değişikliği gerektirmez; listeye eklemek yeterli.
4. **pipeline/**:
   - `daily.run_day`: saf akış. CLI'da, testte ve Celery'de aynı kod çalışır.
   - `persist.Repo`: DB okuma ve yazma.
   - `jobs`: işler, `job_runs` tablosuna kayıt düşer.
5. **routers/**: Okuma ağırlıklı REST. Analiz JSON'u (`analyses.payload`) olduğu gibi döner. Frontend tipleri OpenAPI'den üretilir.

## Veritabanı şeması

| Tablo | Amaç | Önemli alanlar |
|---|---|---|
| competitions | Lig / kupa | key (`fo:2861`, `ba:1644`, `fd:E0`), sport, is_cup |
| teams | Takım | key (`mk1:31` = Maçkolik futbol id 31), name, stats_name, venue_lat/lon |
| matches | Maç (fikstür ve sonuç) | external_id, kickoff, day, status, skorlar, ilk yarı, stats (JSONB: şut/korner/kart), referee |
| odds_snapshots | Oran geçmişi | market, selection, line, price, bookmaker, captured_at |
| weather_snapshots | Hava | precip_mm, wind_kmh, snow_cm |
| absences | Eksik oyuncu | player, reason, goal_share |
| model_params | Versiyonlu model ayarları | version, params (JSONB), active |
| analyses | Maç analizi | data_quality, exp_home/away, payload (JSONB: skor matrisi, marketler, dağılımlar, etkenler, form, H2H) |
| predictions | Market olasılıkları | p_model, p_market, p_final, odds, fair_odds, edge, outcome |
| coupons | Kupon | strategy, risk, total_odds, p_hit, expected_value, stake_pct, rationale, status |
| coupon_legs | Kupon ayağı | match, market, selection, line, odds, odds_estimated, p, outcome |
| api_keys | Şifreli anahtarlar | provider, encrypted_key (Fernet) |
| job_runs | İş geçmişi | job, ok, stats, error |

## Takım kimlikleri

- Gol modeli, bültenin kendi takım kimlikleriyle (`mk1:<id>`) kurulur. Böylece aynı adlı farklı takımlar karışmaz (ör. futbol ve basketbol Barcelona'sı, farklı ülkelerdeki "Nacional").
- football-data adları (ör. "Man City") `pipeline/name_match.py` ile eşleştirilir. Yöntem:
  1. İki kaynakta aynı gün aynı skorla biten maçlar bulunur.
  2. Ad benzerliği güçlüyse her ortak maç bir oy verir.
  3. Oyların en az %70'i aynı ada gidiyorsa eşleşme kabul edilir.
- Elle tutulan bir alias listesi yoktur.

## Market kodları

| Kod | Market |
|---|---|
| 1X2, DC, DNB | Maç sonucu, çifte şans, beraberlikte iade |
| OU, HOME_OU, AWAY_OU | Toplam / takım gol Alt-Üst (line) |
| BTTS | Karşılıklı gol |
| EH | Avrupa handikabı (line ev sahibine uygulanır) |
| HT_OU, HT_1X2 | İlk yarı |
| CS | Skor |
| CORNERS_OU, CARDS_OU, SHOTS_OU, SOT_OU | Korner / kart / şut / isabetli şut toplamı |
| CORNERS_1X2 | Hangi takım daha çok korner |
| ML, SPREAD, TOTAL | Basketbol maç sonucu, handikap, toplam sayı |

## Genişletme noktaları

- **Ücretli veri (API-Football / SportMonks):**
  1. `providers/` altına bir sağlayıcı eklenir. Sağlayıcı `Fixture`, `Result` (stats ile) ve `Absence` döndürür.
  2. Oyuncu verisi gelince `analysis/players.player_props` kullanılır.
- **Yeni strateji:** `coupons/strategies.py` içindeki `STRATEGIES` listesine eklenir.
- **Kalibrasyon:** `predictions.outcome` dolduktan sonra `GET /api/performance` kalibrasyon tablosunu döner. Model ağırlıkları buna göre admin panelinden güncellenir.
