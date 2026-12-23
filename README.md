# Lifecycle simulator (Python core)

Yearly household simulator for the CSE 495/496 Project 3 demo. It compares simple saving rules on the same simulated futures. It comes with two example Turkish civil-servant households: a single-earner teacher family and a dual-earner couple.

All amounts are in **thousands of TL per year, in November 2026 money (real terms)**.

> **Team notes:** [docs/NOTLAR.md](docs/NOTLAR.md) (Turkish) holds the advisor feedback, proposed model decisions, what has been done, next steps and a shared work log. Add an entry there with every change.

## Running it

```bash
pip install -r requirements.txt
python -m pytest -q                  # simulator, career path and API
python run_demo.py                   # comparison table in the terminal
uvicorn api.main:app --reload        # start the API and the interface
```

Once the API is running:
- **Interface:** http://127.0.0.1:8000. The page sends every change to the Python simulator and draws what comes back.
- **API documentation (OpenAPI):** http://127.0.0.1:8000/docs
- **Example households:** `GET /households`
- **This year's plan:** `POST /recommend` takes the household, pay scenario, seed and number of paths. It tries 35 glide-path rules (save 0–30% of pay, stock share (80…120 − age)%, withdraw 4% after retiring) on the same futures, keeps those that fall below need in at most 5% of futures, picks the highest CRRA score, and re-tests it and the three baselines on fresh futures. It returns this year's saving, spending, stock-fund and bond amounts, the retirement savings range and the comparison. The classic interface (`/#/classic`) shows it as the "Your plan for this year" card.
- **Research page:** http://127.0.0.1:8000/#/research shows the formulas with the family's own numbers, the teacher pay table, the theory, all tested rules, what changes the advice, one future year by year, and the source of every parameter. In the classic interface, "How?" next to a number opens its formula.
- **Behind the numbers:** `POST /explain` (pay path, pension steps, theory shares, all 35 rules, one future), `POST /sensitivity` (the search with one assumption changed at a time) and `GET /evidence` (parameters, sources and the teacher pay table).
- **Endpoint:** `POST /simulate` takes the household, your own rule, the pay scenario (`career`/`public`/`grow`/`flat`), the seed and the number of paths. It returns percentile bands, median spending, need, shortfall share by age and summary measures for all four rules.

## Files

| File | Contents |
|---|---|
| `lifecycle_sim/params.py` | Household inputs, market assumptions and pay scenarios, with sources |
| `lifecycle_sim/career.py` | Teacher pay by grade, step and career title, and income by age of public-sector graduates |
| `lifecycle_sim/explain.py` | The steps behind a household's advice, for the Research page |
| `lifecycle_sim/evidence.py` | Every parameter: who decided it, why, and its source |
| `lifecycle_sim/rules.py` | Rules (saving rate, stock share, withdrawal rate) and the three baselines |
| `lifecycle_sim/futures.py` | Random futures from a fixed seed, plus fixed futures for hand-checked examples |
| `lifecycle_sim/simulator.py` | The budget equation run year by year, and the summary measures |
| `tests/test_simulator.py` | Hand-checked examples and the rules that must always hold |
| `api/main.py` | FastAPI service: `POST /simulate`, `POST /recommend`, `GET /health`, and the interface at `/` |
| `lifecycle_sim/recommend.py` | Rule search for this household and this year's plan (model decisions 5 and 6) |
| `web/index.html` | Interface. Gets all of its calculations from the API (the React version will be built from this) |
| `tests/test_api.py` | API tests: response shape, repeatability, bad inputs, interface served |
| `.github/workflows/tests.yml` | CI: runs the tests on every push and pull request |

## Budget equation

Each year: income arrives, the rule chooses spending, and the rest is invested.

W(t+1) = (W(t) + Y(t) − C(t)) × (1 + w·R_stock + (1 − w)·R_safe), with 0 ≤ C(t) ≤ W(t) + Y(t) and 0 ≤ w ≤ 1.

After retirement, income is the pension: min(90%, 2% × years of service) × 70% × career-average pay.

## Hand-checked examples

**Example 1.** Age 60, retires at 62, started work at 30. Pay 100, savings 50, need 70. Rule: save 20%, 50% in stocks, withdraw 4%. Safe return 2%. Stock returns +10%, −20%, +5%.

| Year | Age | Income | Spending | Invested | Return | Savings at the end |
|---|---|---|---|---|---|---|
| 0 | 60 | 100 | 80 | 70 | 0.5×10% + 0.5×2% = 6% | 74.2 |
| 1 | 61 | 100 | 80 | 94.2 | 0.5×(−20%) + 0.5×2% = −9% | 85.722 |
| 2 | 62 | 44.8 | 44.8 + 0.04×85.722 = 48.229 | 82.293 | 0.5×5% + 0.5×2% = 3.5% | 85.173 |

Pension: 32 years × 2% = 64%, times 70% = 44.8% of average pay 100 = 44.8. Year 2 is a shortfall, because 48.2 < 70.

**Example 2.** Spending limit. Age 40, retires at 41, started work at 40. Pay 50, savings 10, need 30. Rule: save 10%, stock share (100 − age)%, withdraw 150%. All stock returns 0%, safe return 2%.

| Year | Income | Rule asks for | Spending | Savings at the end |
|---|---|---|---|---|
| 0 | 50 | 45 | 45 | 15 × (1 + 0.4×2%) = 15.12 |
| 1 | 0.7 | 0.7 + 1.5×15.12 = 23.38 | 15.82 (everything available) | 0 |
| 2 | 0.7 | 0.7 | 0.7 | 0 |

## Assumptions to review with the advisor

| Parameter | Value | Basis |
|---|---|---|
| Stock fund (BIST 100) real return | 4% mean | Assumption. TÜİK: −13.5% real in 2025 |
| Stock fund volatility | 24% | Monthly s.d. 6.84% for 2018–2025 (Taşkıran 2026, Borsa Istanbul Review) × √12 |
| Government bond (DİBS) real return | 2% | Cautious assumption. TÜİK: DİBS +3.62% real in the 12 months to June 2026; earlier years were negative |
| Pension accrual | 2% per year, max 90% | Law 5510 (memurlar.net) |
| Share of pay counted toward pension | 70% | Assumption |
| Retirement age | 65 | Assumption, to check against SGK rules |
| Pay | 1,041k TL/year | Teacher 5/2 with 12 years of service and the specialist title: 82,023 TL net a month from `career.py`, plus 4,763 TL family allowance |
| Teacher pay path (`career`) | Grade 9/1 to 1/4 in 24 years, specialist after 10, head teacher after 20 | Laws 657 and 7417, career steps regulation. Gross pay matches a published payslip (memurlar.net). +36% gross at the top; OECD says +29% |
| Other public jobs (`public`) | +69% from age 22 to 57 | Aktuğ (2017), table 3. Compares people of different ages, not one person over time |
| Real pay growth / pay shock | 1% / 2% | Assumption (`grow`). `career` and `public` have the 2% shock too; `flat` has neither |
| Spending need | 85.7% of pay, split by the TÜİK equivalence scale (adult 1, spouse 0.5, child 0.3) | TÜİK 2025 household saving rate 14.3% (Kurumsal Sektör Hesapları) |
| Savings, child-cost years | 300k, 15 years | Example values |
| Need protection | While working, a rule never saves so much that spending falls below that year's need | Our rule-family choice |
| Saving rate of the three baselines | 10% for all | Same rate, so only the stock share differs |

### Example households

| | Teacher family | Two civil servants |
|---|---|---|
| Who | Teacher 5/2 (specialist), spouse not working, 2 children (4 and 10) | Memur 9/1 and nurse 5/1, both working, 1 child (2) |
| Age / started work / retires | 35 / 23 / 65 | 30 / 23 / 65 |
| Net pay, thousand TL a year | 1,041 (82,023 + 4,763 family allowance, ×12) | 886 (73,070 + 788 child allowance, ×12) and 1,019 (84,880 ×12) |
| Savings / spending need / per child | 300 / 637 / 127 | 150 / 1,361 / 272 |

The teacher's pay comes from `career.py`; the other pay figures are July 2026 net amounts from unofficial calculators (gulsun.av.tr, ayboga.av.tr). Savings and spending needs are example values. The dual-earner pension uses one service history for the whole household, which is a simplification.

## Known limits

- Both children's costs end at the same time.
- There is no minimum pension.
- The government bond return is fixed and carries no inflation risk.
- Teacher pay leaves out higher income-tax brackets late in the year, extra lessons, and penalties. Published net figures are up to 4% higher.
- The specialist and head teacher titles are assumed to come on time. The Research page shows the advice without them.
- In the second example, grades 9/1 and 5/1 do not match 7 years of service exactly. Only the pay level is used.

## AI assistance

This first version was written with help from Claude (Anthropic). The team must read every line, be able to explain it, and record this disclosure in the report.
