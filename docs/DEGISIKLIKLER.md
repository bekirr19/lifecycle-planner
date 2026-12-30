# Adım adım ne değişti

Bu dosya öğrenmek için. Önce 28 Aralık'tan önce yapılanlar, sonra 28 Aralık'ta eklenenler var. Her adım üç şey söylüyor: ne eklendi, ne işe yarıyor, kodda nerede. Kısa kayıtlar için [NOTLAR.md](NOTLAR.md), raporun varsayım bölümü için [ASSUMPTIONS_AND_CALIBRATION.md](ASSUMPTIONS_AND_CALIBRATION.md).

Tutarlar bin TL (k) ya da milyon TL (M), Kasım 2026 parasıyla.

---

## Bölüm 1: Önceki değişiklikler (26 Kasım – 24 Aralık)

### 1. İlk çalışan simülatör (26 Kasım)
Program bir ailenin birikimini yıl yıl hesaplıyor: maaş gelir, harcama çıkar, kalan yatırılır, getiri eklenir. Aynı hesap 1.000 farklı rastgele gelecekte tekrarlanıyor. Buna **Monte Carlo** deniyor. Kod: `simulator.py`, `futures.py`.

### 2. Puan ve arayüz (27–28 Kasım, Ömer, PR 2)
React arayüzü ve **CRRA puanı** geldi. Puan "bu harcama yolu aileyi ne kadar memnun eder" sorusuna sayı veriyor; dalgalanmayı ve çok düşük harcamayı cezalandırıyor. Kod: `score.py`.

### 3. Türkiye'ye uyarlama ve ihtiyaç koruması (29 Kasım, PR 9)
Risksiz varlık devlet tahvili oldu. **İhtiyaç koruması** eklendi: tasarruf, o yılki harcamayı ailenin ihtiyacının altına düşüremez. Kod: `rules.py` içinde `protect_need`.

### 4. "Bu yıl ne yapmalısın" kartı (1 Aralık, PR 11)
Program 35 kuralı deniyor (7 tasarruf oranı × 5 hisse yolu), en iyisini seçiyor ve bu yılın TL tutarlarını veriyor. Seçilen kural, aramanın görmediği yeni geleceklerde tekrar sınanıyor. Kod: `recommend.py`, uç: `POST /recommend`.

### 5. Araştırma sayfası ve öğretmen maaş yolu (23 Aralık, Ömer'in PR 19'u)
- Arayüz ikiye ayrıldı: son kullanıcı için **Planner**, hoca için **Research Lab**.
- Maaş artık her yıl düz %1 artmıyor. 657 sayılı Kanun'un derece ve kademelerini, 10. yılda uzman, 20. yılda başöğretmen unvanını izliyor. Kod: `career.py`.
- Her sayının kaynağı `evidence.py` içinde.

### 6. Aileye göre ihtiyaç, ev, araba (24 Aralık, PR 20)
- İhtiyaç artık maaşın yüzdesi değil. TÜİK harcamasından aile büyüklüğüne göre hesaplanıyor, üstüne kira ya da kredi ve ulaşım ekleniyor.
- Memur ve hemşire de derece/kademe ile ilerliyor.
- Yüksek risk kaçınmasında (γ) bütün kuralların aynı puanı aldığı hata düzeltildi.

### 7. Açık tema (24 Aralık, henüz commit edilmedi)
Uygulama bilgisayarın temasına bakmadan açık renkle başlıyor. Bu değişikliğe dokunulmadı.

**Bu noktada durum:** 35 kural, 75 backend testi. Öğretmen ailesine öneri: maaşın %10'unu biriktir (bu yıl 104k), hisse %45.

---

## Bölüm 2: 28 Aralık değişiklikleri

### Adım 1. İki yeni tasarruf biçimi (`rules.py`)
Eskiden tek biçim vardı: her yıl maaşın aynı yüzdesi. Şimdi üç **aile** var:

| Aile | Fikir | Örnek |
|---|---|---|
| `flat` (sabit) | Her yıl aynı oran | Hep %10 |
| `ramp` (rampa) | Oran işe başlama yaşından son çalışma yılına düz çizgiyle artar | %5'ten %20'ye |
| `surplus` (artan para) | Maaştan ihtiyacı çıkar, kalanın bir payını biriktir | Kalanın %50'si |

**Rampa, elle:** Bugün işe başlayan biri, 3 çalışma yılı, %0'dan %20'ye, maaş 100. Oranlar %0, %10, %20. Birikim 0, 10, 30.

**Artan para, elle:** Maaş 100, ihtiyaç 60, çocuk ilk yıl 20 ekliyor, pay %50. İlk yıl 100 − 80 = 20 kalır, 10 biriktirilir. İkinci yıl 100 − 60 = 40 kalır, 20 biriktirilir. Çocuk masrafı bitince tasarruf kendiliğinden artıyor.

İkisi de testlerde aynen var. Tasarruf hesabı tek fonksiyonda (`working_spending`). Simülatör de bu yılın planı da onu kullanıyor, bu yüzden birbirinden farklı sonuç veremezler.

### Adım 2. Yaşa göre tasarruf oranı (`simulator.py`)
`saving_rates` her gelecekte, her yıl maaşın gerçekten ne kadarının biriktirildiğini hesaplıyor. İhtiyaç koruması devreye girdiyse gerçekleşen oran kuralın oranından düşüktür. API'de ortanca değer `saving_rate_by_age` adıyla dönüyor, emeklilikte 0.

### Adım 3. Arama 35'ten 80 kurala çıktı (`score.py`, `recommend.py`)
16 tasarruf biçimi (7 sabit + 5 rampa + 4 artan para) × 5 hisse yolu = 80 kural. Seçim yöntemi aynı: ihtiyacın altına düşme ihtimali en fazla %5 olanlar içinde en yüksek puan. Eski 35 kural aynen duruyor, puanları bire bir aynı.

Her kuralın artık bir kimliği (`id`) var, örneğin `ramp_0.00_0.15_g80`: %0'dan %15'e, hisse (80 − yaş)%. Yalnız orana bakmak yetmiyor, çünkü %5 sabit ile %5'ten başlayan rampa farklı kurallar.

**Öneriler değişti:**

| | Önce | Şimdi |
|---|---|---|
| Öğretmen: kural | %10 sabit, hisse (80 − yaş)% | %0→%15 rampa, hisse (80 − yaş)% |
| Öğretmen: bu yıl biriktir | 104k (%10) | 46k (%4,4) |
| Öğretmen: 65'te ortanca birikim | 5,7M | 5,4M |
| Öğretmen: ihtiyacın altına düşme ihtimali | %1,3 | %1,3 |
| İki memur: kural | %5 sabit, hisse (120 − yaş)% | %0→%15 rampa, hisse (120 − yaş)% |
| İki memur: bu yıl biriktir | 89k (%5) | 45k (%2,6) |
| İki memur: 65'te ortanca birikim | 5,3M | 8,4M |

`%0→%15` yazması "bu yıl %0" demek değil. Öğretmen 23'te başladı, 35 yaşında yolun 12/41'inde: 0 + 12/41 × %15 = %4,4.

**Neden rampa kazanıyor?** Modelde bugünkü harcama gelecektekinden biraz daha değerli (β = 0,97) ve maaş ileride terfiyle artıyor. Bu yüzden şimdi az, sonra çok biriktirmek daha yüksek puan alıyor.

### Adım 4. Yeni uç: `POST /monte-carlo` (`explain.py`, `api/main.py`)
Hocanın "simülasyonun içini göster" isteği için. Dört parça dönüyor:

1. **`top3`:** En iyi 3 kural, yaşa göre bütün eğrileriyle. Sınırı geçen kural 3'ten azsa, ihtiyacın altına en az düşenlerle tamamlanır.
2. **`sample_paths`:** 1.000 geleceğin 25 tanesi, gerçek birikim yolları olarak. İçinde kötü (p5), ortanca ve iyi (p95) yol işaretli. En kötü ve en iyi yolun yalnız numarası veriliyor, çünkü tek bir uç yol grafiği ezer.
3. **`histograms`:** Hisse getirileri, maaş şokları ve 65 yaş birikiminin dağılımı.
4. **`selected_path`:** Tek bir geleceğin yıl yıl hesabı. Her satırda maaş şoku, tasarruf oranı, hisse/tahvil payı, getiri ve açık var mı bilgisi bulunur.

**p5 ne demek?** Gelecekleri 65 yaş birikimine göre kötüden iyiye sırala. p5, yüzde 5'inin altında kaldığı noktadır; yani "kötü ama en kötü değil".

**Önbellek:** Arama aile başına bir kez çalışıyor (yaklaşık 0,3–0,4 sn). Ekranda başka bir yol seçilince arama tekrarlanmıyor, cevap yaklaşık 7 ms'de geliyor. Planda 5 ms'nin altı yazıyordu; kalan süre büyük oranda JSON hazırlamaya gidiyor.

### Adım 5. Testler (`tests/test_saving_and_monte_carlo.py`)
75 testten 106'ya çıktı. Yeni testler elle hesaplanan örnekleri, 80 kuralın hepsinde bu yılın planının simülatörle aynı çıkmasını, örnek yolların gerçek gelecekler olduğunu ve yol değişince aramanın tekrar çalışmadığını kontrol ediyor. "35 kural var" ya da "oran + hisse tek kuralı gösterir" diyen üç eski test 80 kurala göre güncellendi.

### Adım 6. Rapor bölümü (`ASSUMPTIONS_AND_CALIBRATION.md`)
Bütün varsayımlar, formüller, 30 kaynak ve modelin sınırları. Proje dokümanı ve README İngilizce olduğu için İngilizce yazıldı.

---

## Verilen karar: rampa nereden başlıyor

Plandaki formül rampayı **bugünkü yaştan** başlatıyordu. Ama uygulama "bu yıl ne yapmalıyım" sorusuna cevap veriyor, aile seneye yine soracak. O zaman rampa yeniden en düşük orandan başlıyor ve artış hiç gelmiyordu.

Bunu denedik: aile her yıl öneriyi yeniden sorup o yılki tutarı biriktiriyor (beklenen getiriyle, şoksuz).

| | Planın gösterdiği, 65'te | Her yıl yeniden sorunca, 65'te | Bu yıl biriktir |
|---|---|---|---|
| Öğretmen, eski 35 kural | 6,0M | 6,8M | 104k |
| Öğretmen, rampa bugünden | 7,4M | **5,4M** | 52k |
| Öğretmen, rampa işe başlamadan | 5,5M | 5,7M | 46k |
| İki memur, eski 35 kural | 6,9M | 8,7M | 89k |
| İki memur, rampa bugünden | 8,3M | 8,2M | **0** |
| İki memur, rampa işe başlamadan | 10,3M | 8,8M | 45k |

Bekir 28 Aralık'ta rampanın **işe başlama yaşından** başlamasına karar verdi. Oran artık yaşa bağlı ve her yıl sorulsa da artmaya devam ediyor. Formül: oran = başlangıç + (yaş − işe başlama yaşı) / (emeklilik yaşı − 1 − işe başlama yaşı) × (bitiş − başlangıç). Kodda `career_share` ve `planned_rate`, `rules.py`.

İki memurlu ailede planla yıllık takip arasında yine fark var, çünkü yıllar geçince arama başka bir kurala geçiyor.

**Benzer bir konu hâlâ duruyor:** çocuk masrafının 15 yılı da "bugünden" sayılıyor. Aile seneye sorarsa bitiş bir yıl ileri kayar. Bu eski bir varsayım, değiştirilmedi. Yukarıdaki denemede süre her yıl bir azaltıldı.

## Bilgi: sihirbazdaki miras sorusu

Planda miras için orta seçenek λ = 1,5 "modelin varsayılanı" diye geçiyordu; modelin varsayılanı ise 0. Ömer sihirbazda (PR 21) açılış seçeneğini λ = 0 yaptı, yani uyumsuzluk kalmadı. Diğer üç soru ortadayken miras cevabı iki örnek ailede öneriyi değiştirmiyor.

---

## Son kontrol (30 Aralık)

Kod değişmedi. PR 21 ve PR 22 birleşik haliyle denendi: 5 farklı aileyle sihirbaz baştan sona, "Explore What-Ifs", bütün kaydırıcıların iki ucu, yeni tohum, tek yol seçimi ve yaklaşık 900 rastgele aile. Hata çıkmadı; ekrandaki sayılar backend'inkiyle aynı.

**Bulunan model sınırı:** Aile çalışırken birikimine hiç dokunmuyor. Maaş ihtiyacın altındaysa, elde birikim olsa bile o yıl "açık" sayılıyor. Örnek: ayda 30 bin TL maaş, 75 bin TL ihtiyaç, 2 milyon TL birikim. Model "100 gelecekten 0'ı korunuyor" diyor, birikim de büyümeye devam ediyor. İki örnek ailede maaş ihtiyacın üstünde olduğu için bu durum görülmüyor. Rapora sınır olarak yazıldı; değiştirmek bir model kararı.

---

## Arayüz düzeltmeleri (30 Aralık)

1. **Müşteri ekranı sadeleşti.** γ (risk), β (sabır) ve λ (miras) yalnız Research ekranında. Sihirbaz bu değerleri dört sorunun cevabından kendisi buluyor.
2. **Denklem 5 modelle aynı oldu.** `s = s0 + k (s1 − s0)`, `k = (yaş − işe başlama) / (emeklilik − 1 − işe başlama)`. Öğretmen: k = (35 − 23) / (65 − 1 − 23) = 12/41 = 0,29; oran = 0 + 0,29 × %15 = %4,4.
3. **Uyarılar eklendi.** Maaş ihtiyacın altındaysa ya da hiçbir kural güvenlik sınırını geçmiyorsa plan sayfasının üstünde yazıyor.
4. **Aynı anda gelen istekler sıraya girdi.** Python'da aynı anda çalışan aramalar birbirini yavaşlatıyordu. Şimdi biri bitince öbürü başlıyor ve toplam süre 6,8 sn'den 1,4 sn'ye indi. Hesap değişmedi.

---

## Hoca sorarsa: kısa cevaplar

- **Maaş yetmezse neden birikimden harcamıyor?** Kural ailemiz çalışırken yalnız ne kadar biriktirileceğini seçiyor, birikimden çekmeyi değil. Basitleştirme; raporun sınırlar bölümünde yazıyor.
- **Neden 80 kural, neden daha fazla değil?** Her kural elle kontrol edilebilsin diye. Sonuç "80 basit kural içinde en iyisi"; "mümkün olan en iyi plan" demiyoruz.
- **Artan para kuralı Carroll'un modeli mi?** Hayır, ondan esinlendi. Carroll'da harcama eldeki birikime de bakar; bizimki yalnız o yılki maaş ve ihtiyaca bakıyor.
- **Neden sonuçlar yeni geleceklerde veriliyor?** 80 kuralın en iyisini seçince biraz da şanslı olanı seçmiş oluruz. Yeni gelecekler bu şansı ayıklar.
- **Histogramda hisse oynaklığı neden %25, parametre %24?** %24 log getirinin sapması. Düz yıllık getirinin sapması 1,04 × √(e^0,0576 − 1) ≈ %25,3.
- **Ortalama getiri %4 iken ortanca neden %1?** Kazançlar yukarı doğru uzun kuyruklu; birkaç çok iyi yıl ortalamayı çeker, tipik yıl daha düşüktür.
