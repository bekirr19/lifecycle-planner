# Speaker notes – Intermediate demo, 2 Dec 2026 (GTÜ template, ~6 min, B1 English)

Bekir: slides 1, 2, 3, 5, 6 · Ömer: slides 4, 7, 8, 9 · Slide 10 is backup (only for questions).

## 1. Lifecycle Financial Planning and Policy Optimisation Platform
[Bekir] Good morning. We are Bekir Göktepe and Ömer Fehmi Çakıcı. Our advisor is Dr. Fatih Özhamaratlı. Today we show the first working version of our lifecycle financial planning platform.

## 2. Team and Roles
[Bekir] Bekir starts. We split the work into two clear parts. I built the simulator and the model: the yearly budget, the pension, the returns, the sourced assumptions and the hand-checked tests. Ömer built the web app and the score: the React interface, the charts and the risk-adjusted score. We built the API and the test pipeline together. I will present the program and the model. Ömer will present the system, the engineering and the live demo.

## 3. What the Program Does
[Bekir] Our program answers one practical question for a Turkish family: what should we do with our money this year? The user enters age, pay, family and savings. The program says how much to save this year, how to split it between stocks and government bonds, and how much wealth to expect at retirement. Our example is a teacher, age 35. The spouse does not work, and they have two children. Net pay is about 1 million TL per year, savings are 300 thousand TL, and the family needs about 905 thousand TL per year to live. All amounts are in today's money.

## 4. End-to-End System
[Ömer] Ömer continues. This is the full system, and it works end to end. The user fills a form in a React web app. The app sends the data to a FastAPI service. The service calls our Python simulator. The simulator runs 1,000 random futures with NumPy and sends back this year's plan and the charts. The web app then shows them. Every part is separate, so we can change one part without breaking the others.

## 5. The Model: One Year
[Bekir] Bekir again. Inside the simulator, each year works the same way. Income arrives. A rule decides how much the family spends. The rest is invested, part in stocks and part in safe government bonds. There is no borrowing. After retirement, the family gets a state pension under Law 5510. Then the next year starts. We repeat this for every year of life and for 1,000 futures.

## 6. Assumptions with Sources
[Bekir] Every number has a source. Stocks have a real return of 4 percent and a volatility of 24 percent, from a 2026 study on Borsa Istanbul. The safe asset is government bonds, DİBS, with a 2 percent real return, based on TÜİK data. For the spending need, we use the TÜİK household saving rate of 14.3 percent. So a family spends about 86 percent of its pay. The pension follows Law 5510.

## 7. What We Engineered
[Ömer] Ömer here. What did we build as engineers? First, the design is modular. The simulator, the score, the API and the web app are separate parts, and each part is tested on its own. Second, we check the code by hand. We worked out two small examples on paper, and the code gives the same numbers. Tests also check that the budget always holds: no borrowing and no negative spending. Third, the comparison is fair and repeatable. All rules see the same 1,000 futures, and the same seed always gives the same result. A grid search finds this year's saving rate. Git, GitHub Actions and Docker are our tools, and all 40 tests run on every change.

## 8. Live Demo: This Year's Plan
[Ömer] Now the live demo. [Open the app.] I choose the teacher family. Here I enter the age, the pay, the family and the savings. [Click Run.] The request goes to the API, and the simulator runs 1,000 futures. Here is the plan for this year. Save 53 thousand TL, about 4,400 TL per month. Keep 85 percent of the savings in a stock fund and 15 percent in government bonds. The stock share goes down every year, to 55 percent at age 65. This is the rule 120 minus age. At 65, the middle result is about 3.1 million TL. In a bad case, one in twenty, it is about 1.3 million TL. [Change the age to 50 and click Run again.] Now the plan changes: the stock share is lower, because retirement is closer. [If the app does not open, use this screenshot.]

## 9. Next Steps
[Ömer] Our next steps: in iteration 2, we will add automatic deployment and test the advice on new random paths. We will also check how the results change with different returns and pay. Our model has limits. There is no minimum pension, the bond return is fixed, and the children's costs end at the same time. Our report is due on 10 January. Thank you. We are happy to answer your questions.

## 10. Backup: Three Baseline Rules
BACKUP, only for questions. All rules save 10 percent of pay, so only the stock share differs. They see the same 1,000 futures. Medians are close; the bad case shows the risk. Certainty-equivalent spending is the safe yearly spending a careful family likes as much as the risky plan.
