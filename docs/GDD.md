# Oyun Tasarım Belgesi – Kış Oyunları

## Vizyon
4 arkadaş, tek ekran, 16 kısa ve kaotik kış olimpiyatı branşı. Her branş 60–100 saniye. Ustalık + kaos:
iyi oynayan genelde kazanır ama bir dirsek, bir penguen ya da bir kartopu her şeyi değiştirebilir.

## Temel kurallar
- **Tek kontrol şeması:** 4 yön + Aksiyon + Vur. Her branş bu 6 tuşu kendi anlamıyla kullanır; tanıtım kartı anlatır.
- **Vurma:** Her branşta açık. 1.1 sn bekleme süresi; boşa sallarsan %5 kendi düşme şansı. Vurulan takla atar,
  yıldızlar çıkar, hız/puan kaybeder. Havadaki birine vurmak iniş sırasında düşürebilir.
- **Dinamik bölünmüş ekran:** Yakın oyuncular ortak kamera; uzaklaşan ayrı görünüme geçer (1–4 görünüm). Liderin görünümü üstte.
- **CPU oyuncular:** Boş koltukları doldurur; her branşta kendi yapay zekâsı var, beceri değeri rastgele.
- **Komik olaylar:** Pistte penguen geçişi (çarpan düşer), seyirciden kartopu, spiker yorumları, jüri yorumları,
  curling'de yerdeki oyuncuya çarpan taş, biatlonda nişan alanı dürtme.

## Turnuva
Tam Olimpiyat (16 branş), Hızlı Turnuva (5 rastgele) veya Tek Branş. Puan: tekli 5/3/2/1, takım 4/1 (beraberlik 2/2).
Madalya tablosu ve genel sıralama her branştan sonra gösterilir; sonunda şampiyon töreni.

## Takım eşleşmeleri
Takım branşları (Sürat Pateni Takım Takibi, Curling, Artistik Patinaj Çiftler, Bobsleigh, Buz Hokeyi) sırayla
`[0,1]v[2,3]`, `[0,2]v[1,3]`, `[0,3]v[1,2]` eşleşmelerini dolaşır.

## Branş özetleri
Bkz. README tablo. Her branşın ayrıntılı kuralları ve kontrolleri `static meta.desc/controls` içinde (oyunda tanıtım kartı).

## Açık tasarım soruları
- Hokeyde kaleci eklemek mi, kaos mu? (Şimdilik kalecisiz.)
- Online çok oyunculu yerine yerel öncelikli; çevrimiçi ileride.
