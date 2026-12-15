# data/

GitHub Actions'ın (Günlük analiz iş akışı) tuttuğu kalıcı durum. Elle düzenlemeye gerek yok.

| Klasör | İçerik |
|---|---|
| `results/` | Gün gün biten maçlar (Maçkolik bülteni, futbol + basketbol). Model bunlardan kurulur. |
| `coupons/` | Günün kuponları ve sonuçları |
| `predictions/` | Ana marketlerin olasılıkları ve sonuçları (kalibrasyon raporu için) |

İlk çalıştırmalar geçmiş 240 günü parça parça doldurur (her çalıştırmada en fazla 90 gün).
