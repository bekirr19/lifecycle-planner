# Speaker notes – Intermediate demo, 2 Dec 2026 (GTÜ template, ~6 min, B1 English)

Bekir: slides 1–5 · Ömer: slides 6–10 · Slide 11 is backup (no speech).

## 1. Lifecycle Financial Planning and Policy Optimisation Platform
[Speaker: Bekir]
Good morning, everyone. We are Bekir Göktepe and Ömer Fehmi Çakıcı. Our project is a lifecycle financial planning platform. Our advisor is Dr. Fatih Özhamaratlı.
In short, we are building a tool that helps a Turkish family plan its money for this year.
I will start, and then Ömer will show the system, our engineering work and the live demo.

## 2. Team and Roles
[Speaker: Bekir]
This slide shows who did what.
On the left is my part: the simulator and the model. I also chose the numbers, found their sources and wrote the tests.
On the right is Ömer's part: the web app, the charts and the risk score.
We built the API and the GitHub setup together.

## 3. What the Program Does
[Speaker: Bekir]
Our program answers one question: what should a family do with its money this year?
On the left, the user enters age, pay, family and savings.
Below that is the answer: how much to save, how much to put in stocks and bonds, and the money at 65.
On the right is our example family. A teacher, 35 years old. The partner does not work, and they have two children.
They earn about 1 million TL a year and need about 905 thousand TL to live. This need comes from TÜİK.
Next, let's look inside the simulator.

## 4. The Model: One Year
[Speaker: Bekir]
Inside the simulator, every year has the same five steps.
Step 1: money comes in. Pay grows over time. After 65, the family gets retirement pay from the state.
Step 2: a rule decides how much to spend. The family never spends less than it needs.
Step 3: the rest goes into a stock fund and government bonds.
Step 4: the market goes up or down. This is random.
Step 5: we go to the next year.
The box below shows this in one line. The family never borrows money.

## 5. Our Numbers and Their Sources
[Speaker: Bekir]
Every number in our model has a source. This table shows them.
Stocks: on average, they grow 4 percent a year more than prices. But they go up and down a lot. This is from a 2026 study on Borsa Istanbul.
The safe choice is government bonds, DİBS. They grow 2 percent a year more than prices.
From TÜİK, families save about 14 percent of their pay, so they spend about 86 percent.
Now Ömer will show how the whole system works.

## 6. End-to-End System
[Speaker: Ömer]
Thank you, Bekir. This slide shows the full system. It works from start to end.
Step 1: the user fills a form in our web app.
Step 2: the app sends the data to our API.
Step 3: the API starts the simulator. The simulator tries 1,000 random futures.
Step 4: the answer goes back to the app: this year's plan, the charts and the score.
Below are our checks. I will show them on GitHub in a minute.
Next, our engineering work.

## 7. What We Engineered
[Speaker: Ömer]
What did we do as engineers? There are three points.
First, the program has separate parts: the simulator, the score, the API and the web app. We test each part alone.
Second, we checked the code by hand. We solved two small examples on paper, and the code gives the same numbers. 
Third, the test is fair and gives the same result every time. All rules see the same 1,000 futures. A search finds the best saving amount for this year.
The next slide shows the proof.

## 8. Git and CI/CD Evidence
[Speaker: Ömer]
Here is the proof from GitHub and our tests.
Top left are our pull requests. We made 15, and 14 are now merged into main.
Top right is GitHub Actions. The tests run automatically on every change, and all 54 runs are green.
Bottom left: PR #11 shows both backend and frontend checks passing before merge.
Bottom right is our documented OpenAPI service and all 40 automatic tests passing locally.

## 9. Live Demo: This Year's Plan
[Speaker: Ömer]
Now the live demo. [Open http://127.0.0.1:8000/#/classic.]
The teacher family is loaded at the top. Every change recalculates automatically.
Here is the plan for this year. Save 53 thousand TL. That is about 4,400 TL a month.
Keep 85 percent of the savings in stocks and 15 percent in government bonds.
The stock part gets smaller every year: 120 minus your age, from 85 percent now down to 55 percent at 65.
At 65, the middle result is about 3.1 million TL. In a bad case, one in twenty, it is about 1.3 million TL.
[Change the age to 50 — the card updates automatically.] Now there are fewer stocks, because retirement is closer.
[If the app does not open, use the picture on this slide.]

## 10. Next Version: A Better Simulation
[Speaker: Ömer]
How can we make the advice better? This slide shows our plan for the next version.
First, retirement pay: we will use the full SGK rules and the minimum retirement pay.
Second, inflation: now the bond return is fixed. We will make inflation and bond returns random.
Third, pay: we will use real pay steps for teachers.
Fourth, child costs will change with age, and we will add health costs.
Fifth, the saving rate can change with age, and we will test more families and market scenarios.
Last, more choices, like gold and dollars, and the user's own risk level.
Thank you. We are ready for your questions.

## 11. Backup: Why Our Advice Helps
[No speech. Show this slide only if the jury asks why our advice is better than a simple rule.]
Key points: this teacher started work late, at 35. So the retirement pay will be small. The simple rules save only 10 percent. With them, the family falls below its need in 92 to 100 percent of futures, for about 19 to 25 years. Our advice saves 30 percent and moves from stocks to bonds. The family falls below need in only 6 percent of futures. The pot at 65 is 9.3 million TL, not 3.5. For a normal family, like the teacher family in the demo, the simple rules are already fine, so the difference is small. Our advice helps most when a family is not like the average.

## Sözlük (sadece Bekir için)

| İngilizce | Türkçe |
|---|---|
| savings | birikim |
| net pay | net maaş |
| retirement pay (from the state) | emekli maaşı |
| retirement | emeklilik |
| government bonds (DİBS) | devlet tahvili |
| stock fund | hisse senedi fonu |
| above inflation | enflasyonun üstünde (reel) |
| source | kaynak |
| limit | sınır, eksik yön |
| random futures | rastgele gelecek senaryoları |
| simulator | simülatör (hesaplayan program) |
| borrow | borç almak |
| middle result | ortadaki sonuç (medyan) |
| bad case, one in twenty | kötü senaryo, yirmide bir ihtimal |
| partner | eş |
| rule | kural |
| search | arama (en iyi değeri deneyerek bulmak) |
| seed (start number) | başlangıç sayısı, aynı sonucu tekrar almak için |
| safe-equal spending | riskli planla aynı değerdeki kesin harcama (CRRA kesinlik eşdeğeri) |
| pot (at 65) | 65 yaşında biriken toplam para |
| started work late / late start | işe geç başlamak |
| falls below need | parası ihtiyacın altına düşer |
| advisor | danışman hoca |
| pull request (PR) | kod değişikliği isteği |
| merge | ana koda birleştirmek |
| checks / runs are green | testler geçti |
| proof | kanıt |
| minimum retirement pay | en düşük emekli aylığı |
| pay steps | maaş kademeleri |
| job loss / promotion | işsiz kalma / terfi |
| health costs, surprise costs | sağlık giderleri, beklenmedik masraflar |
| gold, foreign currency (dollars) | altın, döviz (dolar) |
| risk level | risk seviyesi |
