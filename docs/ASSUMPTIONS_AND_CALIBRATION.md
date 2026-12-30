# Assumptions and Calibration

*Report section, written against the code as of 30 December 2026. All values below are read from `lifecycle_sim/params.py`, `career.py`, `recommend.py` and `score.py`; the Research page serves the same list from `evidence.py`. If a value changes in the code, change it here too.*

## 1. How to read this section

All amounts are in thousand Turkish lira (TL) per year at November 2026 prices. The model works in real terms: returns and pay growth are net of inflation, so 1,000 thousand TL at age 65 buys what 1,000 thousand TL buys today.

Every input belongs to one of four types:

- **Law:** set by a Turkish law or an official pay table.
- **Published:** taken from published statistics or research.
- **Assumption:** chosen by us. These are the values to question first.
- **Input:** typed in by the user.

## 2. Model in brief

In each year *t* the family receives income *Y*, spends *C* and invests the rest, with stock share *w*:

$$W_{t+1} = (W_t + Y_t - C_t)\,\bigl(1 + w_t R^{stock}_{t+1} + (1 - w_t) R^{bond}\bigr), \qquad 0 \le C_t \le W_t + Y_t, \quad 0 \le w_t \le 1$$

There is no borrowing and no short selling. A decision in year *t* uses only what is known in year *t*.

## 3. Pay

| Item | Value | Type | Source |
|---|---|---|---|
| Pay today | typed in; examples below | Input | |
| Starting grade | 9/1 for a four-year graduate | Law | [1] |
| Progress | one step a year, one extra step per 8 clean years, up to 1/4 | Law | [1, 2] |
| Pay coefficient | 1.575512 (July–December 2026) | Law | [7] |
| Additional indicators | by job and grade | Law | [1, 3, 4] |
| Teacher titles | specialist after 10 years, head teacher after 20 | Law; reaching them on time is our assumption | [5, 6] |
| Clerk and nurse pay rates | by grade, worked out from published pay tables | Published | [10, 11] |
| Deductions | 14% social security, 15% income tax above the minimum wage, 0.759% stamp tax | Law | [8] |
| Public-sector path (comparison) | +69% from age 22 to 57 | Published | [13, 14] |
| Real growth of the pay table | 0% a year | Assumption | |
| Yearly pay shock | standard deviation 2% | Assumption | |

**Method.** We rebuild a monthly payslip from the Law 657 items for each year of service. Only the shape is used: today's typed-in pay is multiplied by index(then) / index(today). A user's own pay therefore stays the starting point.

$$Y_t = \left(Y^{own}_0 \frac{I(a_0+t)}{I(a_0)} + Y^{partner}_0 \frac{I^p(a_0+t)}{I^p(a_0)}\right)(1+g)^t \, e^{\sigma_y z_t - \sigma_y^2/2}, \qquad z_t \sim N(0,1)$$

The term $-\sigma_y^2/2$ keeps the average shock at 1.

**Checks against published figures** (all are automated tests):

- The teacher at grade 1/1 has the published gross pay of 86,847.67 TL to within 0.05 TL [8].
- Clerk and nurse net pay match the published tables to within 2 TL a month at all nine grades [10, 11]. These tables are unofficial, and our rates were derived from them, so this confirms the arithmetic, not the tables.
- The OECD ratio of top to starting teacher pay, 1.295, lies between our path without titles and our path with titles [12].

**Pension.** Law 5510 gives 2% per year of service, at most 90% [15]. We apply it to 70% of career-average net pay:

$$P = \min(0.90,\; 0.02 \times \text{years of service}) \times 0.70 \times \bar{Y}$$

The 70% is an **assumption**. It stands for the pay items that do not count toward the pension; we found no exact official share. The example teacher retires after 42 years of service with a pension of about 661 thousand TL a year, 53% of the last pay.

## 4. Spending need

Need = basics + children + rent or home loan + travel.

| Item | Value | Type | Source |
|---|---|---|---|
| Spending per equivalent adult | 33,521 TL a month, average 2025 prices | Published | [16] |
| Share counted as basic | 41.5% | Assumption, built from published shares | [17, 18] |
| Prices, 2025 average to November 2026 | × 1.4233 | Published | [19] |
| Family scale | first adult 1, second 0.5, child 0.3 | Published | [16] |
| Couple / each child | 356 / 71 thousand TL a year | Calculated | |
| Years children cost extra | 15 from today, the same for all children | Assumption | |
| Rent | typed in; pre-filled with 349 (29,099 TL a month) | Input | [20] |
| Home loan | fixed in lira, so it shrinks with expected inflation: 24.1% next year, falling to 12.3% by year five | Input, with published inflation expectations | [21] |
| Running a car | 128 thousand TL a year | Assumption, mostly published prices | [22, 23, 24] |
| Public transport | 4.6% of average spending, by family size | Published | [17, 18] |

**Basics by hand.** 33.521 × 12 × 1.4233 × 0.415 = 237.6 thousand TL per equivalent adult. A couple counts as 1.5, so 356; a child adds 0.3, so 71.

The basic share counts food, home goods, clothing, communication, personal care, health, education and home bills. It leaves out restaurants, alcohol and tobacco, leisure and insurance. TÜİK's housing item cannot be used as it is, because it includes an imputed rent for owners; we count only home bills and add the family's own rent separately.

## 5. Markets

| Item | Value | Type | Source |
|---|---|---|---|
| Stock fund (BIST 100), mean real return | 4% a year | Assumption | |
| Stock fund, volatility | 24% a year = 6.84% a month × √12 | Published | [25] |
| Government bonds (DİBS), real return | 2% a year, fixed | Assumption, below the latest 3.62% | [26] |

Yearly stock returns are lognormal and independent from year to year:

$$1 + R^{stock} = \exp(\mu + \sigma z), \qquad \mu = \ln(1.04) - \sigma^2/2, \quad \sigma = 0.24$$

This makes the average return exactly 4%. The median is lower, about 1.0%, because losses and gains compound. The 24% is the standard deviation of the *log* return; the standard deviation of the plain yearly return is $1.04\sqrt{e^{0.24^2}-1} = 25.3\%$, and that is the figure the return histogram shows.

## 6. Decision rules

The search compares 80 rules: 16 ways to save × 5 stock paths. *N* is the need, and *k* is the point reached in the career: 0 in the first working year, 1 in the last.

| Family | Saving in a working year | Values tried | Rules |
|---|---|---|---|
| Flat | $S_t = s\,Y_t$ | 0, 5, 10, 15, 20, 25, 30% | 35 |
| Ramp | $S_t = \left(s_0 + k_t (s_1 - s_0)\right) Y_t$ | 0→15, 5→20, 5→30, 10→25, 10→30% | 25 |
| Surplus | $S_t = \alpha \max(0, Y_t - N_t)$ | 25, 50, 75, 100% | 20 |

- **Point in the career.** $k_t = (\text{age}_t - \text{age}_{start}) / (\text{age}_{retire} - 1 - \text{age}_{start})$. The ramp is tied to age and not to today, so a family that asks again next year stays on the same line. Example: a teacher who started at 23 and retires at 65 is at 12/41 = 29% of the line at age 35, so the 0→15% ramp asks for 4.4% of pay this year.
- **Need guard.** In all three families, saving never pushes spending below need. When pay is below need, saving is zero.
- **Stock share.** (*g* − age)%, with *g* = 80, 90, 100, 110 or 120, between 0 and 100%. The direction, less risk with age, follows Cocco, Gomes and Maenhout [28]. The straight line and its values are ours.
- **After retiring.** The family spends its pension plus 4% of savings each year (assumption).

**Link to theory.** The ramp follows the life-cycle idea that saving is low early and higher later in working life. The surplus rule is inspired by buffer-stock saving [29, 30], but it is simpler: in those models spending depends on savings as well, while our rule looks only at this year's pay and need. Neither rule is the solution of a published model.

## 7. Preferences and choice of rule

Rules are scored with discounted CRRA utility [27], averaged over all simulated futures:

$$U = E\left[\sum_{t=0}^{n-1} \beta^t u(C_t) + \lambda \beta^n u(W_n)\right], \qquad u(x) = \frac{(x/1000)^{1-\gamma} - 1}{1-\gamma}$$

| Setting | Value | Type |
|---|---|---|
| Risk aversion γ | 2 | Assumption |
| Yearly discount factor β | 0.97 | Assumption |
| Bequest weight λ | 0 | Assumption |
| Safety limit | at most 5% of futures may fall below need, even once | Assumption |
| Last age | 90 | Assumption |
| Futures | 1,000 per run, fixed seed | Assumption |

1. All 80 rules run on the same futures, so differences come from the rules and not from luck.
2. Rules over the safety limit are dropped. The highest score among the rest wins. If none is left, the rule that falls short least often is chosen.
3. The chosen rule is run again on 1,000 fresh futures that the search never saw. Reported results come from these. A rule within the 5% limit in the search can therefore land slightly above it in the report.

## 8. Example families

| | Teacher family | Two civil servants |
|---|---|---|
| Members | specialist teacher, partner without a job, children aged 4 and 10 | clerk and nurse, child aged 2 |
| Age / started work / retires | 35 / 23 / 65 | 30 / 23 / 65 |
| Grade | 5/2 | 7/2 and 7/2 |
| Net pay | 1,041 | 830 + 945 |
| Savings (example value) | 300 | 150 |
| Home and travel (example choice) | rents, no car | rents, one car |
| Need this year | 902 | 904 |

These are constructed examples, not survey households.

## 9. Limits

- **Sources.** Some figures were read in the press or in calculators and not in the official publication itself. The table in section 10 lists them.
- **Markets.** Bonds carry no risk and no inflation surprise. Stock returns are independent and have no crash periods beyond the lognormal tail. The 4% mean is our choice, and Türkiye's recent record is too unstable to confirm it.
- **Pay.** Shocks are small, independent and shared by both partners. There is no job loss, and promotions happen on time. Both partners have the same service history.
- **Pension.** There is no minimum pension, no retirement bonus and no survivor's pension.
- **Family.** All children's costs end in the same year. Rent keeps pace with inflation for life. Buying a home or a car is not modelled.
- **Length of life.** Everybody lives to 90.
- **Using savings.** Savings are not used while the family works, and after retiring the family draws only 4% a year. If pay (or pension plus the 4%) is below need, the year counts as short even when the family has savings that could cover the gap. This matters for families whose pay is below their need; it does not happen for the two example families in a normal pay year.
- **Rules.** The result is the best of 80 simple rules under these assumptions, not the best possible plan.
- **Remaking the plan every year.** The search may pick a different rule as the family's age and savings change, so savings from following the advice year by year can differ from what the first plan shows. The 15 years of child costs also count from the day the plan is made, so a plan made later assumes a later end.

## 10. Source check

Checked on 30 December 2026. No model value changed.

| Figure | Result |
|---|---|
| Expected inflation 24.11 / 18.58 / 12.32% | Confirmed in the central bank's own report [21] |
| Pension 2% a year, at most 90% | Confirmed in the text of Law 5510 [15] |
| Pay coefficient 1.575512 | Confirmed in a copy of the ministry's circular [7]; the ministry's own file could not be read by our tool |
| Spending 33,521 TL per equivalent adult | Two newspapers give the same figure (Diken [16] and Dünya, 2026); TÜİK bulletin not opened |
| Spending shares | Two newspapers give the same shares (CNBC-e [17] and Dünya, 2026); TÜİK bulletin not opened |
| Price index 142.33 | One table that copies TÜİK [19]; TÜİK bulletin 58299 not opened |
| Bond return 3.62% | Two news sites give the same figure (BloombergHT [26] and Alomaliye); TÜİK bulletin not opened |
| 13,581 km a year per car | Two news sites give the same figure (Chip [22] and Teknoblog); TÜİK bulletin not opened |
| Average rent 29,099 TL | Endeksa, a private company, through the press [20]. There is no official counterpart; the user types in the real rent |
| Traffic insurance 19.9 thousand TL | Fits the December limit of 20,092 TL, which is 1% above November's |
| Clerk and nurse pay | Unofficial calculator [10, 11]. Still to be compared with a real payslip |

The TÜİK site could not be reached from our working environment. Before submission, one of us should open the five TÜİK bulletins at <https://veriportali.tuik.gov.tr> and cite them directly.

## Sources

1. Law 657 on Civil Servants, articles 36 and 43 (starting grade, indicator table). <https://csgb.gov.tr/Media/xmcphftj/657-sayılı-devlet-memurları-kanunu.pdf>
2. Law 657, articles 64 and 68 explained: one step a year, grade every 3 years, extra step per 8 clean years. <https://www.tahanci.av.tr/derece-kademe-hesaplama/>
3. Law 657, table I: additional indicators for clerks and nurses by grade. <https://sinavdefteri.com/rehber/memur-maaslari/ek-gosterge-tablosu/>
4. Law 7417 (2022): additional indicators for teachers by grade. <https://www.lexpera.com.tr/resmi-gazete/metin/rg801y2022n31887k7417/1>
5. Regulation on teaching career steps, article 11: specialist after 10 years, head teacher after 10 more. <https://www.lexpera.com.tr/mevzuat/yonetmelikler/aday-ogretmenlik-ve-ogretmenli-meslegi-kariyer-basamaklari-yonetmeligi>
6. Specialist and head teacher pay by grade, July 2026. <https://www.harbiyehukuk.com/ogretmen-maaslari/>
7. Treasury and Finance Ministry circular of 3 July 2026, no. 27998389-010.06.02-4870801: pay coefficient 1.575512 (copy of the text). <https://www.tayinsepeti.com/Haberdetay/MAL%C4%B0_VE_SOSYAL_HAKLARA_%C4%B0L%C4%B0%C5%9EK%C4%B0N_GENELGE_-_2026_TEMMUZ_-_ARALIK/2104>
8. memurlar.net teacher payslip, grade 1/1, July 2026 (our formula gives the same gross and the same deductions). <https://www.memurlar.net/maas/ogretmen/>
9. Ministry of Education staff: additional indicators and pay rates by grade. <https://mebpersonel.com/meb-personel/meb-tasra-personelinin-ek-odeme-yan-odeme-ve-ek-gosterge-haklari-h145399.html>
10. Clerk pay by years of service, gross and net, July 2026 (unofficial calculator; our formula matches it within 2 TL). <https://saffetcelik.com.tr/blog/memur-2026-maasi>
11. Nurse pay by years of service, July 2026 (unofficial calculator; our formula matches it within 2 TL). <https://saffetcelik.com.tr/blog/hemsire-2026-maasi>
12. OECD Education at a Glance 2025, teacher pay by experience, in TEDMEM's report on Türkiye. <https://tedmem.org/storage/writes/December2025/OoYkyGBs9MwxRabLIHec.pdf>
13. Aktuğ (2017), An Investigation of Income Profiles in Turkey, Boğaziçi University thesis, table 3. <https://digitalarchive.library.bogazici.edu.tr/items/278fe958-021d-448f-8ec5-c0eab63810ae/full>
14. Aktuğ, Kuzubaş & Torul (2021), Heterogeneity in Labor Income Profiles: Evidence from Turkey, Empirical Economics 60, 2557–2587. <https://doi.org/10.1007/s00181-020-01848-w>
15. Law 5510, article 29: 2% per year of service, at most 90%. <https://ms.hmb.gov.tr/uploads/2019/01/1.5.5510.pdf>
16. TÜİK Household Budget Survey 2025: 33,521 TL a month per equivalent adult (Diken). <https://www.diken.com.tr/naki-bakir-tuketimin-agirlik-merkezi-zorunlu-harcamalara-kaymaya-devam-ediyor/>
17. TÜİK Household Budget Survey 2025: spending shares by item (CNBC-e). <https://www.cnbce.com/veriler/tuik-son-tabloyu-acikladi-konut-kira-ulastirma-hangi-kaleme-ne-kadar-harcadik-h30893>
18. TÜİK, Consumer Price Index methodology 2026, annex 1: weights of rent, home bills and transport items. <https://veriportali.tuik.gov.tr/tr/press/58297/metadata>
19. Consumer price index, November 2026: 142.33 (2025 = 100). <https://www.hakedis.org/endeksler/tuketici-fiyat-genel-endeksi-ve-degisim-oranlari-2025>
20. Average asking rent in Türkiye, November 2026: 29,099 TL a month (Endeksa). <https://www.emlakhaberajansi.com/kasimda-kira-29-bin-tlyi-asti-ilanlarda-indirim-yayiliyor.html>
21. Central Bank of Türkiye, Survey of Market Participants, December 2026: expected inflation 24.11% (12 months), 18.58% (24 months), 12.32% (5 years). <https://www.tcmb.gov.tr/wps/wcm/connect/085d78c0-9809-4b33-a6b6-21e0a22a6405/PKA_Rapor.pdf?MOD=AJPERES>
22. TÜİK vehicle-kilometre statistics 2025: 13,581 km a year per car. <https://www.chip.com.tr/guncel/turkiyede-bir-otomobil-yilda-kac-kilometre-yapiyor-tuik-2025-verisini-acikladi_185546.html>
23. Yearly cost of a car 2026: vehicle tax and an example budget for service and tyres. <https://www.kacyakar.com/blog/arabanin-yillik-masrafi-2026>
24. Highest allowed traffic insurance price, Istanbul, step 4, November 2026. <https://teklifall.com/2026/11/23/trafik-sigortasi-ne-kadar-aralik-2026/>
25. Taşkıran (2026), Borsa Istanbul Review: BIST 100 monthly s.d. 6.84%, 2018–2025. <https://www.sciencedirect.com/science/article/pii/S2214845026001377>
26. TÜİK real returns, June 2026 (BloombergHT): government bonds +3.62% in 12 months. <https://www.bloomberght.com/haziran-da-en-yuksek-reel-getiri-dibs-te-oldu-3782279>
27. Merton (1969), Lifetime Portfolio Selection under Uncertainty, Review of Economics and Statistics 51(3), 247–257. <https://doi.org/10.2307/1926560>
28. Cocco, Gomes & Maenhout (2005), Consumption and Portfolio Choice over the Life Cycle, Review of Financial Studies 18(2), 491–533. <https://ideas.repec.org/a/oup/rfinst/v18y2005i2p491-533.html>
29. Carroll (1997), Buffer-Stock Saving and the Life Cycle/Permanent Income Hypothesis, Quarterly Journal of Economics 112(1), 1–55. <https://ideas.repec.org/a/oup/qjecon/v112y1997i1p1-55..html>
30. Deaton (1991), Saving and Liquidity Constraints, Econometrica 59(5), 1221–1248. <https://ideas.repec.org/a/ecm/emetrp/v59y1991i5p1221-48.html>
