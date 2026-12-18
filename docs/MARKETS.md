# Market kataloğu

Bir bahis sitesinde (18 Aralık 2026, Kasımpaşa – Fenerbahçe) sunulan market türleri incelendi ve sitemizdeki
**Farklı kombin** sayfasında (`/farkli`) modelden hesaplanıyor. Kod: `apps/web/lib/markets/catalog.ts`.

| Kategori | Sitedeki marketler | Bizde | Yöntem |
|---|---|---|---|
| Maç | MS, çifte şans, beraberlikte iade | ✅ (+ KG) | skor matrisi |
| Toplamlar | Alt/Üst 0.5–6.5, Asya alt/üst, takım golleri, takım Asya, kesin gol, 3 ihtimalli | ✅ | skor matrisi; Asya'da yarım kazanç/iade dahil adil oran |
| Handikaplar | Gol handikapı, Asya handikap, 3 ihtimalli | ✅ | gol farkı dağılımı |
| Yarılar | İY sonucu, İY ÇŞ, İY gol, İY takım golleri, en çok gol olan yarı | ✅ (+ 2Y gol, her iki yarıda gol) | dakika profili (ilk yarı payı ~%44) |
| Dakika | 1. gol zamanı (10/15 dk), takımın 1. golü, ilk 10 dk gol, ilk 10 dk korner, 1-15 dk sonucu | ✅ (+ 75' sonrası gol) | zamanla artan gol yoğunluğu (canlı modelin g parametresi) |
| Kombolar | MS/ÇŞ + KG, MS/ÇŞ + Alt/Üst 1.5/2.5/3.5, takım gol atar + MS, MS veya skor | ✅ | skor matrisi (bağımlılık dahil) |
| Korner | Toplam, takım, handikap, 3 ihtimalli, aralık, tek/çift, sonuç, İY | ✅ | takım bazında negatif binom |
| Kart | Toplam puan, takım, sonuç, handikap, aralık, İY | ✅ | negatif binom (hakem katsayısı varsa) |
| İsabetli şut | Toplam, takım, yarılar (X+) | ✅ | negatif binom |
| Şut | Toplam, takım (X+) | ✅ | negatif binom |
| Penaltı | Olur/olmaz, takım kazanır, iki penaltı, İY | ✅ (varsayım) | lig ortalaması ~0.27/maç |
| Oyuncular | Gol atar, ilk/son golcü, 2+/3+ gol, asist | ❌ | ücretsiz oyuncu verisi yok |
| Taç atışları | Toplam, takım | ❌ | veri yok |
| Paslar/asist | Takım asist sayısı | ❌ | veri yok |

## Sitenin kesintisi (aynı maç, oranlardan)

MS %1.8 · Asya alt/üst ve handikap %2.6 · Alt/Üst 2.5 %5.4 · korner %8–9 · kart %10.6 · MS+Alt/Üst kombosu %18 ·
ilk gol zamanı (15 dk) %37. Sonuç: ana marketler neredeyse adil; korner/kart/şut orta kesintili ama en az keskin
fiyatlanan marketler; dakika marketleri en pahalısı.

## Patlamaya dayanıklı kombinler

Ağır favori (model ≥ %55) maçlarında MS yerine "favori bastırır" senaryosuna bağlı ikililer kurulur: favorinin
korner/şut/isabetli şutu, korner handikabı, rakibin kartı, 1.5 Üst, ÇŞ + 1.5 Üst. Her kombin için iki ihtimal
gösterilir: genel tutma ve **favori kazanamazsa** tutma. Gol seçimlerinde ikincisi skor matrisinden koşullu
hesaplanır; korner/şut/kart sonuçtan bağımsız kabul edilir (yaklaşım).
