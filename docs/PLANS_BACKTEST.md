# Gün içi planların geri testi

Dönem: 29 Ekim – 16 Aralık 2026 (Maçkolik bülten arşivi, gerçek iddaa oranları). Her gün yalnızca o günden önceki
sonuçlarla model kuruldu; planlar o günün bütün maçlarından üretildi; korner/kart/şut adımları football-data
istatistikleriyle sonuçlandırıldı.

| Plan | Plan | Tamamlanan | Beklenen | Adım isabeti | Beklenen adım isabeti | 100 birimin ROI'si |
|---|---|---|---|---|---|---|
| Rolling | 26 | 10 | 7.3 | %71.9 | %63.8 | −%11 |
| Piramit | 31 | 9 | 5.7 | %63.9 | %54.3 | −%3 |
| Paroli | 7 | 2 | 0.9 | %58.3 | %50.8 | +%62 |

Adım türüne göre isabet (gerçek / beklenen): MS %64/%57 (67), Alt/Üst %65/%58 (46), korner %64/%60 (33),
kart %64/%56 (25), şut %67/%58 (15), isabetli şut %64/%60 (14).

Yorum:
- Adımlar beklenenden biraz daha sık tutuyor: seçim yanlılığı düzeltmesi (GOAL_SHRINK) temkinli çalışıyor.
- Zincir tamamlanma oranı beklentiyle uyumlu ya da üstünde; örneklem küçük (64 plan), kesin hüküm için erken.
- ROI hâlâ negatif ya da sıfıra yakın: iddaa marjı yüksek (ortanca %23). Paroli'nin +%62'si 7 planlık şans.
- Tahmini oranlı adımlarda (korner/kart/şut) gerçek iddaa oranı farklı olabilir; oynamadan önce oran kontrol edilmeli.
