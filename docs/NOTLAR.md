# Proje notları ve ortak çalışma günlüğü

Bu dosya Bekir ile Ömer'in ortak defteri. Neler konuşuldu, hangi kararlar alındı, kim neyi değiştirdi, hepsi burada. Kodda bir değişiklik yapan herkes, PR'ını açmadan önce en alttaki **Çalışma günlüğü** bölümüne bir kayıt ekler (şablon aşağıda).

Son güncelleme: 29 Kasım 2026 (Bekir, model kararları uygulandı)

---

## 1. Hocanın geri bildirimi (29 Kasım 2026)

Hoca önceki sunumu beğenmedi. İstediği şey şu:

- **Türkiye'ye göre çalışan, temel ama çalışan bir simülasyon.**
- **Maaştan yola çıkıp emekliliğe kadar toplam birikimin tahmini ve grafiği.**
- **Riskli ve risksiz (devlet tahvili) ayrımı.**
- **Emekliliğe yaklaştıkça risk azalsın** (yaşa göre azalan hisse payı, "glide path").
- **Tüm hayatı simüle edip göstermek yerine:** kullanıcı bugünkü bilgilerini girer, **bu yıl için** öneri alır: ne kadar biriktirsin, ne kadarını riskliye, ne kadarını risksize koysun.
- Sunum çerçevesi: **amaç, ne yaptık, ne çalışıyor.**

## 2. Mevcut durumla karşılaştırma (gap analizi)

**Zaten var**
- Türkiye verisiyle çalışan model: öğretmen maaşı, 5510'a göre emekli aylığı, BIST 100 ve güvenli varlık getirisi, çocuk masrafları, iki maaş senaryosu. İki örnek hane var (öğretmen ailesi, iki memurlu aile).
- Yıl yıl birikim hesabı ve emeklilikteki birikim dağılımı (medyan, %5 kötü durum). API ve arayüz yaşa göre birikim bantlarını çiziyor.
- İki varlıklı yapı (hisse fonu + güvenli varlık) ve "Age-based" kuralı: hisse payı (100 − yaş)%.
- CRRA skoru ve küçük ızgara araması (`lifecycle_sim/score.py` içinde `grid_search`).

**Eksik ya da farklı**
1. Risksiz varlık şu an "mevduat" diye geçiyor, hoca devlet tahvili istiyor. Etiket ve getiri varsayımı güncellenecek (karar 1).
2. **"Bu yıl ne yapmalısın?" öneri kartı yok.** En büyük eksik bu. Hesap büyük ölçüde var, `grid_search` API'ye bağlanmadı ve kart arayüzde yok.
3. Age-based kuralı şu an kötü görünüyor. Sebebi glide path değil: kural %15 biriktiriyor, öğretmen ailesi çocuklu yıllarda ihtiyacının altına düşüyor. Çözüm: karşılaştırmada eşit tasarruf oranı (karar 4) ve ihtiyaç koruması (karar 14).

## 3. Model kararları

> **Durum: 29 Kasım'da Bekir onayladı.** 1, 4, 13 ve 14 numaralı kararlar koda işlendi (PR #8). 5 ve 6 (arama + öneri kartı) sırada. Hocaya sorulacaklar hâlâ açık. Tam tablo, kaynak linkleriyle: [Model kararları: karar, kaynak, gerekçe](https://claude.ai/artifact/4BHCvmk35JE4KQcR4o9Fz4)

Tür: **Kullanıcı** (kişi girer), **Yayımlanmış** (resmi/akademik kaynak), **Varsayım** (bizim seçimimiz, hocaya sorulacak).

| # | Konu | Önerilen karar | Kaynak / gerekçe | Tür |
|---|---|---|---|---|
| 1 | Risksiz varlık | Devlet tahvili (DİBS), reel getiri %2 | TÜİK, son 12 ay DİBS reel +%3,62. %2 temkinli değer | Yayımlanmış + Varsayım |
| 2 | Riskli varlık | BIST 100 fonu, reel ortalama %4, oynaklık %24 | Oynaklık: Taşkıran (2026), aylık s.s. %6,84 × √12. %4 ortalama varsayım | Yayımlanmış + Varsayım |
| 3 | Yaşa göre risk | Hisse payı = (100 − yaş)% | Bogle "yaşın kadar tahvil"; Vanguard hedef tarihli fonlar benzer yol | Yayımlanmış |
| 4 | Kural karşılaştırmasında tasarruf oranı | Tüm kurallarda aynı (%10) | Guide: "common random draws". Yalnız hisse payının etkisi görülsün | Varsayım (yöntem) |
| 5 | Öneri kartındaki tasarruf oranı | Haneye göre küçük ızgara aramasıyla seçilir | Şartname: "bounded policy search" | Yayımlanmış (şartname) |
| 6 | "Bu yıl ne yapmalısın" çıktısı | Bu yılki tasarruf (TL), riskli/risksiz dağılım (TL), emeklilikte beklenen birikim bandı | Guide: kural bugünkü yaş/gelir/servetle karar verir | Yayımlanmış (guide) |
| 7 | Emeklilik geliri | min(%90, %2 × hizmet yılı) × %70 × kariyer ortalama maaşı | 5510 sayılı Kanun. **%70 bizim varsayımımız** (maaşın emekliliğe sayılan kısmı) | Yayımlanmış + Varsayım |
| 8 | Emeklilik yaşı | Kullanıcı girer, örnekte 65 | SGK kuralları kontrol edilecek | Kullanıcı |
| 9 | Maaş | Kullanıcı girer; örnek öğretmen 1/4, 1.057k TL/yıl | Gayriresmi hesaplayıcılar | Kullanıcı |
| 10 | Maaş senaryoları | Reel %1 artış + %2 şok, ya da sabit | Guide: "a few documented scenarios" | Varsayım |
| 11 | Skor | CRRA fayda, γ = 2, iskonto 0,97 | Guide: concave utility; Cocco, Gomes, Maenhout (2005) | Yayımlanmış + Varsayım |
| 12 | Emeklilikte çekim oranı | Birikimin yılda %4'ü | Bengen (1994), kaynak kontrol edilecek | Varsayım |
| 13 | Harcama ihtiyacı | Kullanıcı girer. Örnek: maaşın %85,7'si (906k TL), TÜİK eşdeğer fert ölçeğiyle bölünür: yetişkinler 647k, çocuk başı 129k TL | TÜİK 2025 hanehalkı tasarruf oranı %14,3; eşdeğer fert ölçeği (1 / 0,5 / 0,3) | Kullanıcı |
| 14 | İhtiyaç koruması | Kural maaşın %X'ini biriktirir, ama o yılki harcamayı ihtiyacın altına düşürmez | Şartname kural ailesini bize bırakıyor | Varsayım (yöntem) |

**Kısa açıklamalar (sunumda sorulursa)**
- **Enflasyon ayrıca modellenmiyor.** Model reel çalışıyor: tüm tutarlar Kasım 2026 TL'si, getiriler enflasyondan arındırılmış. "Emeklilikte 5,8M TL" bugünkü parayla 5,8M TL alım gücü demek. Bilinen sınır: tahvil getirisi sabit, enflasyon riski yok sayılıyor.
- **Emekli aylığı örneği:** 23'te başlayıp 65'te emekli olan öğretmen 42 yıl × %2 = %84 bağlama oranı alır. 0,84 × 0,70 × 1.057k ≈ 622k TL/yıl (ayda ~52 bin TL), yani maaşın ~%59'u. Aradaki farkı birikim kapatmalı. %70 bir hedef değil, emekli aylığını hesaplamakta kullanılan çarpan.
- **"Açık" (shortfall):** Kötü piyasa senaryosunda emeklilikte açık çıkması normal; ölçmek istediğimiz şey bu. Çocuklu yıllarda zorla yüksek tasarruf yüzünden çıkan açık ise kuralın hatası, karar 4 ve 14 bunu düzeltiyor.
- **CRRA eşdeğer harcama:** Ham CRRA skoru kurallar arasında neredeyse aynı çıkıyor (~27,25). Bunun yerine "aynı memnuniyeti veren sabit yıllık harcama" (certainty-equivalent) gösteriliyor; daha kolay anlaşılıyor. Örnek (maaş artarsa): Steady saver 1.021k, Cautious 1.014k, Age-based 1.005k TL.

**Hocaya sorulacaklar**
- [ ] Risksiz varlık için %2 reel mi, son yılın DİBS değeri (%3,6) mı?
- [ ] BIST 100 için %4 reel ortalama kabul edilebilir mi?
- [ ] Glide path için (100 − yaş) yeterli mi, Vanguard tipi bir yol da karşılaştırılmalı mı?
- [ ] Risk tercihi γ = 2 uygun mu?
- [ ] Emeklilik yaşı ve 5510 hesabındaki %70 payı nasıl doğrulanır?
- [ ] Harcama ihtiyacı için ülke ortalaması tasarruf oranı (%14,3) kullanılabilir mi?

## 4. Uygulama akışı (hedef)

1. **Kullanıcı girer:** yaş, işe başlama yaşı, emeklilik yaşı, aylık net maaş (varsa eşinki), bugünkü birikim, harcama ihtiyacı, çocuk sayısı.
2. **Policy search:** Küçük bir aday kural ızgarası (tasarruf oranı, hisse payı veya glide path, çekim oranı). Her aday aynı 1.000 senaryoda çalışır, CRRA skoruyla puanlanır. En iyisi, görmediği yeni 1.000 senaryoda tekrar test edilir ("fresh paths").
3. **Öneri kartı:** "Bu yıl X TL biriktir, Y TL harca. Birikimin Z TL'sini hisseye (BIST fonu), W TL'sini devlet tahviline koy. Böyle devam edersen emeklilikte birikimin muhtemelen A–B TL aralığında olur, açık verme ihtimalin %P." Yanında 3 temel kuralla karşılaştırma grafiği.

## 5. Yapılanlar

| Tarih | Kim | Ne | Nerede |
|---|---|---|---|
| Ekim 2026 | Bekir | Simülatör, temel kurallar, API, testler; ikinci örnek hane | `lifecycle_sim/`, `api/`, `tests/` |
| Kasım 2026 | Ömer | React + TypeScript + Plotly arayüzü, taslak CRRA skoru, `grid_search`, Docker ve CI | PR #2 |
| 29 Kas 2026 | Bekir | Arayüzde maaş **aylık net** olarak giriliyor (API'ye yıllık gidiyor) | PR #4 |
| 29 Kas 2026 | Bekir | Yeni planlayıcı tasarımı eklendi, artık varsayılan sayfa `/` | PR #5, PR #6 (`frontend/src/planner/`) |
| 29 Kas 2026 | Bekir | Eski arayüz yalnızca `/#/classic` adresinden açılıyor (buton kaldırıldı) | PR #6 (`frontend/src/main.tsx`) |
| 29 Kas 2026 | Bekir | Hocanın geri bildirimi değerlendirildi, model kararları tablosu hazırlandı ve onaylandı | [Model kararları](https://claude.ai/artifact/4BHCvmk35JE4KQcR4o9Fz4) |
| 29 Kas 2026 | Bekir | Model kararları koda işlendi: devlet tahvili, TÜİK'e göre harcama ihtiyacı, eşit tasarruf oranı, ihtiyaç koruması | PR #8 |
| 29 Kas 2026 | Bekir | Canva'da 3 sunum taslağı (akademik, koyu, sıcak/minimal); tasarım seçimi ertelendi | Canva |

## 6. Sıradaki işler

- [x] Model kararlarını onayla, sonra kodu güncelle (risksiz = devlet tahvili, TÜİK harcama ihtiyacı, eşit tasarruf oranı, ihtiyaç koruması) — Bekir (PR #8)
- [ ] `grid_search`'ü API'ye bağla (ör. `POST /recommend`) — Bekir / Ömer
- [ ] Arayüze "Bu yılki önerin" kartı — Ömer
- [ ] Canva tasarımını seç, 1. taslaktaki uydurma rakamları (540k, %2,1, %3,4) gerçek sonuçlarla değiştir; sonuç slaytlarını PR #8'in yeni rakamlarıyla güncelle — Bekir
- [ ] Bundan sonraki PR'ları birbirimize review ettirelim (hoca review edilmiş PR görmek istiyor)

**Önerilen slayt yapısı (2 Aralık)**
1. Amaç: bir memur ailesine "bu yıl ne kadar biriktirmeli, nereye yatırmalı" sorusunu cevaplamak
2. Örnek hane (Türkiye verisi, rakamlarla)
3. Nasıl hesaplıyoruz: bütçe denklemi, riskli/risksiz, yaşla azalan risk
4. Ne çalışıyor: emekliliğe kadar birikim grafiği ve 3 kuralın karşılaştırması
5. Canlı demo: bilgileri gir, bu yılki öneriyi ve emeklilik tahminini gör
6. Sonraki adımlar: kural araması ve duyarlılık analizi

Her slaytta bir mesaj ve bir görsel, en fazla 30-40 kelime.

## 7. Çalışma kuralları

- Bekir'in PR'ları CI geçince doğrudan `main`'e birleştirilir, Ömer'in onayı beklenmez (29 Kasım kararı).
- Model kararlarındaki bir değeri değiştiren herkes hem bu dosyadaki tabloyu hem README'deki varsayım tablosunu günceller.
- Demo öncesi: `cd frontend && npm ci && npm run build`, sonra `uvicorn api.main:app`. Aksi halde `/` eski `web/index.html`'e düşer.

---

## Çalışma günlüğü

Her değişiklikte **en üste** yeni bir kayıt ekle (en yeni üstte). PR açarken bu kaydı da aynı PR'a koy.

**Şablon (kopyala):**

```markdown
### GG.AA.YYYY — Ad — Kısa başlık
- **Ne değişti:** ...
- **Neden:** (hangi karar / geri bildirim / hata)
- **Dosyalar:** `...`
- **PR:** #...
- **Açık kalan / dikkat:** ... (yoksa "yok")
```

### 29.11.2026 — Bekir — Model kararları koda işlendi
- **Ne değişti:**
    - Risksiz varlık artık "devlet tahvili (DİBS)", reel %2 (kaynak TÜİK, son 12 ay +%3,62). Arayüz ve README etiketleri güncellendi.
    - Harcama ihtiyacı TÜİK 2025 hanehalkı tasarruf oranına (%14,3) göre: öğretmen ailesi 647k + çocuk başı 129k (eskiden 750k + 100k), iki memurlu aile 1.361k + 272k (eskiden 1.300k + 150k).
    - Üç temel kuralın hepsi %10 biriktiriyor (Age-based eskiden %15).
    - Yeni kural seçeneği `protect_need` (varsayılan açık): çalışırken tasarruf, o yılki harcamayı ihtiyacın altına düşürmez. Yeni el hesabı testi eklendi.
- **Neden:** Hocanın geri bildirimi ve onaylanan model kararları 1, 4, 13, 14.
- **Sonuç (öğretmen ailesi, maaş artar):** açık veren yol oranı Steady %77 → %0, Age-based %100 → %0, Cautious %71 → %0. Age-based artık kötü durumda (%5) Steady'den iyi (3,3M ve 2,6M TL). CRRA eşdeğer harcama: Steady 1.021k, Age-based 1.018k, Cautious 1.014k TL.
- **Dosyalar:** `lifecycle_sim/params.py`, `lifecycle_sim/rules.py`, `lifecycle_sim/simulator.py`, `tests/test_simulator.py`, `tests/test_score_and_grid.py`, `frontend/src/format.ts`, `frontend/src/types.ts`, `frontend/src/planner/PlannerPage.tsx`, `frontend/src/components/RuleComparisonChart.tsx`, `README.md`
- **PR:** #8
- **Açık kalan / dikkat:** Öneri kartı ve `grid_search`'ün API'ye bağlanması sırada. Canva sunumundaki sonuç rakamları eski.

### 29.11.2026 — Bekir — Ortak not dosyası açıldı
- **Ne değişti:** `docs/NOTLAR.md` eklendi: hocanın geri bildirimi, gap analizi, önerilen model kararları, yapılanlar, sıradaki işler. README'ye ve PR şablonuna bağlantı eklendi.
- **Neden:** Ömer'in konuşulanları ve kararları tek yerden görmesi, kendi değişikliklerini de buraya yazması için.
- **Dosyalar:** `docs/NOTLAR.md`, `README.md`, `.github/pull_request_template.md`
- **PR:** #7
- **Açık kalan / dikkat:** Model kararları hâlâ onay bekliyor, kod değişmedi.
