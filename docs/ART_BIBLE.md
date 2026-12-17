# Sanat Kitabı – Kış Oyunları

## Stil
Parlak, neşeli, düşük poligonlu çizgi film kışı. Karakterler `MeshToonMaterial` (2 tonlu gölgeleme),
çevre `MeshLambertMaterial` + `flatShading`. Gerçek gölge yok; her karakterin altında yumuşak "blob" gölge.

## Palet (`src/world.js PALETTE`)
- Gökyüzü: #5aa9e6 → #dff3ff (gradyan kubbe + aynı renkte sis)
- Kar: #f4f8ff, gölgeli kar #cfe0f2 · Buz: #bfe6ff / #8fcfff
- Çam: #2f6b4f / #1f4d3a · Güvenlik ağı: turuncu #ff7a1a · Pist kenarı: mavi #2f80ed
- **Oyuncu renkleri (değişmez):** P1 #e63946 kırmızı, P2 #2f80ed mavi, P3 #2bb673 yeşil, P4 #f4b400 sarı

## Karakterler
- Tıknaz oranlar: büyük kafa (~%30 boy), şişme mont, kısa bacaklar. Boy ~2 birim (1 birim = 1 m).
- Her oyuncunun imza şapkası: Kartal bere, Mors kulaklıklı şapka, Yeti uzun ponponlu bere, Sincap viking miğferi.
- Göğüste beyaz numara önlüğü, boyunda atkı (rüzgârda dalgalanır).
- Komik ifade: düşünce X gözler + dönen yıldızlar; havada/sevinçte "O" ağız.

## Kamera
- Yarışlar: takipçi kamera, grubun arkasından ve hafif yukarıdan; grup yayıldıkça uzaklaşır.
- Arena: sabit yönlü (ekrana göre kontrol), oyunculara göre kayan kamera.
- Bölünmüş ekran sınırları 4 px beyaz çizgi.

## UI
- Kalın, yuvarlak yazı; beyaz metin + koyu lacivert (#1b2340) kontur.
- Oyuncu panelleri alt şeritte, kendi renginde çerçeve. Spiker satırları sol üstte beyaz baloncuk.
- Vuruş sözcükleri sarı (#ffe14d): PAT!, ÇAT!, BAM!, KÜT!, ŞLAK!
