# Proje notları ve ortak çalışma günlüğü

Bu dosya Bekir ile Ömer'in ortak defteri. Neler konuşuldu, hangi kararlar alındı, kim neyi değiştirdi, hepsi burada. Kodda bir değişiklik yapan herkes, PR'ını açmadan önce en alttaki **Çalışma günlüğü** bölümüne bir kayıt ekler (şablon aşağıda).

Son güncelleme: 30 Aralık 2026 (Ömer, 6 adımlı sade Customer Wizard, tıklanabilir Spaghetti Path Drawer ve How It Works hikâyesi). Değişikliklerin adım adım anlatımı: [DEGISIKLIKLER.md](DEGISIKLIKLER.md)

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
1. ~~Risksiz varlık "mevduat" diye geçiyordu.~~ **Çözüldü (PR #9):** artık devlet tahvili (karar 1).
2. ~~"Bu yıl ne yapmalısın?" öneri kartı yok.~~ **Çözüldü (Adım 13):** `POST /recommend` ve klasik arayüzdeki "Your plan for this year" kartı.
3. **Çözüldü (PR #9).** Age-based kuralı eskiden kötü görünüyordu. Sebebi glide path değil: kural %15 biriktiriyor, öğretmen ailesi çocuklu yıllarda ihtiyacının altına düşüyor. Çözüm: karşılaştırmada eşit tasarruf oranı (karar 4) ve ihtiyaç koruması (karar 14).

## 3. Model kararları

> **Durum: 29 Kasım'da Bekir onayladı.** 1, 4, 13 ve 14 numaralı kararlar koda işlendi (PR #9). 5 ve 6 (arama + öneri kartı) 1 Aralık'ta uygulandı (Adım 13). Hocaya sorulacaklar hâlâ açık. Tam tablo, kaynak linkleriyle: [Model kararları: karar, kaynak, gerekçe](https://claude.ai/artifact/4BHCvmk35JE4KQcR4o9Fz4)

Tür: **Kullanıcı** (kişi girer), **Yayımlanmış** (resmi/akademik kaynak), **Varsayım** (bizim seçimimiz, hocaya sorulacak).

| # | Konu | Karar | Kaynak / gerekçe | Tür | Durum |
|---|---|---|---|---|---|
| 1 | Risksiz varlık | Devlet tahvili (DİBS), reel getiri %2 | TÜİK, son 12 ay DİBS reel +%3,62. %2 temkinli değer | Yayımlanmış + Varsayım | ✅ Uygulandı (PR #9) |
| 2 | Riskli varlık | BIST 100 fonu, reel ortalama %4, oynaklık %24 | Oynaklık: Taşkıran (2026), aylık s.s. %6,84 × √12. %4 ortalama varsayım | Yayımlanmış + Varsayım | Kodda (ilk sürümden beri) |
| 3 | Yaşa göre risk | Hisse payı = (100 − yaş)% | Bogle "yaşın kadar tahvil"; Vanguard hedef tarihli fonlar benzer yol | Yayımlanmış | Kodda (ilk sürümden beri) |
| 4 | Kural karşılaştırmasında tasarruf oranı | Tüm kurallarda aynı (%10) | Guide: "common random draws". Yalnız hisse payının etkisi görülsün | Varsayım (yöntem) | ✅ Uygulandı (PR #9) |
| 5 | Öneri kartındaki tasarruf oranı | Haneye göre küçük ızgara aramasıyla seçilir: 80 kural (35 sabit, 25 yaşla artan, 20 ihtiyaçtan artanın payı) × (80…120 − yaş)% hisse, açık ihtimali ≤ %5 olanlar arasında en yüksek CRRA | Şartname: "bounded policy search" | Yayımlanmış (şartname) + Varsayım (%5 sınırı) | ✅ Uygulandı (Adım 13, 28 Aralık'ta 80 kurala çıktı) |
| 6 | "Bu yıl ne yapmalısın" çıktısı | Bu yılki tasarruf (TL), riskli/risksiz dağılım (TL), emeklilikte beklenen birikim bandı | Guide: kural bugünkü yaş/gelir/servetle karar verir | Yayımlanmış (guide) | ✅ Uygulandı (Adım 13) |
| 7 | Emeklilik geliri | min(%90, %2 × hizmet yılı) × %70 × kariyer ortalama maaşı | 5510 sayılı Kanun. **%70 bizim varsayımımız** (maaşın emekliliğe sayılan kısmı) | Yayımlanmış + Varsayım | Kodda (ilk sürümden beri) |
| 8 | Emeklilik yaşı | Kullanıcı girer, örnekte 65 | SGK kuralları kontrol edilecek | Kullanıcı | Kodda (ilk sürümden beri) |
| 9 | Maaş | Kullanıcı girer; örnek öğretmen 5/2 uzman, 1.041k TL/yıl; memur 7/2 830k, hemşire 7/2 945k | 657 maaş tablosuyla hesap (`career.py`), Temmuz 2026 | Kullanıcı | Kodda (ilk sürümden beri) |
| 10 | Maaş senaryoları | Reel %1 artış + %2 şok, ya da sabit | Guide: "a few documented scenarios" | Varsayım | Kodda (ilk sürümden beri) |
| 11 | Skor | CRRA fayda, γ = 2, iskonto 0,97 | Guide: concave utility; Cocco, Gomes, Maenhout (2005) | Yayımlanmış + Varsayım | Kodda (PR #2, taslak) |
| 12 | Emeklilikte çekim oranı | Birikimin yılda %4'ü | Bengen (1994), kaynak kontrol edilecek | Varsayım | Kodda (ilk sürümden beri) |
| 13 | Harcama ihtiyacı | Temel harcama (çift 356k, çocuk başı 71k TL) + kira ya da kredi taksiti + araba (128k) ya da toplu taşıma | TÜİK 2025 eşdeğer fert başına harcama (ayda 33.521 TL) × temel kalemler %41,5 × fiyat artışı 1,4233 × eşdeğer fert ölçeği (1 / 0,5 / 0,3). Kira ve araba kullanıcıdan | Kullanıcı + Varsayım (hangi kalemler temel) | ✅ Uygulandı (24 Aralık) |
| 14 | İhtiyaç koruması | Kural maaşın %X'ini biriktirir, ama o yılki harcamayı ihtiyacın altına düşürmez | Şartname kural ailesini bize bırakıyor | Varsayım (yöntem) | ✅ Uygulandı (PR #9) |

**Kısa açıklamalar (sunumda sorulursa)**
- **Enflasyon ayrıca modellenmiyor.** Model reel çalışıyor: tüm tutarlar Kasım 2026 TL'si, getiriler enflasyondan arındırılmış. "Emeklilikte 5,8M TL" bugünkü parayla 5,8M TL alım gücü demek. Bilinen sınır: tahvil getirisi sabit, enflasyon riski yok sayılıyor.
- **Emekli aylığı örneği:** 23'te başlayıp 65'te emekli olan öğretmen 42 yıl × %2 = %84 bağlama oranı alır. 0,84 × 0,70 × 1.057k ≈ 622k TL/yıl (ayda ~52 bin TL), yani maaşın ~%59'u. Aradaki farkı birikim kapatmalı. %70 bir hedef değil, emekli aylığını hesaplamakta kullanılan çarpan.
- **"Açık" (shortfall):** Kötü piyasa senaryosunda emeklilikte açık çıkması normal; ölçmek istediğimiz şey bu. Çocuklu yıllarda zorla yüksek tasarruf yüzünden çıkan açık ise kuralın hatası, karar 4 ve 14 bunu düzeltiyor.
- **CRRA eşdeğer harcama:** Ham CRRA skoru kurallar arasında neredeyse aynı çıkıyor (~27,25). Bunun yerine "aynı memnuniyeti veren sabit yıllık harcama" (certainty-equivalent) gösteriliyor; daha kolay anlaşılıyor. Örnek (maaş artarsa, PR #9 öncesi değerlerle): Steady saver 1.021k, Cautious 1.014k, Age-based 1.005k TL. Yeni değerlerle tekrar hesaplanmalı.

**Hocaya sorulacaklar**
- [ ] Risksiz varlık için %2 reel mi, son yılın DİBS değeri (%3,6) mı?
- [ ] BIST 100 için %4 reel ortalama kabul edilebilir mi?
- [ ] Glide path için (100 − yaş) yeterli mi, Vanguard tipi bir yol da karşılaştırılmalı mı?
- [ ] Risk tercihi γ = 2 uygun mu?
- [ ] Emeklilik yaşı ve 5510 hesabındaki %70 payı nasıl doğrulanır?
- [ ] Harcama ihtiyacında hangi kalemler temel sayılmalı? Şu an restoran, tütün, eğlence ve sigorta dışarıda.

## 4. Uygulama akışı (hedef)

1. **Kullanıcı girer:** yaş, işe başlama yaşı, emeklilik yaşı, aylık net maaş (varsa eşinki), bugünkü birikim, harcama ihtiyacı, çocuk sayısı.
2. **Policy search:** Küçük bir aday kural ızgarası (tasarruf oranı, hisse payı veya glide path, çekim oranı). Her aday aynı 1.000 senaryoda çalışır, CRRA skoruyla puanlanır. En iyisi, görmediği yeni 1.000 senaryoda tekrar test edilir ("fresh paths").
3. **Öneri kartı:** "Bu yıl X TL biriktir, Y TL harca. Birikimin Z TL'sini hisseye (BIST fonu), W TL'sini devlet tahviline koy. Böyle devam edersen emeklilikte birikimin muhtemelen A–B TL aralığında olur, açık verme ihtimalin %P." Yanında 3 temel kuralla karşılaştırma grafiği.

## 5. Adım adım ne yaptık

Projenin başından bugüne sırasıyla. Her adımda ne yapıldığı, neden yapıldığı ve nerede olduğu yazıyor.

**Adım 0: İlk sunum (Ekim 2026).** Proje tanımı, gereksinimler ve zaman planı anlatıldı. Henüz kod yoktu. Hoca bu sunumu beğenmedi (bkz. Adım 7).

**Adım 1: Türkiye'ye göre kalibrasyon (26 Kasım).** Modeli Türkiye verisine ve bir memur ailesine dayandırmaya karar verdik. Örnek hane: öğretmen 1/4, 35 yaşında, 23'ünde işe başlamış, 65'te emekli, eşi çalışmıyor, 2 çocuk. Maaş Temmuz 2026 neti + aile yardımı ≈ 1.057k TL/yıl. Emekli aylığı 5510'a göre, BIST 100 oynaklığı Taşkıran (2026)'dan. Tüm tutarlar reel (Kasım 2026 TL).

**Adım 2: İlk çalışan sürüm (26 Kasım, Bekir, commit `21a30aa`).** Projenin temeli bu commit:
- `lifecycle_sim/`: yıl yıl bütçe denklemiyle çalışan simülatör, 3 temel kural (Steady saver, Cautious, Age-based), sabit tohumla (seed) rastgele gelecekler, %95 aralıklı özet ölçüler
- `api/`: FastAPI, `POST /simulate` tüm kuralları aynı gelecekler üzerinde çalıştırıyor
- `web/index.html`: sonuçları API'den alıp çizen ilk arayüz
- `tests/`: README'deki iki el hesabı örneği, değişmez kurallar, tekrarlanabilirlik, geleceği görmeme (no-lookahead) ve API testleri (12 test)
- CI: GitHub Actions her push ve PR'da testleri çalıştırıyor

**Adım 3: İkinci örnek hane (26 Kasım, Bekir, PR #1).** İki memurlu aile eklendi (memur 9/1 + hemşire 5/1, 1 çocuk). `GET /households` örnek haneleri listeliyor, arayüzde iki hane arasında geçiş butonu var. Ömer review edip birleştirdi (28 Kasım).

**Adım 4: React arayüzü ve skor (27 Kasım, Ömer, PR #2).**
- `frontend/`: React + TypeScript + Plotly arayüzü (`App.tsx`, kural karşılaştırma grafiği, format yardımcıları ve testleri)
- `lifecycle_sim/score.py`: taslak CRRA skoru (γ = 2, iskonto 0,97) ve küçük ızgara araması `grid_search`
- `tests/test_score_and_grid.py`, Dockerfile, docker-compose, CI'a frontend build adımı
- Bekir birleştirdi (28 Kasım).

**Adım 5: Demo hazırlık kontrolü (28 Kasım).** `main` baştan sona test edildi: 19 backend testi, frontend typecheck + 7 test + build geçti, uygulama uçtan uca çalışıyor. İki şey fark edildi: `frontend/dist` git'e girmediği için önce `npm run build` yapılmazsa `/` eski arayüzü açıyor, ve ham CRRA skoru tüm kurallarda ~27,25 çıkıyor (bu yüzden sunumda CRRA eşdeğer harcama gösteriliyor). README düzeltmesi PR #3'te, **hâlâ açık (taslak)**.

**Adım 6: Aylık maaş girişi (29 Kasım, PR #4).** Arayüzde maaş artık **aylık net** olarak giriliyor (insanlar maaşını aylık bilir). API'ye yine yıllık gidiyor (`monthlyToYearly` = ×12, `frontend/src/format.ts`).

**Adım 7: Hocanın geri bildirimi (29 Kasım).** Hoca Türkiye'ye göre temel bir simülasyon, maaştan emekliliğe birikim grafiği, riskli/risksiz (devlet tahvili) ayrımı, yaşla azalan risk ve "bu yıl ne yapmalısın" önerisi istedi (ayrıntı: Bölüm 1). Mevcut projeyle karşılaştırıldı (Bölüm 2).

**Adım 8: Model kararları tablosu (29 Kasım).** Her parametre ve kural için "karar, kaynak, gerekçe" tablosu hazırlandı: [Model kararları](https://claude.ai/artifact/4BHCvmk35JE4KQcR4o9Fz4). Önce 13 karar vardı; sonra harcama ihtiyacı TÜİK verisine bağlandı (%85,7, eşdeğer fert ölçeği) ve 14. karar "ihtiyaç koruması" eklendi. Özet Bölüm 3'te. **Bekir'in onayını bekliyor, koda işlenmedi.**

**Adım 9: Canva sunum taslakları (29 Kasım).** Aynı içerikle 3 tasarım hazırlandı (akademik, koyu tema, sıcak/minimal). Tasarım seçimi ertelendi. Not: 1. taslağın "Live demo" slaytındaki rakamlar (540k, %2,1, %3,4) Canva'nın uydurması, değiştirilecek.

**Adım 10: Yeni arayüz (29 Kasım, PR #5 ve #6).**
- PR #5: ikinci bir planlayıcı tasarımı eklendi (`frontend/src/planner/PlannerPage.tsx`, `planner.css`)
- PR #6: yeni tasarım varsayılan sayfa oldu (`/`). Eski arayüz yalnızca `/#/classic` adresinden açılıyor, "Classic" butonu kaldırıldı. Yönlendirme `frontend/src/main.tsx` içindeki küçük hash router'da.

**Adım 11: Bu not dosyası (29 Kasım, PR #7).** `docs/NOTLAR.md`, PR şablonu ve README bağlantısı eklendi. Bundan sonraki her değişiklik aşağıdaki Çalışma günlüğüne yazılacak.

**Adım 12: Model kararları koda işlendi (29 Kasım, PR #9).** Bekir karar tablosunu onayladı, 1, 4, 13 ve 14 numaralı kararlar uygulandı:
- Risksiz varlık artık **devlet tahvili (DİBS)**, reel %2. Arayüz ve README etiketleri güncellendi.
- Harcama ihtiyacı TÜİK'e dayanıyor: öğretmen ailesinde yetişkinler **647k + çocuk başı 129k TL** (eskiden 750k + 100k). İki memurlu ailede 1.361k + 272k (eskiden 1.300k + 150k).
- Üç temel kuralın hepsi **%10** biriktiriyor (Age-based eskiden %15). Kurallar arasındaki tek fark artık hisse payı.
- Yeni `Rule.protect_need` (**ihtiyaç koruması**, varsayılan açık): tasarruf, o yılki harcamayı ihtiyacın altına düşürmez. Planlayıcıdaki "bu yıl" önizlemesi de aynı korumayı uyguluyor.
- 20 backend testi (ihtiyaç koruması için yeni el hesabı testi), frontend 9 test.

**Sonuç (öğretmen ailesi, maaş artıyor):** açık veren yol oranı tüm kurallarda **%0** oldu (önce Steady %77, Age-based %100, Cautious %71). Emeklilikte kötü durum (%5'lik dilim) birikimi: **Cautious 4,4M, Age-based 3,3M, Steady 2,6M TL**. Yani hocanın önerdiği yaşa göre azalan risk artık Steady'den daha iyi çıkıyor.

**Adım 13: "Bu yılki planın" öneri kartı (1 Aralık, Bekir).** Karar 5 ve 6 uygulandı:
- `lifecycle_sim/recommend.py`: 35 aday kural (tasarruf %0, %5, …, %30 × hisse payı (80, 90, 100, 110, 120 − yaş)%, emeklilikte %4 çekim). Hepsi yaşla azalan risk, yani hocanın istediği glide path. Her aday aynı 1.000 senaryoda CRRA ile puanlanıyor. Açık ihtimali en fazla %5 olanlar arasında en yüksek puanlı seçiliyor. Seçilen kural ve 3 temel kural, aramanın görmediği yeni 1.000 senaryoda tekrar test ediliyor (fresh paths).
- `Rule.glide_start`: hisse payı (glide_start − yaş)%. Varsayılan 100, yani Age-based kuralı değişmedi.
- `POST /recommend` (~0,1 sn): bu yılki tasarruf, harcama, hisse fonu ve tahvil tutarları (TL), emeklilikteki birikim bandı, açık ihtimali ve 3 kuralla karşılaştırma.
- Klasik arayüzde (`/#/classic`) hane bilgilerinin hemen altında büyük "Your plan for this year" kartı: 4 kutu (biriktir / harca / hisse / tahvil), hisse-tahvil çubuğu, emekliliğe kadar birikim grafiği, 3 kuralla karşılaştırma tablosu ve "nasıl seçildi" açıklaması.

**Sonuç (öğretmen ailesi, maaş artar):** Bu yıl **53k TL biriktir** (ayda ~4,4k), 1.004k harca; 353k birikimin **300k'sı hisse fonuna (%85), 53k'sı tahvile**. Hisse payı her yıl 1 puan düşer, 65'te %55. Emeklilikte birikim muhtemelen 2,2M–4,7M TL (medyan 3,1M), açık ihtimali %0.

**Dikkat (sunumda sorulabilir):** Arama öğretmen ailesine temel kurallardan (%10) daha az, %5 tasarruf öneriyor. Sebebi model: iskonto 0,97 bugünkü harcamayı öne çekiyor, 5510 emekli aylığı maaşın ~%59'unu karşılıyor ve miras (bequest) ağırlığı 0. Daha yüksek tasarruf için γ, β ya da emeklilikte gelir hedefi hocayla konuşulmalı. İki memurlu aile maaş sabitken %15 tasarruf ve (80 − yaş)% hisse alıyor, yani öneri haneye göre değişiyor.

## 6. Sıradaki işler

- [x] Model kararlarını onayla, sonra kodu güncelle (risksiz = devlet tahvili, TÜİK harcama ihtiyacı, eşit tasarruf oranı, ihtiyaç koruması) — Bekir (PR #9)
- [x] `grid_search`'ü API'ye bağla (`POST /recommend`) — Bekir (Adım 13)
- [x] Klasik arayüze "Bu yılki planın" kartı — Bekir (Adım 13)
- [ ] Yeni tasarıma (`/`) da öneri kartı (istenirse) — Ömer
- [ ] Canva tasarımını seç, 1. taslaktaki uydurma rakamları (540k, %2,1, %3,4) gerçek sonuçlarla değiştir; sonuç slaytlarını PR #9'in yeni rakamlarıyla güncelle — Bekir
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

### 31.12.2026 — Bekir — Sihirbaz bir kez doldurulunca tekrar sorulmuyor
- **Ne değişti:** Sihirbaz bitirildikten sonra Research Workbench'ten Customer Advisor'a dönünce girilen bilgilerle hazır plan açılıyor. Yarıda bırakılan sihirbaz kaldığı adımdan devam ediyor. Research'teki "Open Wizard" bağlantısı formu yine açıyor.
- **Neden:** Bekir'in isteği. Sihirbazın durumu her sekme geçişinde sıfırlanıyordu.
- **Dosyalar:** `frontend/src/WorkspaceApp.tsx`, `frontend/src/advisor/AdvisorExperience.tsx`
- **PR:** #25 üzerine
- **Açık kalan / dikkat:** Sayfa yenilenirse bilgiler sıfırlanır (önceden de öyleydi).

### 31.12.2026 — Bekir — PR 25'te iki görsel düzeltme
- **Ne değişti:** Timeline adımında kaydırıcıların altındaki yaş etiketleri artık kaydırıcının o yaşta durduğu yere denk geliyor. Research Workbench grafiklerinde sol eksen boşluğu etikete göre açılıyor; `1000k TL` artık `000k TL` diye kesilmiyor.
- **Neden:** Etiketler eşit aralıkla diziliyordu, "60" yazan yer aslında 55'ti. Sol boşluk uzun etiketlere yetmiyordu.
- **Dosyalar:** `frontend/src/advisor/AdvisorWizard.tsx`, `frontend/src/advisor/advisor.css`, `frontend/src/research/SimulationStoryTab.tsx`, `frontend/src/research/MonteCarloTab.tsx`, `frontend/src/research/TopPoliciesTab.tsx`
- **PR:** #25 üzerine
- **Açık kalan / dikkat:** Model ve API değişmedi.

### 30.12.2026 — Ömer — 6 adımlı son kullanıcı Wizard'ı, tıklanabilir Monte Carlo Path Drawer ve How It Works hikâyesi
- **Ne değişti:**
    - **Customer Advisor Wizard (`AdvisorWizard.tsx`, `advisor.css`):** 3 uzun ve yoğun ekran yerine her adımı tek ekrana sığan **6 sakin mikro adım** (`1. Career → 2. Timeline → 3. Income → 4. Home → 5. Risk → 6. Safety`), ikonlu kartlar, 3 renkli canlı yaşam çizelgesi, tek tık çocuk pill'leri ve `Just me / Me + partner` seçici eklendi. Tüm parasal alanlar `k TL` yerine gerçek `TL` (`86,750 TL / mo`) ile yazılır hale getirildi; serbest yazma/silme sırasında yuvarlama/imleç sıçramasını önleyen `TLNumberInput` ve `IntDraftInput` bileşenleri eklendi. Plan ekranındaki üst profil pill'leri 4 adıma (`Career`, `Income`, `Home`, `Style`) bağlandı.
    - **Tıklanabilir Spaghetti Plot + Path Detail Drawer (`PlotlyChart.tsx`, `MonteCarloTab.tsx`, `PathDetailDrawer.tsx`):** `PlotlyChart`'a `plotly_click` desteği eklendi. Spaghetti grafiğindeki herhangi bir patika çizgisine doğrudan tıklayınca sağdan **Path Detail Drawer** açılıyor; çalışan `#1 Winner` strateji satırı, `Min/p5/Median/p95/Max` hızlı geçişi, 4 teşhis KPI'ı (`At 65`, `End at 90`, `Path avg BIST`, `Worst crash year`), 2 senkron mini grafik (*Path Wealth vs. Median* ve *Yıllık BIST Getirileri*), tıklanan yaşa odaklanan bütçe denklemi kanıtı ve 56 yıllık tablo gösteriliyor.
    - **Research Workbench sadeleştirmesi & Step 3 netleştirmesi (`ResearchView.tsx`, `SimulationStoryTab.tsx`, `TopPoliciesTab.tsx`, `wizardProfile.ts`):** Tam genişlikli sol parametre raylı akademik görünüm korunarak **`How It Works`** 4 adımlı simülasyon hikâyesi eklendi; `Monte Carlo Lab` sekmesindeki 56 satırlık tablo kalabalığı yan drawer'a taşındı; `Theory & Calibration` 3 ayrı alt görünüme ayrıldı. `top3` nesnesinde üst seviye `saving_rate` olmadığında çıkan `NaN%` hatası giderildi; ramp kuralları artık gizemli `0% → 15%` yerine **`4.4% now → 15% at 64`** (*Career ramp 0% at age 23 → 15% at 64*) şeklinde, Top 3 lejandları da hisse glide payı dahil (`#1` düz kalın, `#2` kesikli) çiziliyor.
- **Neden:** Son kullanıcı Wizard'ının daha sade ve yazımı rahat olması, araştırmacının simülasyon sürecini adım adım izleyebilmesi ve Spaghetti grafiğinde herhangi bir geleceğe tıklayıp yıl yıl detayını görebilmesi.
- **Dosyalar:** `frontend/src/advisor/AdvisorWizard.tsx`, `frontend/src/advisor/AdvisorPlanView.tsx`, `frontend/src/advisor/advisor.css`, `frontend/src/components/PlotlyChart.tsx`, `frontend/src/plotly.d.ts`, `frontend/src/types.ts`, `frontend/src/lib/wizardProfile.ts`, `frontend/src/lib/wizardProfile.test.ts`, `frontend/src/research/PathDetailDrawer.tsx`, `frontend/src/research/SimulationStoryTab.tsx`, `frontend/src/research/MonteCarloTab.tsx`, `frontend/src/research/TopPoliciesTab.tsx`, `frontend/src/research/ResearchView.tsx`, `frontend/src/workspace.css`, `docs/NOTLAR.md`
- **PR:** (açılacak)
- **Açık kalan / dikkat:** Yalnızca `frontend/` ve `docs/NOTLAR.md` değişti (`lifecycle_sim/` ve `api/main.py` dokunulmadı). `108 pytest + 23 vitest` geçti, `frontend/dist` derlendi.

### 30.12.2026 — Bekir — Uygulama açık temayla başlıyor
- **Ne değişti:** Bütün sayfalar açık (light) temayla açılıyor. Önceden bilgisayarın temasına bakıyordu. Sağ üstteki tema düğmesi duruyor; seçim kaydedilmiyor.
- **Neden:** Bekir'in isteği.
- **Dosyalar:** `frontend/src/App.tsx`, `frontend/src/WorkspaceApp.tsx`, `frontend/src/planner/PlannerPage.tsx`
- **PR:** #24
- **Açık kalan / dikkat:** yok

### 30.12.2026 — Bekir — Arayüz düzeltmeleri ve aynı anda gelen istekler
- **Ne değişti (arayüz):** Son kontrolde bulunan 10 madde düzeltildi.
    - Müşteri ekranından γ, β, λ kalktı; Research ekranında duruyorlar.
    - Plan cümlesi bu yılın oranını yazıyor (öğretmende %4,4; önce %0 yazıyordu). Emekliye ayrı cümle var.
    - Denklem 5 ve önizleme (`mcFallback.ts`), rampayı işe başlama yaşından hesaplıyor. "How?" penceresi artan ve artan paradan tasarrufu da adım adım gösteriyor.
    - Maaş ihtiyacın altındaysa ya da hiçbir kural güvenlik sınırını geçmiyorsa üstte uyarı çıkıyor.
    - Hassaslık tablosu kuralı doğru adıyla yazıyor. Yaşa göre hisse payı artık "varsayım" etiketli.
    - Bilgiler değişince örnek aile seçili kalmıyor. Grafik açıklamaları eksen yazısıyla çakışmıyor.
    - `vite.config.ts` içine `/monte-carlo` satırı eklendi.
- **Ne değişti (backend):** Ağır uçlar artık sırayla çalışıyor (`one_at_a_time`, `api/main.py`).
- **Ne değişti (rapor):** Kaynaklar kontrol edildi, sonuç raporun 10. bölümünde. Enflasyon beklentisi, 5510 ve maaş katsayısı artık asıl metne (katsayı için genelgenin kopyasına) bağlı. Hiçbir değer değişmedi. TÜİK sayıları TÜİK'in kendi veri portalında tek tek doğrulandı, kaynaklar artık doğrudan bültenlere bağlı.
- **Neden:** Hocanın 24 Aralık istekleri. Sıra için: aynı anda gelen aramalar birbirini bekletiyordu. Sihirbaz hızlı doldurulunca ekran eski ailenin sayılarında kalabiliyordu.
- **Sonuç:** Aynı anda gelen 3 arama + 3 simülasyon 6,8 sn yerine 1,4 sn. Model sonuçları değişmedi. 108 backend, 23 arayüz testi geçiyor.
- **Dosyalar:** `frontend/src/`, `frontend/vite.config.ts`, `api/main.py`, `tests/test_saving_and_monte_carlo.py`
- **PR:** #24

### 30.12.2026 — Bekir — Son kontrol ve raporda yeni bir sınır
- **Ne değişti:** Yalnız belge. Raporun sınırlar bölümüne "çalışırken birikimden harcanmıyor" maddesi eklendi.
- **Neden:** PR #21 + #22 birlikte son kez denendi. Maaşı ihtiyacının altında olan ama birikimi olan ailede model birikimi kullanmıyor ve her yılı açık sayıyor.
- **Dosyalar:** `docs/ASSUMPTIONS_AND_CALIBRATION.md`, `docs/DEGISIKLIKLER.md`, `docs/NOTLAR.md`
- **PR:** #22
- **Açık kalan / dikkat:** Modelin böyle bir ailede birikimi kullanıp kullanmayacağı ekip kararı.

### 28.12.2026 — Bekir — Zamanla değişen tasarruf, 80 kurallı arama ve `/monte-carlo`
- **Ne değişti:** `Rule`'a iki yeni tasarruf ailesi eklendi: `ramp` (oran işe başlama yaşından emekliliğe düz çizgiyle artar) ve `surplus` (maaştan ihtiyaç düşülür, kalanın payı biriktirilir). Arama 35 yerine 80 kural deniyor. `/recommend` planın 4.1 kontratındaki alanları, yeni `POST /monte-carlo` 4.2 kontratını dönüyor. Rapor için `docs/ASSUMPTIONS_AND_CALIBRATION.md` yazıldı.
- **Neden:** Hocanın 24 Aralık geri bildirimi (zamanla değişen tasarruf, ilk 3 kural, gerçek Monte Carlo yolları, raporda varsayımlar).
- **Sonuç:** Öğretmen: %10 sabit → %0→%15 rampa; bu yıl 104k → 46k TL, hisse %45 aynı, 65'te medyan 5,7M → 5,4M, açık ihtimali %1,3 aynı. İki memur: %5 sabit → %0→%15 rampa; bu yıl 89k → 45k TL, hisse %90 aynı, 65'te medyan 5,3M → 8,4M, açık %0. 35 sabit kuralın puanları bire bir aynı kaldı. 106 backend testi geçiyor.
- **Dosyalar:** `lifecycle_sim/rules.py`, `simulator.py`, `score.py`, `recommend.py`, `explain.py`, `evidence.py`, `api/main.py`, `tests/test_saving_and_monte_carlo.py`, `tests/test_recommend.py`, `docs/`, `README.md`
- **PR:** #22
- **Karar (Bekir, 28 Aralık):** Rampa plandaki gibi bugünkü yaştan değil, **işe başlama yaşından** başlıyor. Bugünden başlayınca öneri her yıl yeniden sorulduğunda oran başa dönüyordu. Ayrıntı: `DEGISIKLIKLER.md`, "Rampa nereden başlıyor".
- **Ömer için (PR #21 ile birlikte denendi, canlı `/monte-carlo` verisi ekrana geliyor):**
    - Rampada `saving_params.start` **kariyerin ilk yılındaki** oran, bugünkü değil. Bu yılın oranı `saving_rate` (öğretmende 0,044). `wizardProfile.ts` içindeki "Start by saving {start}% of pay today" cümlesi bu yüzden "%0" yazar; `saving_rate` kullanılmalı.
    - `MathFormula.tsx` Denklem 5 ve `mcFallback.ts` rampası hâlâ bugünden başlayan formülü kullanıyor. Yenisi: `s0 + (yaş − işe başlama) / (emeklilik − 1 − işe başlama) × (s1 − s0)`.
    - `frontend/vite.config.ts` içine `/monte-carlo` proxy satırı gerekiyor. Yoksa `npm run dev` ile 404 gelir ve ekran sessizce önizlemeye döner.
    - `/monte-carlo` içindeki `feasible` arama geleceklerine, `bands` taze geleceklere ait. Bu yüzden `feasible: true` bir kuralın `share_paths_short` değeri %5'i biraz geçebilir.

### 25.12.2026 — Ömer — Customer Advisor Wizard, %100 Allocation ve Research Workbench (Monte Carlo & Top 3)
- **Ne değişti:**
    - **Customer Advisor (`frontend/src/advisor/`):** Eski 14 kutuluk sol form tamamen kaldırıldı; 4 adımlı tam ekran kart tabanlı sihirbaz (`AdvisorWizard.tsx`) + sade kişisel plan ekranı (`AdvisorPlanView.tsx`) kuruldu. Adım 3'teki 4 kişilik sorusu arka planda `γ`, `β`, `λ` ve `max_short_share` değerlerine eşleniyor (`wizardProfile.ts`). Sonuç ekranında teknik jargon olmadan bu yılki aylık karar, SVG Donut Halka portföy dağılımı (`%` + TL), yaşa göre **%100 yığılmış Hisse/Tahvil grafiği**, tasarruf oranı (`%`) eğrisi ve emeklilik güvenliği (`X/100`) gösteriliyor.
    - **Research Workbench (`MonteCarloTab.tsx`, `TopPoliciesTab.tsx`, `ResearchView.tsx`):** Profesör ekranı 4 süreç odaklı sekmeye taşındı: *Monte Carlo Engine* (4 aşamalı süreç şeridi, 25 gerçek patikalı Spaghetti Plot, 3 dağılım histogramı, `Min/p5/Median/p95/Max/Path #` tek patika bütçe denetçisi), *Top 3 & Policy Search* (en iyi 3 kuralın yörünge karşılaştırması — servet, %100 yığılmış dağılım, tasarruf oranı `%`, harcama, açık riski + `flat/ramp/surplus` aile filtresi), *Formulas & Theory* (Denklem 1–7 + Merton/CGM grafiği) ve *Calibration & Sensitivity* (canlı `POST /sensitivity` tablosu + rapor kalibrasyon matrisi).
    - **Ortak API Kontratı Uyumu (`types.ts`, `api.ts`, `mcFallback.ts`):** `POST /monte-carlo` + zamanla değişen tasarruf alanları (`saving_kind`, `saving_params`, `saving_rate_by_age`) kontratı tanımlandı; backend PR'ı birleşene kadar gerçek `POST /explain` + deterministik önizlemeyle çalışıyor, Bekir'in `/monte-carlo` ucu eklenince otomatik canlı veriye geçiyor.
    - **Testler & Doğrulama:** `tsc --noEmit`, `22 vitest` (`6` yeni test `wizardProfile.test.ts`), `vite build`, `75 pytest` geçti; canlı tarayıcı kontrolü konsol hatası olmadan tamamlandı.
- **Neden:** Hocanın 24 Aralık geri bildirimi — son kullanıcı için kişilik/tercih tabanlı Wizard, yüzdesel Allocation dağılımı, zamanla değişen tasarruf desteği ve profesör ekranında Monte Carlo & Top 3 yörünge hakimiyeti.
- **Dosyalar:** `frontend/src/advisor/*`, `frontend/src/lib/*`, `frontend/src/research/MonteCarloTab.tsx`, `frontend/src/research/TopPoliciesTab.tsx`, `frontend/src/research/ResearchView.tsx`, `frontend/src/WorkspaceApp.tsx`, `frontend/src/api.ts`, `frontend/src/types.ts`, `frontend/src/plotly.d.ts`, `frontend/src/workspace.css`, `frontend/src/components/MathFormula.tsx`, `docs/NOTLAR.md`
- **PR:** (açılacak)
- **Açık kalan / dikkat:** Yalnızca `frontend/` ve `docs/NOTLAR.md` değişti (`lifecycle_sim/` ve `api/main.py` dokunulmadı). Bekir'in backend PR'ı (`POST /monte-carlo` + `ramp`/`surplus` tasarruf kuralları) birleştiğinde arayüz ek değişiklik gerektirmeden otomatik canlı veriye geçer.

### 24.12.2026 — Bekir — Yüksek γ'da puanların eşitlenmesi düzeltildi
- **Ne değişti:** CRRA faydası artık harcamayı 1M TL'ye bölerek hesaplanıyor (`ScoreConfig.c_ref`), CE hesabı da buna göre çevriliyor. 4 yeni test durumu eklendi.
- **Neden:** γ yaklaşık 5,5'in üstünde `C^(1−γ)` o kadar küçülüyordu ki "− 1" onu yuvarlayıp yok ediyordu. 35 kural aynı puanı alıyor, arama da listedeki ilk kuralı (%0 tasarruf, %45 hisse) seçiyordu.
- **Sonuç:** γ=8'de öğretmen ailesi %0 → %15, iki memur %0 → %10 tasarruf. Varsayılan ayarda (γ=2) öneriler ve CE aynı. γ=5'te öğretmen ailesinin hissesi %55 → %65 oldu; orada da küçük bir yuvarlama etkisi varmış.
- **Dosyalar:** `lifecycle_sim/score.py`, `tests/test_score_and_grid.py`, `frontend/src/components/MathFormula.tsx`, `frontend/src/explainTopics.ts`, `frontend/src/format.ts`
- **PR:** #20
- **Açık kalan / dikkat:** Ekrandaki ham "score U" sayısı değişti (birim farkı). Eski notlardaki ~27,25 artık geçerli değil.

### 24.12.2026 — Bekir — Forma ev ve araba soruları
- **Ne değişti (karşılaştırma bölümü):** "Benchmark rule to inspect" formdan çıktı, grafiğin üstüne "Compare with another rule" olarak taşındı. Açılışta "Recommended (our plan)" seçili, her kuralın yanında tasarruf oranı yazıyor. Kural seçmek yalnız grafiği değiştirir, planı değiştirmez.
- **Ne değişti (form):** Planner formunda "Home & car" bölümü: kirada / ev sahibi / ev kredisi ve araba var / yok. İhtiyaç artık temel harcama + kira ya da taksit + ulaşım. Eski %67,1'lik temel paydan konut çıkarıldı, yalnız faturalar (%3,7) kaldı; temel pay %41,5 oldu (çift 356k, çocuk başı 71k TL).
- **Neden:** TÜİK'in konut kalemi ev sahipleri için hesaplanan kirayı da içeriyor, ulaştırma kalemi araba alımını. Kiracı ile ev sahibi aynı görünüyordu.
- **Sonuç (öğretmen, arabasız):** kirada %10 biriktir, %45 hisse, açık ihtimali %1,3; ev sahibiyse %5 biriktir, %85 hisse, %0. Örnek aileler: öğretmen kirada ve arabasız, iki memur kirada ve arabalı (bizim seçimimiz).
- **Dosyalar:** `lifecycle_sim/params.py`, `lifecycle_sim/simulator.py` (`need_parts`), `lifecycle_sim/evidence.py`, `api/main.py`, `frontend/src/` (form, `needToday`, açıklama metinleri), `tests/test_need.py`
- **PR:** #20
- **Açık kalan / dikkat:** Araba masrafında bakım, lastik (26k) ve 7 L/100 km varsayım; kasko ve araba alımı yok. Kira emeklilikte de sürüyor. Kredi taksiti beklenen enflasyonla eriyor. Klasik sayfada (`#/classic`) bu sorular yok, örnek ailenin cevapları kullanılıyor. Sonraki adım: gelecekte ev/araba alma planı.

### 24.12.2026 — Bekir — Harcama ihtiyacı aile büyüklüğüne göre, memur ve hemşireye derece/kademe
- **Ne değişti:** Harcama ihtiyacı artık maaşın %85,7'si değil; TÜİK 2025 eşdeğer fert başına harcamanın temel kalemlerinden hesaplanıyor (çift 576k, çocuk başı 115k TL). İkinci aile 7 yıl hizmetle 7/2 memur ve 7/2 hemşire oldu (eskiden 9/1 ve 5/1). Yeni `civil` maaş yolu: memur ve hemşire 657 derece/kademeyle ilerliyor, unvan yok. Aktuğ eğrisi karşılaştırma için duruyor.
- **Neden:** Eski yöntemde maaşı yüksek ailenin ihtiyacı da yüksek çıkıyordu. 73.070 ve 84.880 TL'lik yayımlanmış maaşlar çalışmayan eş ve iki çocuk yardımını (4.763 TL) içeriyordu, bu aileye uymuyordu.
- **Sonuç:** İki memur: hisse %70 → %90, bu yıl 89k TL biriktir, 65'te medyan 5,3M TL, açık %0. Öğretmen ailesinin önerisi aynı (52k TL, %85 hisse), yalnız ihtiyaç 891k → 806k.
- **Dosyalar:** `lifecycle_sim/career.py`, `lifecycle_sim/params.py`, `lifecycle_sim/simulator.py`, `lifecycle_sim/explain.py`, `lifecycle_sim/evidence.py`, `api/main.py`, `frontend/src/` (seçenek ve açıklama metinleri), `tests/`, `README.md`
- **PR:** #20
- **Açık kalan / dikkat:** Ek ödeme oranları resmi metinden değil, yayımlanmış gayriresmi maaş tablolarından çözüldü (testler tablolarla karşılaştırıyor). İki eş aynı yılda başlamış sayılıyor. Hemşirede nöbet ve performans ödemesi yok. Slaytlar güncellenmedi.

### 23.12.2026 — Ömer — İki modlu arayüz (Son Kullanıcı Planlayıcı + Araştırma & Model Laboratuvarı) ve tıklanabilir formül şeffaflığı
- **Ne değişti:**
    - Uygulama tek çatı altında iki moda ayrıldı (`WorkspaceApp.tsx`): **Planner (End-User View)** ve **Research & Model Lab (`#/research`)**; eski sayfa `/#/classic` korunuyor.
    - Planlayıcı sayfasına `POST /recommend` kişiselleştirilmiş öneri kartı entegre edildi; her aksiyon kutusu, KPI kartı ve grafikte tıklanabilir **Formula & Provenance çekmecesi (`ExplainDrawer.tsx`)** eklendi (sembolik formül + bu hanenin canlı sayıları + kaynak/kural sınıflandırması + teori bağlantısı + Araştırma Laboratuvarına direkt geçiş).
    - **Araştırma Laboratuvarı (`ResearchView.tsx`)** aşamalı açılım (progressive disclosure) prensibiyle sadeleştirildi: sol sabit şeritte 4 hazır deney + kategorize edilmiş sürgüler (`Preferences` / `Income` / `Markets` — tek seferde 3–4 temiz kontrol), sağ üstte 4 net Son Kullanıcı metriği + canlı baseline farkları ve altında 5 odaklanmış sekme: *Overview* (tek geniş ana grafik `Savings` / `Income & 5510` / `Stock Share` + baseline kesikli çizgi + tıklanabilir 5 adımlı akış), *Formulas* (saf matematik + canlı değerler, açıklamalar katlanabilir `Why?` içinde), *Policy Search* (7×5 ısı haritası + baseline karşılaştırması), *Theory & Sources* (3 satır teori özeti + tıklayınca açılan gerekçe/sınır satırları) ve *Audit Ledger* (tek satır el hesabı kanıtı + hesap defteri).
    - `api/main.py` geriye dönük uyumlu şekilde genişletildi: opsiyonel `overrides` (`market`, `pay`, `score`) ve `max_short_share`, gelir yüzdelikleri (`income_p5/p50/p95`), tüm 35 grid adayı (`search.candidates`) ve Python doğrulamalı `deterministic_trace`. `DEFAULT_HOUSEHOLD` TÜİK kalibrasyonuna (647k/129k) eşitlendi, `vite.config.ts`'ye `/recommend` proxy eklendi.
    - 31 backend testi (`pytest`) ve 14 frontend testi (`vitest`) + `tsc` + production build geçti; canlı tarayıcı doğrulaması yapıldı.
- **Neden:** Hocanın 16 Aralık geri bildirimi — son kullanıcı + sistemin iç yüzünü gösteren araştırma alanı, tıklanabilir veri/formül şeffaflığı, teorik çerçeve (Merton 1969, CGM 2005) ve parametre/varyans gerekçelendirmesi.
- **Dosyalar:** `api/main.py`, `tests/test_api.py`, `tests/test_recommend.py`, `frontend/vite.config.ts`, `frontend/src/main.tsx`, `frontend/src/types.ts`, `frontend/src/format.ts`, `frontend/src/format.test.ts`, `frontend/src/App.tsx`, `frontend/src/WorkspaceApp.tsx`, `frontend/src/workspace.css`, `frontend/src/explainTopics.ts`, `frontend/src/components/MathFormula.tsx`, `frontend/src/components/ExplainDrawer.tsx`, `frontend/src/planner/EndUserView.tsx`, `frontend/src/research/ResearchView.tsx`, `docs/NOTLAR.md`
- **PR:** (açılacak)
- **Açık kalan / dikkat:** Bekir'in PR #18 backend kariyer motoru (`career.py`, `evidence.py`, `explain.py`, 657 derece/kademe + Uzman/Başöğretmen + Aktuğ 2017/2021 kamu eğrisi + düzeltilmiş 5/2 Uzman Öğretmen örneği `1.041k / 637k / 127k` + `/explain`, `/sensitivity`, `/evidence` uçları ve 49 pytest) Ömer'in sade iki modlu Planner + Research Lab arayüzüne tam entegre edildi. Research Lab'daki `Income & 5510` grafiğinde 657 terfi basamakları ve eski `%1` eğrisi, `Stock Share` grafiğinde Merton (1969) ve insan sermayeli hisse eğrisi canlı görünüyor.

### 01.12.2026 — Ömer — Sunum kanıt ekran görüntüleri ve Slayt 8–10 güncellendi
- **Ne değişti:** Eski/imleçli uygulama ekran görüntüsü (`image5.jpg`) güncel `/#/classic` öneri kartı ve grafiğini tam gösteren temiz ekran görüntüsüyle (`11-app-this-year-plan.jpg`) değiştirildi. Slayt 8 sağ alt panele FastAPI OpenAPI (`/docs`) ve 40 otomatik test (`29 pytest + 11 vitest`) + Docker doğrulama görüntüsü (`12-tests-and-openapi.jpg`) eklendi; PR/CI sayıları güncellendi (`15 PR / 14 merged`, `54 CI run`). Slayt 10'daki "new random futures" maddesi fresh-path zaten çalıştığı için "more households and market scenarios" olarak düzeltildi. Yalnızca Ömer'in Slayt 8, 9, 10 konuşma notları güncellendi (Bekir'in slayt ve notlarına dokunulmadı).
- **Neden:** Hocanın ara sunumda uçtan uca çalışan sistem ve somut DevOps/implementasyon kanıtları isteyen e-postası; eski SS'teki "spouse"/imleç ve nottaki olmayan "Click Run" düzeltmesi.
- **Dosyalar:** `docs/presentation/Lifecycle_Intermediate_Demo_GTU.pptx`, `docs/presentation/speaker-notes.md`, `docs/presentation/screenshots/11-app-this-year-plan.jpg`, `docs/presentation/screenshots/12-tests-and-openapi.jpg`, `docs/NOTLAR.md`
- **PR:** (açılacak)
- **Açık kalan / dikkat:** Demo sabahı önce `cd frontend && npm run build`, sonra `uvicorn api.main:app --reload` çalıştırıp `http://127.0.0.1:8000/#/classic` adresini açın.

### 01.12.2026 — Bekir — "Spouse" yerine "partner"
- **Ne değişti:** Arayüzde görünen "spouse" metinleri "partner" oldu (öğretmen ailesi açıklaması, harcama ihtiyacı varsayım satırı). API alan adları ve kod yorumları aynı.
- **Neden:** Bekir'in isteği, arayüzde tek terim.
- **Dosyalar:** `lifecycle_sim/params.py`, `frontend/src/types.ts`, `frontend/src/format.ts`
- **PR:** #14
- **Açık kalan / dikkat:** yok

### 01.12.2026 — Bekir — Klasik arayüz sadeleştirildi
- **Ne değişti:** Başlıktaki alt yazı ve "React + TypeScript…" etiketi kaldırıldı. Öneri kartında "bu aileye özel" vurgusu, büyük tasarruf oranı ve hisse payı kutusu; "How this was chosen" kaldırıldı (sunumda anlatılacak). Alttaki bölüm "Explore the fixed rules" başlığıyla açıklandı; grafikler numaralandı ve her birinin ne gösterdiği yazıldı; maaş senaryosu ve kural açıklamaları sade dille.
- **Neden:** Bekir'in Chrome'daki incelemesi: her bölümün ne gösterdiği net olsun.
- **Dosyalar:** `frontend/src/App.tsx`, `frontend/src/components/RecommendationCard.tsx`, `frontend/src/components/RuleComparisonChart.tsx`, `frontend/src/types.ts`, `frontend/src/styles.css`
- **PR:** #11
- **Açık kalan / dikkat:** yok

### 01.12.2026 — Bekir — "Bu yılki planın" öneri kartı ve `/recommend`
- **Ne değişti:** Haneye göre kural araması (`lifecycle_sim/recommend.py`), `POST /recommend`, klasik arayüzde öneri kartı (`RecommendationCard.tsx`). `Rule`'a `glide_start` eklendi, `grid_search` artık farklı glide path'leri ve açık oranını döndürüyor. API'nin varsayılan hanesi PR #9 değerlerine (647k + 129k) çekildi. 9 yeni backend testi, 2 frontend testi.
- **Neden:** Hocanın "bu yıl ne yapmalısın" isteği, karar 5 ve 6. Demo 2 Aralık.
- **Dosyalar:** `lifecycle_sim/recommend.py`, `lifecycle_sim/rules.py`, `lifecycle_sim/score.py`, `api/main.py`, `tests/test_recommend.py`, `frontend/src/components/RecommendationCard.tsx`, `frontend/src/App.tsx`, `frontend/src/api.ts`, `frontend/src/types.ts`, `frontend/src/format.ts`, `frontend/src/format.test.ts`, `frontend/src/styles.css`, `README.md`
- **PR:** #11
- **Açık kalan / dikkat:** %5 açık sınırı bizim varsayımımız. Öğretmen ailesi için öneri %5 tasarruf (bkz. Adım 13 notu). Yeni tasarımda kart yok.

### 29.11.2026 — Bekir — Adım 12 ve karar durumları eklendi
- **Ne değişti:** Bölüm 5'e Adım 12 (PR #9, model kararları ve yeni sonuçlar) eklendi. Bölüm 3 tablosuna "Durum" sütunu eklendi (1, 4, 13, 14 uygulandı; 5, 6 sırada). Bölüm 2'deki çözülen maddeler işaretlendi.
- **Neden:** PR #9 birleşti, not dosyası güncel kalsın.
- **Dosyalar:** `docs/NOTLAR.md`
- **PR:** #10
- **Açık kalan / dikkat:** Öneri kartı (karar 5, 6) bekliyor.

### 29.11.2026 — Bekir — Model kararları koda işlendi
- **Ne değişti:**
    - Risksiz varlık artık "devlet tahvili (DİBS)", reel %2 (kaynak TÜİK, son 12 ay +%3,62). Arayüz ve README etiketleri güncellendi.
    - Harcama ihtiyacı TÜİK 2025 hanehalkı tasarruf oranına (%14,3) göre: öğretmen ailesi 647k + çocuk başı 129k (eskiden 750k + 100k), iki memurlu aile 1.361k + 272k (eskiden 1.300k + 150k).
    - Üç temel kuralın hepsi %10 biriktiriyor (Age-based eskiden %15).
    - Yeni kural seçeneği `protect_need` (varsayılan açık): çalışırken tasarruf, o yılki harcamayı ihtiyacın altına düşürmez. Yeni el hesabı testi eklendi.
- **Neden:** Hocanın geri bildirimi ve onaylanan model kararları 1, 4, 13, 14.
- **Sonuç (öğretmen ailesi, maaş artar):** açık veren yol oranı Steady %77 → %0, Age-based %100 → %0, Cautious %71 → %0. Age-based artık kötü durumda (%5) Steady'den iyi (3,3M ve 2,6M TL). CRRA eşdeğer harcama: Steady 1.021k, Age-based 1.018k, Cautious 1.014k TL.
- **Dosyalar:** `lifecycle_sim/params.py`, `lifecycle_sim/rules.py`, `lifecycle_sim/simulator.py`, `tests/test_simulator.py`, `tests/test_score_and_grid.py`, `frontend/src/format.ts`, `frontend/src/types.ts`, `frontend/src/planner/PlannerPage.tsx`, `frontend/src/components/RuleComparisonChart.tsx`, `README.md`
- **PR:** #9
- **Açık kalan / dikkat:** Öneri kartı ve `grid_search`'ün API'ye bağlanması sırada. Canva sunumundaki sonuç rakamları eski.

### 29.11.2026 — Bekir — Adım adım proje geçmişi eklendi
- **Ne değişti:** Bölüm 5 "Yapılanlar" tablosu, başından bugüne kronolojik "Adım adım ne yaptık" anlatımıyla değiştirildi (Adım 0–11).
- **Neden:** Ömer'in projenin hangi sırayla geliştiğini görmesi için.
- **Dosyalar:** `docs/NOTLAR.md`
- **PR:** #8
- **Açık kalan / dikkat:** Model kararları PR'ı birleşince Adım 12 eklenecek. README düzeltmesi PR #3 hâlâ açık.

### 29.11.2026 — Bekir — Ortak not dosyası açıldı
- **Ne değişti:** `docs/NOTLAR.md` eklendi: hocanın geri bildirimi, gap analizi, önerilen model kararları, yapılanlar, sıradaki işler. README'ye ve PR şablonuna bağlantı eklendi.
- **Neden:** Ömer'in konuşulanları ve kararları tek yerden görmesi, kendi değişikliklerini de buraya yazması için.
- **Dosyalar:** `docs/NOTLAR.md`, `README.md`, `.github/pull_request_template.md`
- **PR:** #7
- **Açık kalan / dikkat:** Model kararları hâlâ onay bekliyor, kod değişmedi.
