# Speaker notes – Intermediate demo, 2 Dec 2026 (GTÜ template, ~6 min, B1 English)

Bekir: slides 1, 2, 3, 5, 6 · Ömer: slides 4, 7, 8, 9 · Slide 10 is backup (no speech).

## 1. Lifecycle Financial Planning and Policy Optimisation Platform
[Speaker: Bekir]
Good morning, everyone. We are Bekir Göktepe and Ömer Fehmi Çakıcı, and our project is a lifecycle financial planning platform. Our advisor is Dr. Fatih Özhamaratlı.
In short, we are building a tool that tells a Turkish family what to do with its money this year.
I will start with our roles, what the program does and the model. Ömer will present the system, our engineering work and the live demo.

## 2. Team and Roles
[Speaker: Bekir]
This slide shows how we divided the work.
On the left is my part: the simulator and the model. I also wrote the sourced assumptions and the hand-checked tests.
On the right is Ömer's part: the web app, the charts and the risk-adjusted score.
We built the API and the GitHub workflow together.

## 3. What the Program Does
[Speaker: Bekir]
Our program answers one question: what should a family do with its money this year?
On the left is the input. The user enters age, pay, family and savings.
Below it is the answer: how much to save, the split between stocks and government bonds, and the wealth at 65.
On the right is our example household. A teacher, 35 years old. The spouse does not work, and they have two children.
Net pay is about 1 million TL per year, and savings are 300 thousand TL. The family needs about 905 thousand TL per year to live, based on TÜİK data.
Now Ömer will show how the system works end to end.

## 4. End-to-End System
[Speaker: Ömer]
Thank you, Bekir. This slide shows the full system, and it works end to end.
Follow the arrows from left to right.
Step 1: the user fills a form in our React web app.
Step 2: the app sends the data to our FastAPI service.
Step 3: the service calls the Python simulator. The simulator runs 1,000 random futures.
Step 4: the result comes back to the app: this year's plan, the charts and the score.
Below are our quality checks: 40 automatic tests run on every pull request, and all runs so far are green.
Now Bekir will explain the model inside the simulator.

## 5. The Model: One Year
[Speaker: Bekir]
Thank you, Ömer. Inside the simulator, every year follows the same five steps.
Step 1: income arrives. Pay grows with the career. After 65, the family gets a state pension.
Step 2: a rule decides the spending. Spending never goes below the need.
Step 3: the rest is invested in a stock fund and in government bonds.
Step 4: we draw a random return. Step 5: we go to the next year.
The box below shows this in one line. There is no borrowing.

## 6. Assumptions with Sources
[Speaker: Bekir]
Every number in the model has a source, and this table shows them.
Stocks have a real return of 4 percent and a volatility of 24 percent. This comes from a 2026 study on Borsa Istanbul.
The safe asset is government bonds, DİBS, with a 2 percent real return. 
The spending need comes from the TÜİK household saving rate of 14.3 percent. So a family spends about 86 percent of its pay.
One limit: the bond return is fixed. We will test other values in the next iteration.
Now Ömer will present our engineering work.

## 7. What We Engineered
[Speaker: Ömer]
Thank you, Bekir. What did we build as engineers? There are three points.
First, the design is modular. The simulator, the score, the API and the web app are separate parts, and we test each part on its own.
Second, we check the code by hand. We solved two small examples on paper, and the code gives the same numbers. Other tests check the budget: no borrowing and no negative spending.
Third, the results are fair and repeatable. All rules see the same 1,000 futures, and the same seed always gives the same result. A grid search finds this year's saving rate.
Git, GitHub Actions and Docker are only our tools.

## 8. Live Demo: This Year's Plan
[Speaker: Ömer]
Now the live demo. [Open the app.]
I choose the teacher family. At the top, I enter the age, the pay, the family and the savings. [Click Run.]
Here is the plan for this year. Save 53 thousand TL, about 4,400 TL per month.
Keep 85 percent of the savings in stocks and 15 percent in bonds.
The stock share goes down each year, to 55 percent at 65. This is the rule "120 minus age".
At 65, the middle result is about 3.1 million TL. In a bad case, one in twenty, it is about 1.3 million TL.
[Change the age to 50 and click Run.] Now the stock share is lower, because retirement is closer.
[If the app does not open, use the screenshot on this slide.]

## 9. Next Steps
[Speaker: Ömer]
These are our next steps.
First, iteration 2. We will add automatic deployment and test the advice on new random futures. Second, our limits. There is no minimum pension yet, the bond return is fixed, and the children's costs all end at the same time. Third, the final report is due on 10 January.
Thank you. We are ready for your questions.

## 10. Backup: Three Baseline Rules
[No speech. Show this slide only if the jury asks how the simple rules compare.]
Key points: all rules save 10 percent, so only the stock share differs. Medians are close, about 5.8 to 5.9 million TL. The bad case shows the risk: 2.6, 3.3 and 4.4 million TL. Certainty-equivalent spending: 1,021k, 1,018k and 1,014k TL.
