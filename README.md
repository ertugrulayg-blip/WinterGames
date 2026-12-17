# ❄️ Kış Oyunları – 4 Kişilik Parti Oyunu

Dört arkadaşın aynı ekranda kış olimpiyatlarının **16 branşını** sırayla oynadığı, birbirine vurabildiği,
penguenlerin piste daldığı kaotik bir parti oyunu. Tarayıcıda çalışır, kurulum gerektirmez.

## Çalıştırma
```bash
./tests/serve.sh        # veya: python3 -m http.server 8123
# tarayıcıda: http://localhost:8123
```
(ES modülleri `file://` üzerinden çalışmaz; küçük bir yerel sunucu gerekir.)

## Kontroller (her branşta aynı 6 tuş)
| Oyuncu | Hareket | Aksiyon | Vur |
|---|---|---|---|
| P1 Kırmızı Kartal | W A S D | E | Q |
| P2 Mavi Mors | I J K L | O | U |
| P3 Yeşil Yeti | Ok tuşları | / (veya Sağ Shift) | . (veya Sağ Ctrl) |
| P4 Sarı Sincap | Numpad 8 4 5 6 | Num 9 | Num 7 |

🎮 Gamepad: 1. gamepad P1'i, 2. gamepad P2'yi… kontrol eder (A = Aksiyon, X/B = Vur). Boş kalan oyuncuları bilgisayar oynar.
`Esc` duraklat · `M` ses aç/kapa.

## Dinamik bölünmüş ekran
Birbirine yakın oyuncular **ortak kamerayı** paylaşır. Biri uzaklaşınca kendi görüntüsüne ayrılır;
tekrar yaklaşınca birleşir. Ekran 1–4 parçaya bölünür (titremeyi önlemek için histerezisli).

## Branşlar
| # | Branş | Tür | Özel mekanik |
|---|---|---|---|
| 1 | ⛷️ Alp Disiplini – İniş | Tekli | Kapılar (+3 sn ceza), rampalar, tuck |
| 2 | 💨 Sürat Pateni – Takım Takibi | 2v2 | Takımlar zıt uçlardan, draft, yavaş arkadaşın zamanı sayılır |
| 3 | 🦅 Kayakla Atlama | Tekli | 4 kişi yan yana atlar, havada denge, telemark |
| 4 | 🥌 Curling | 2v2 | Nişan/falso/güç, süpürme, rakip süpürücüyü devirme |
| 5 | 🏂 Snowboard Cross | Tekli | Rampalar, havada vurulursan çakılırsın |
| 6 | 🛷 Kızak (Luge) | Tekli | Buz kanalı, duvara fazla çıkarsan devrilirsin |
| 7 | 💃 Artistik Patinaj – Çiftler | 2v2 | Güç göstergeli atlayışlar, senkron bonusu, piruet |
| 8 | 🎿 Kayaklı Koşu | Tekli | Ritim + dayanıklılık |
| 9 | 🥶 Skeleton | Tekli | Koşarak başlangıç, kafa önde |
| 10 | 🤸 Serbest Stil – Halfpipe | Tekli | Spin, takla, grab; düz inmezsen düşersin |
| 11 | 🚀 Bobsleigh | 2v2 | İkili itiş, pilot direksiyon, frenci rakip boba vurur |
| 12 | 🎯 Biatlon | Tekli | Kayak + atış, ıska = ceza turu, nişan alanı dürtme |
| 13 | ⛸️ Short Track | Tekli | Virajda yatış, bol itiş-kakış |
| 14 | 🧭 Kuzey Kombine | Tekli | Atlama + Gundersen başlangıçlı koşu |
| 15 | 🏔️ Dağ Kayağı (Skimo) | Tekli | Tırmanış, zirvede ok dizisi (fok sökme), iniş |
| 16 | 🏒 Buz Hokeyi 2v2 | 2v2 | Kalecisiz kaos, bodycheck |

Puanlama: tekli branşlarda 5/3/2/1, takım branşlarında kazanan takımın her üyesi 4, kaybeden 1 puan alır.
Takımlar her takım branşında dönüşümlü eşleşir; herkes herkesle takım olur.

## Ekip ajanları
`.claude/agents/` altında Claude Code alt-ajanları tanımlıdır:
`producer` (yapımcı), `game-developer`, `character-artist` (karakter modelleme), `art-director` (sanat yönetmeni),
`sport-designer`, `level-designer`, `audio-designer`, `ui-designer` ve **`qa-tester` (kontrolcü)**.

## Test
```bash
./tests/serve.sh &
node tests/smoke.mjs --ts=10 --shots     # 16 branşı CPU'larla baştan sona oynatır, ekran görüntüsü alır
node tests/smoke.mjs hockey,curling      # sadece seçili branşlar
```
URL parametreleri: `?auto=1&sport=<id>&humans=<n>&ts=<hız>&quick=1`.

## Teknoloji
Three.js (vendor/ içinde, MIT lisansı), derleme adımı yok. Karakterler ve sesler tamamen prosedürel
(harici model/ses dosyası yok).
