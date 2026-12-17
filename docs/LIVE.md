# Canlı modül: araştırma ve tasarım (17 Aralık 2026)

## 1. Kaynaklar (GitHub Actions'tan "Kaynak kontrolü" iş akışıyla sınandı)

| Kaynak | Sonuç | Canlıda verdiği | Tarayıcıdan (CORS) |
|---|---|---|---|
| **Maçkolik** `vd.mackolik.com/livedata?group=0` | 200 | Bültendeki bütün maçlar: dakika, skor, ilk yarı, kırmızı kart, maç öncesi iddaa oranı | ✅ `*` (30 sn önbellek) |
| Maçkolik maç detayı (`MatchData.aspx?t=dtl`) | 200 | Kadro, skor, dakika | ❌ izin yok |
| Maçkolik istatistik / maç sayfası | 403 | – | – |
| **ESPN** `site.api.espn.com/.../soccer/all/scoreboard` | 200 | Büyük liglerde şut, isabetli şut, topa sahip olma, korner (xG yok) | ✅ `*` |
| **Sofascore** `api.sofascore.com` | 403 (veri merkezi IP'si) | Canlı xG dahil | ✅ `*`; telefondan çalışabilir, denenir, olmazsa kapanır |
| **FotMob** `fotmob.com/api/data` | 403 `TURNSTILE_SILENT` | – | ❌ |

FotMob artık bot korumasıyla (Cloudflare Turnstile) kapalı. Eski sistemin (mac-analizz) FotMob'a dayanan canlı sekmesi bu yüzden çalışmaz.

## 2. Model (`apps/api/app/live/model.py` ↔ `apps/web/lib/live/model.ts`, birebir aynı; test karşılaştırır)

Durum bağımlı Poisson süreci (Dixon & Robinson 1998 çizgisinde):

- **Başlangıç:** Maç öncesi gol beklentisi kullanılır. Öncelik sırası: bizim analizimiz, iddaa oranından çıkarılan beklenti, varsayılan değer.
- **Zaman profili:** Gol hızı maçın sonuna doğru artar. Uzatma dakikaları eklenir.
- **Skor durumu:** Geride olan tempo artırır, önde olan düşürür.
- **Kırmızı kart:** Eksik kalanın beklentisi ×0.70, rakibinin ×1.30.
- **Tempo:**
  - Varsa gerçek xG (Sofascore), yoksa şut × 0.125 (ESPN) kullanılır.
  - Bu tempo maç öncesi beklentiyle harmanlanır. Önsel 240 dakikalık gözlem değerinde, yani tempoya ölçülü güvenilir.
- **Çıktılar:**
  - Maçta başka gol olur / olmaz
  - Sonraki 10 dakikada gol
  - Sonraki golü kim atar (ev / gol yok / deplasman)
  - Mevcut skordan maç sonucu
  - Üst/Alt çizgileri
  - En olası final skorları
  - Hepsi için adil oran

## 3. Geri test (1.093 maç, 16 an/maç; %70 ayar, %30 görülmemiş maçlarda ölçüm)

Log-kayıp (düşük = iyi):

| Model | Başka gol | Sonraki 10 dk | Sonraki gol | Maç sonucu |
|---|---|---|---|---|
| Yalnızca maç öncesi beklenti | 0.4726 | 0.5801 | 0.9586 | 0.7607 |
| + zaman profili ve uzatma | 0.4662 | 0.5780 | 0.9522 | 0.7606 |
| + skor durumu ve kırmızı kart | 0.4659 | 0.5778 | 0.9469 | 0.7564 |
| + şut temposu (canlıda kullanılan) | 0.4655 | 0.5777 | 0.9460 | 0.7568 |
| + gerçek xG temposu | **0.4643** | **0.5775** | **0.9443** | **0.7562** |

**Sonuçlar:**
- Kazancın çoğu zaman profili, skor durumu ve kırmızı karttan geliyor.
- Şut/xG temposu ek ama küçük katkı veriyor. Gerçek xG, şut sayısından daha bilgili.
- "Başka gol olmaz" kalibrasyonu iyi:

  | Tahmin | Gerçekleşen |
  |---|---|
  | %10 | %10.4 |
  | %29 | %29.1 |
  | %49 | %47.4 |
  | %67 | %64.2 (hafif iyimser) |

## 4. Literatürden
- Durum bağımlı süreçler (skor, zaman, kart) canlı tahminin standart temeli. Kırmızı kart alan takımın gol temposu belirgin düşer (arXiv 2312.04338: %30'dan fazla).
- Bristol'dan 2026 tarihli bir çalışma (Clegg, Song, Cartlidge, arXiv 2605.16066), maç öncesi oranlara kalibre edilmiş, maç içi değişkenli bir modelle Betfair borsasında %4.5 getiri bildiriyor.
  - Borsa marjı düşüktür. iddaa canlı marjında bu tür bir avantaj büyük olasılıkla kaybolur.
- Bundesliga verisiyle yapılan bir çalışmaya göre piyasa golleri önceden "sezmiyor". Gol, oranlara anlık haber olarak giriyor.

## 5. Sınırlar ve sonraki adımlar
- Canlı iddaa oranı ücretsiz ve okunabilir bir kaynakta yok. Bu yüzden value hesaplanamıyor, "adil oran" gösteriliyor.
- Canlı veri telefonda, tarayıcının kendisinde okunur. GitHub Actions'ın 5 dakikalık ve gecikmeli zamanlaması canlı için uygun değil.
- Arşiv FotMob kapanmadan önce toplanmıştı. Yeni veri ESPN'den (şut) toplanıp model yeniden ayarlanabilir.
- Maçkolik detay istatistikleri ancak küçük bir aracı sunucuyla (ör. Cloudflare Worker) okunabilir. Bu, ayrı hesap gerektirir.

Komutlar:
- `python -m scripts.live_backtest --matches ../../data/live/maclar.jsonl --csv-dir <CSV klasörü> --params-out ../web/public/live/params.json --report-out ../../docs/live_report.json`
- `pytest tests/test_live.py`
