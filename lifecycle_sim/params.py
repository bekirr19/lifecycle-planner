"""Inputs and assumptions for the simulator.

Everything is in thousands of Turkish lira per year, in November 2026 money
(real terms). Inflation is therefore not modelled explicitly: a pay that
"keeps up with inflation" has zero real growth.

Each assumption carries its source or is marked as an assumption to review
with the advisor. Keep this file and the parameter table in the report in sync.
"""
from dataclasses import dataclass
from typing import Literal, Optional


@dataclass(frozen=True)
class Household:
    """What the user enters."""
    age: int                     # current age, years
    service_start_age: int       # age when pension-counted work started, years
    retire_age: int              # planned retirement age, years
    income: float                # own net pay, thousand TL per year
    partner_income: float        # partner net pay, thousand TL per year
    wealth: float                # savings today, thousand TL
    spending_need: float         # yearly basics without rent, loan or travel, thousand TL
    need_per_child: float        # extra yearly need per child, thousand TL
    children: int                # number of children
    housing: Literal["rent", "own", "mortgage"] = "own"   # own: no rent and no loan left
    rent: float = 0.0            # yearly rent if renting, thousand TL
    mortgage_payment: float = 0.0   # yearly home-loan payments, thousand TL at today's prices
    mortgage_years: int = 0      # years of home-loan payments left, this year included
    car: Optional[bool] = None   # True: running a car; False: public transport; None: not counted


@dataclass(frozen=True)
class Market:
    """Assumptions about the economy. All real (inflation-adjusted)."""
    end_age: int = 90                 # last simulated age. Assumption.
    equity_mean: float = 0.04         # stock fund (BIST 100) mean real return. Assumption.
    equity_vol: float = 0.24          # stock fund volatility: monthly s.d. 6.84% (2018-2025),
                                      # Taskiran 2026, Borsa Istanbul Review, times sqrt(12).
    safe_return: float = 0.02         # government bond (DIBS) real return. TUIK, 12 months to
                                      # June 2026: DIBS +3.62% real (CPI); earlier years were
                                      # negative, so 2% is a cautious value. Assumption.
    accrual: float = 0.02             # 5510 pension: 2% per year of service (memurlar.net).
    accrual_cap: float = 0.90         # 5510 pension: rate capped at 90% (memurlar.net).
    pensionable_share: float = 0.70   # share of net pay counted toward pension. Assumption.
    child_years: int = 15             # years the per-child cost lasts from today. Assumption.


@dataclass(frozen=True)
class PayScenario:
    """How pay evolves until retirement."""
    name: str
    real_growth: float   # yearly real pay growth
    shock_vol: float     # s.d. of yearly log pay shock
    path: Optional[Literal["teacher", "clerk", "nurse", "public"]] = None   # career path (career.py), on top of real_growth
    partner_path: Optional[Literal["teacher", "clerk", "nurse", "public"]] = None   # None: public average
    titles: bool = True  # teacher path only: becomes specialist after 10 and head teacher after 20 years


PAY_GROWS = PayScenario("Pay grows", real_growth=0.01, shock_vol=0.02)   # assumption
PAY_FLAT = PayScenario("Pay stays the same", real_growth=0.0, shock_vol=0.0)
# Career paths: the pay table itself only keeps up with inflation (real_growth 0), and pay rises
# because the person moves up. The 2% shock is the same assumption as in "Pay grows".
PAY_CAREER = PayScenario("Teacher career", real_growth=0.0, shock_vol=0.02, path="teacher")
PAY_PUBLIC = PayScenario("Public-sector graduate", real_growth=0.0, shock_vol=0.02, path="public")
PAY_CIVIL = PayScenario("Clerk and nurse", real_growth=0.0, shock_vol=0.02, path="clerk",
                        partner_path="nurse", titles=False)
PAY_SCENARIOS = {"career": PAY_CAREER, "civil": PAY_CIVIL, "public": PAY_PUBLIC, "grow": PAY_GROWS, "flat": PAY_FLAT}

# Spending need of a family: basics by family size, plus its own rent or home loan, plus travel.
#
# 1. Basics. TUIK Household Budget Survey 2025: consumption is 33,521 TL a month per equivalent
# adult. We count 41.5% of it: food 17.3, furniture and home 5.3, clothing 4.3, information and
# communication 3.6, personal care 3.3, health 2.2, education 1.8, and home bills 3.7.
# Home bills = water, electricity, gas, fuel, repairs. TUIK's 29.3% housing item cannot be used as
# it is, because it includes a made-up rent for people who own their home. The 2026 consumer price
# basket has only paid items: bills are 4.638% of it and all items except housing 88.598%. In the
# survey the items except housing are 70.7%, so bills are 4.638 / 88.598 x 70.7 = 3.7%.
# Left out: restaurants, alcohol and tobacco, leisure, insurance. Which items count as basic is
# our choice (assumption, to review with the advisor).
# 2. Rent is what the family types in. 3. Travel depends on whether the family has a car.
#
# Prices: consumer price index 142.33 in November 2026, with the 2025 average = 100.
# Equivalence scale used by TUIK: first adult 1, second adult 0.5, child under 14 0.3.
SPENDING_PER_EQUIVALENT_ADULT = 33.521    # thousand TL a month, average 2025 prices
PRICES_NOV_2026 = 1.4233
HOME_BILLS_SHARE = round(4.6382 / 88.598 * 0.707, 3)     # 0.037
BASIC_SHARE = round(0.378 + HOME_BILLS_SHARE, 3)         # 0.415
COUPLE_WEIGHT = 1.5
CHILD_WEIGHT = 0.3

# Public transport (city and intercity bus, minibus, metro, tram, ferry): 3.718 of the 16.617 points
# of transport in the 2026 consumer price basket, times transport's 20.5% in the survey = 4.6%.
TRANSIT_SHARE = round(3.7184 / 16.6169 * 0.205, 3)       # 0.046

# Running one petrol car for a year, thousand TL, November 2026. Buying the car is not included.
CAR_COSTS = {
    "fuel": 68.6,             # 13,581 km (TUIK 2025 average) x 7 L per 100 km (assumption) x 72.20 TL
    "vehicle tax": 12.0,      # MTV 2026: 1301-1600 cc, 1-3 years old
    "traffic insurance": 19.9,   # highest allowed price, Istanbul, step 4, November 2026
    "inspection": 1.6,        # 3,289 TL every two years
    "service and tyres": 26.0,   # assumption (example budget: service 18, tyres 8)
}
CAR_COST = float(round(sum(CAR_COSTS.values())))         # 128

# Average asking rent in Turkiye, November 2026 (Endeksa): 29,099 TL a month. Used to pre-fill the
# examples; people who have lived in a home for years often pay less, so the family types its own.
AVERAGE_RENT = float(round(29.099 * 12))                 # 349

# A home loan is a fixed amount in lira, so inflation makes it lighter every year. Expected yearly
# inflation: central bank survey, December 2026: 24.11% (12 months), 18.58% (24 months), 12.32%
# (5 years); in between we draw a straight line, and after year 5 it stays at 12.32%.
EXPECTED_INFLATION = (0.2411, 0.1858, 0.1649, 0.1441, 0.1232)


def basic_need(equivalent_adults: float, share: float = BASIC_SHARE) -> float:
    """Yearly spending on the counted items in thousand TL, November 2026 prices."""
    return SPENDING_PER_EQUIVALENT_ADULT * 12 * PRICES_NOV_2026 * share * equivalent_adults


def loan_weight(t: int) -> float:
    """What one lira of a fixed loan payment t years from today is worth in today's prices."""
    w = 1.0
    for k in range(t):
        w /= 1 + EXPECTED_INFLATION[min(k, len(EXPECTED_INFLATION) - 1)]
    return w


COUPLE_NEED = float(round(basic_need(COUPLE_WEIGHT)))   # 356
CHILD_NEED = float(round(basic_need(CHILD_WEIGHT)))     # 71

# Example household: teacher aged 35 with 12 years of service, partner not working, two children
# aged 4 and 10. After 12 years a teacher is at grade 5/2 and can hold the specialist title
# (10 years), so career.py gives 82,023 TL/month net in July 2026; plus 4,763 TL family
# allowance, times 12 = 1,041k TL/year. (Grade 1/4, used before, takes about 24 years.)
# Savings (300k), renting and having no car are example values (assumptions).
TEACHER_FAMILY = Household(
    age=35, service_start_age=23, retire_age=65,
    income=1041.0, partner_income=0.0, wealth=300.0,
    spending_need=COUPLE_NEED, need_per_child=CHILD_NEED, children=2,
    housing="rent", rent=AVERAGE_RENT, car=False,
)

# Second example: a clerk and a nurse, both 30 with 7 years of service, one child aged 2. After
# 7 years both are at grade 7/2. career.py gives 68,374 (clerk) and 78,728 TL/month net (nurse) in
# July 2026. Both parents work, so there is no spouse allowance; the child allowance (788 TL/month,
# under 72 months) goes to one parent. (Published "9/1 clerk 73,070" and "5/1 nurse 84,845" tables
# include 4,763 TL for a partner who does not work and two children, so they do not fit this family.)
# The model uses one service history for both partners (a simplification).
# Savings (150k), renting and having a car are example values (assumptions).
DUAL_EARNER_FAMILY = Household(
    age=30, service_start_age=23, retire_age=65,
    income=830.0, partner_income=945.0, wealth=150.0,
    spending_need=COUPLE_NEED, need_per_child=CHILD_NEED, children=1,
    housing="rent", rent=AVERAGE_RENT, car=True,
)

EXAMPLE_HOUSEHOLDS = {
    "teacher": ("Teacher family", "A specialist teacher with 12 years of service (grade 5/2), a partner who does not work, and two children aged 4 and 10. They rent and have no car.",
                TEACHER_FAMILY),
    "dual": ("Two civil servants", "A clerk and a nurse, both with 7 years of service (grade 7/2), and one child aged 2. They rent and have a car.",
             DUAL_EARNER_FAMILY),
}

# Pay scenario the interface starts with for each example.
EXAMPLE_PAY_SCENARIO = {"teacher": "career", "dual": "civil"}
