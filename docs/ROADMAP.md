# Yol Haritası

## Yapıldı (v0.1)
- 16 branş oynanabilir, CPU rakipler, dinamik 1–4 bölünmüş ekran, vurma/düşme sistemi, komik olaylar
- Turnuva akışı, puan ve madalya tablosu, şampiyon töreni
- Otomatik duman testi (`tests/smoke.mjs`) ve ekip ajanları

- QA turu 1 düzeltildi: tuş tekrarı sonuç ekranını atlatmıyor, bölünmüş ekran titremesi/yer değiştirme (1.2 sn bekleme),
  halfpipe AI takla, curling güç penceresi, hokey kapma yarıçapı, popup yığılması, arena NaN görünmezlik hatası

## Sırada
- Hokey dengesi: maçlar hâlâ çok gollü (QA şüpheli: B takımı avantajı) – yeniden ölç
- Curling güç barında "ideal bölge" göstergesi
- Laptoplar için P4'e numpad'siz alternatif tuşlar
- Karakter seçimi / kostüm kilitleri
- Müzik (prosedürel döngü)
- Dokunmatik / mobil kontrol

## Fikir havuzu
- Online çok oyunculu, tekrar izleme (replay) ve "en komik an" klipleri
- Hava durumu varyasyonları (tipi, gece yarışı)

## Oyuncu geri bildirimi turu 1
- [x] Mouse ile BAŞLA'ya basınca E branşı yeniden başlatıyordu → onay bir kez çalışır.
- [x] Alp/Snowboard/kızak kamerası pist üzerine sabitlendi (dağın içine girmez, rampaların üstünden bakar).
- [x] Kayakla atlama kamerası arkadan takip (iniş rampası eğimi boyunca); başlangıç kulesi kapıya engel olmuyor.
- [x] Curling: iki basış — YÖN ibresi ve GÜÇ ibresi, yeşilde durdur.
- [x] Snowboard: çömelirken (E) yan duruş korunuyor.
- [x] Seyirciler basamaklı tribünlerde, zemine/eğime oturuyor (kara gömülmüyor).
