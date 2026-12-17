# Geri test ve araştırma notları (17 Aralık 2026)

## Veri
- 2 Kasım – 16 Aralık 2026 arasındaki 45 günlük Maçkolik bülteni (iddaa 1X2 ve 2.5 Alt/Üst oranlarıyla).
- Her gün model yalnızca o günden **önceki** sonuçlarla kuruldu (`data/results`, ~37 bin maç). Gelecek bilgisi sızmaz.
- ~24.800 seçim, kupon başına sonuç.

Komut: `python -m scripts.backtest --archive <bülten klasörü> --results ../../data/results --out rapor.json`

## Bulgular

**1. iddaa marjı çok yüksek.** Medyan toplam marj 1X2'de ve 2.5 Alt/Üst'te **%23**. Tek seçimde beklenen kayıp ~%19. Bir seçimin uzun vadede kâr etmesi için modelin piyasayı bu kadar geçmesi gerekir.

**2. Model + piyasa karışımı piyasadan biraz daha isabetli, ama marjı aşacak kadar değil.**

| Market (veri) | n | Log-loss piyasa | Log-loss saf model | Log-loss karışım |
|---|---|---|---|---|
| 1X2 (skor verisi) | 13.221 | 0.5597 | 0.5797 | **0.5558** |
| 1X2 (tam veri) | 2.382 | 0.5692 | 0.5781 | **0.5644** |
| 2.5 Alt/Üst (skor verisi) | 7.256 | 0.6633 | 0.6816 | **0.6628** |

Saf model piyasadan kötü, karışım biraz iyi. Bu yüzden karışım korunuyor.

**3. Yüksek olasılıklı seçimler en az kaybettiriyor (favori-sürpriz yanlılığı).**

| Nihai olasılık | n | Gerçekleşen | Tahmin | Tek seçim ROI |
|---|---|---|---|---|
| < %50 | 17.475 | %29.9 | %29.3 | −%23.8 |
| %50–60 | 3.436 | %54.1 | %54.8 | −%16.4 |
| %66–72 | 961 | %69.1 | %68.8 | −%10.8 |
| %80+ | 625 | %85.4 | %88.3 | −%9.9 |

**4. "Modelin piyasadan iyimser olduğu" seçimleri tercih etmek işe yaramadı.** Bu farkın (lift) arttığı gruplarda ROI kötüleşti (−%15.8 → −%25.4). Bu yüzden lift koşulu yalnızca Güvenli'de, hafif biçimde kaldı.

**5. Kupon stratejileri (45 gün, sabit stake):**

| Strateji | Kupon | Tutan | Tutma | Beklenen | ROI |
|---|---|---|---|---|---|
| Güvenli | 40 | 25 | %62.5 | %51.3 | **+%2.9** |
| Dengeli | 49 | 12 | %24.5 | %24.9 | −%23.3 |
| Sadece futbol | 49 | 11 | %22.4 | %27.6 | −%41.5 |
| Yüksek getiri | 49 | 2 | %4.1 | %7.7 | −%66.4 |

**6. Sistem kuponları (4 maç, sistem 2-3-4, kolon başına 1 birim):**

| Sistem | Kupon | Bir şey döndü | Kâr etti | Beklenen ROI | ROI |
|---|---|---|---|---|---|
| 20 oran | 41 | 25 | 7 | −%27 | −%54 |
| 30 oran | 35 | 14 | 6 | −%35 | −%29 |
| 40 oran | 19 | 8 | 0 | −%34 | −%78 |

Sistem varyansı düşürür, beklenen değeri değiştirmez. Marj her kolonda birikir.

## "Güvenli kuponlar hep kaybetti" incelemesi
- Canlıda o güne kadar sonuçlanmış Güvenli kupon yalnızca **2** taneydi (15 ve 16 Aralık), ikisi de ~%50 olasılıklıydı. İkisinin birden yatma olasılığı ~%25: bu sayıyla bir şey söylenemez.
- 45 günlük geri testte Güvenli 40 kuponun 25'ini tuttu (%62.5); modelin beklentisi %51'di.
- Bulunan gerçek hata: bir kupon yattığında kalan ayakları "bekliyor" kalıyordu. Düzeltildi; artık her ayak ayrı sonuçlandırılır.

## Yapılan değişiklikler
- Sistem kuponları (`coupons/systems.py`): 20/30/40 oran, 4 maç, sistem 2-3-4. Kesin dağılım hesaplanır: kaç maç tutarsa ne kadar döner, kâr olasılığı, beklenen dönüş.
- iddaa **MBS** bilgisi bültenden okunuyor. Sistemde 2'li kolon olduğu için MBS'si 2'den büyük maçlar seçilmiyor.
- Strateji amaç fonksiyonları olasılığa ağırlık verecek şekilde değişti; lift koşulu kaldırıldı (Güvenli hariç).
- Beam search bazı günlerde hedef oran aralığına ulaşamıyordu; arama farklı ağırlıklarla tekrarlanıyor.

## İncelenen kaynaklar
- **penaltyblog** (Python): Dixon-Coles, oranlardan gol beklentisi ve rho çıkarımı, value bet araçları. Bizim karışım yaklaşımımızla aynı fikir.
- **georgedouzas/sports-betting**: veri yükleyiciler ve scikit-learn tabanlı geri test araçları.
- **kochlisGit/ProphitBet**: football-data tabanlı makine öğrenmesi tahmin uygulaması.
- **Lisandro79/BeatTheBookie**: şirketlerin ortalama oranından "en iyi oranı" arayan strateji. Tek şirkete (iddaa) bağlı olduğumuz için uygulanamaz.
- r/algobetting ve benzeri tartışmalar: model olasılığını piyasa olasılığıyla karıştırmak yaygın öneri. Kapanış oranını yenmek (CLV) başarı ölçüsü olarak öne çıkıyor.
- Akademik çalışmalar: futbol 1X2 piyasasında favori-sürpriz yanlılığı (sürprizler daha çok kaybettirir) defalarca bulundu. Kombine bahiste marjın ayak sayısıyla katlandığı iyi bilinir.

## Kupon motoru v2 (17 Aralık 2026, aynı 45 gün)

Form sinyalleri, güç göstergesi, maç içi kombiler ve tekli öneriler eklendi. Geri testte bulunan ve düzeltilen sorunlar:

- **İlk yarı Alt/Üst ve handikap kalibre değildi.** İY 1.5 Alt için tahmin %72, gerçekleşen %64; handikap −1 için tahmin %50, gerçekleşen %41. Bu iki market kuponlardan çıkarıldı.
- **Seçim yanlılığı vardı.** En yüksek olasılıklı gol ve sonuç seçimleri seçilince gerçekleşen oran tahminin ~4-5 puan altında kaldı. Bu seçimlerin olasılığı 0.5'e doğru %15 çekiliyor.
- **Korner, kart ve şut ayakları geri testte sonuçlandırılmıyordu.** football-data istatistikleri bağlandı. Bu marketlerde model temkinli çıktı:

  | Market | Tahmin | Gerçekleşen |
  |---|---|---|
  | Şut Alt/Üst | %70 | %84 |
  | İsabetli şut Alt/Üst | %70 | %84 |
  | Kart Alt/Üst | %68 | %74 |
  | Korner Alt/Üst | %70 | %69 |

Düzeltmelerden sonra kupon sonuçları:

| Tür | Kupon | Tutan | Tutma | Beklenen | ROI* |
|---|---|---|---|---|---|
| Güvenli (2 seçim) | 91 | 47 | %51.6 | %52.5 | −%25.5 |
| Dengeli (3 seçim) | 92 | 24 | %26.1 | %28.0 | −%37.8 |
| Yüksek getiri (4 seçim) | 42 | 6 | %14.3 | %10.6 | −%15.0 |
| Maç kombisi | 74 | 24 | %32.4 | %33.9 | −%33.3 |
| Tekli öneri | 252 | 188 | %74.6 | %71.8 | −%9.3 |

\*Oranların bir kısmı tahmini (bültende yalnızca 1X2 ve 2.5 Alt/Üst var). ROI bu yüzden yaklaşıktır.

Güç göstergesine göre ayak isabeti:

| Güç | Ayak | Tahmin | Gerçekleşen |
|---|---|---|---|
| 3 | 60 | %55 | %53 |
| 4 | 419 | %62 | %61 |
| 5 | 622 | %72 | %75 |

**Sonuç:**
- Tutma olasılıkları artık gerçekle uyumlu.
- En güçlü seçimler (5) beklenenden biraz daha sık tuttu.
- iddaa marjı (~%23) nedeniyle hiçbir kupon türü uzun vadede kâr etmedi. En az kaybettiren tekli öneriler oldu.
- Önceki motorun Güvenli kuponları 40 kuponda +%2.9 görünüyordu. Bu fark örnek küçüklüğünden olabilir.
