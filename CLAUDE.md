# Kış Oyunları – proje notları

Tarayıcıda çalışan, Three.js ile yazılmış 4 kişilik yerel parti oyunu. Derleme adımı yok; `index.html` + `src/*.js` ES modülleri.

- Çalıştır: `./tests/serve.sh` → http://localhost:8123
- Test: `node tests/smoke.mjs [id,...] [--ts=10] [--shots]` (sunucu açık olmalı). Her değişiklikten sonra ilgili branşı çalıştır.
- Mimari ve kurallar: `.claude/agents/game-developer.md`. Tasarım: `docs/GDD.md`. Görsel kurallar: `docs/ART_BIBLE.md`.
- Kullanıcıya görünen metinler Türkçe; kod ve yorumlar İngilizce.
- Ekip ajanları `.claude/agents/` altında; hata avı için `qa-tester` kullan.
