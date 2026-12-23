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
    spending_need: float         # basic yearly spending need, thousand TL
    need_per_child: float        # extra yearly need per child, thousand TL
    children: int                # number of children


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
    path: Optional[Literal["teacher", "public"]] = None   # career path (career.py) on top of real_growth
    titles: bool = True  # teacher path only: becomes specialist after 10 and head teacher after 20 years


PAY_GROWS = PayScenario("Pay grows", real_growth=0.01, shock_vol=0.02)   # assumption
PAY_FLAT = PayScenario("Pay stays the same", real_growth=0.0, shock_vol=0.0)
# Career paths: the pay table itself only keeps up with inflation (real_growth 0), and pay rises
# because the person moves up. The 2% shock is the same assumption as in "Pay grows".
PAY_CAREER = PayScenario("Teacher career", real_growth=0.0, shock_vol=0.02, path="teacher")
PAY_PUBLIC = PayScenario("Public-sector graduate", real_growth=0.0, shock_vol=0.02, path="public")
PAY_SCENARIOS = {"career": PAY_CAREER, "public": PAY_PUBLIC, "grow": PAY_GROWS, "flat": PAY_FLAT}

# Example household: teacher aged 35 with 12 years of service, partner not working, two children
# aged 4 and 10. After 12 years a teacher is at grade 5/2 and can hold the specialist title
# (10 years), so career.py gives 82,023 TL/month net in July 2026; plus 4,763 TL family
# allowance, times 12 = 1,041k TL/year. (Grade 1/4, used before, takes about 24 years.)
# Spending need: TUIK 2025 household saving rate is 14.3% of disposable income (Kurumsal
# Sektor Hesaplari), so the household spends 85.7% of pay: 1,041 x 0.857 = 892k TL/year with
# the children. Split with the OECD-modified equivalence scale used by TUIK (first adult 1,
# spouse 0.5, child under 14 0.3; total 2.1): adults 892 x 1.5/2.1 = 637, each child
# 892 x 0.3/2.1 = 127. Savings (300k) is an example value (assumption).
TEACHER_FAMILY = Household(
    age=35, service_start_age=23, retire_age=65,
    income=1041.0, partner_income=0.0, wealth=300.0,
    spending_need=637.0, need_per_child=127.0, children=2,
)

# Second example: two civil servants, one child aged 2. Both parents work, so there is
# no spouse allowance; the child allowance (788 TL/month, under 72 months) goes to one parent.
# Own pay: university-graduate memur 9/1, about 73,070 TL/month net in July 2026, plus 788 TL.
# Partner pay: nurse (university graduate) 5/1, about 84,880 TL/month net in July 2026.
# Sources: gulsun.av.tr/memur_maaslari, ayboga.av.tr/memur-maasi-hesaplama (unofficial calculators).
# The model uses one service history for the household's pension (a simplification).
# Spending need, same method as the teacher family: (886 + 1,019) x 0.857 = 1,633k TL/year;
# equivalence total 1 + 0.5 + 0.3 = 1.8, so adults 1,633 x 1.5/1.8 = 1,361 and the child
# 1,633 x 0.3/1.8 = 272. Savings (150k) is an example value (assumption).
DUAL_EARNER_FAMILY = Household(
    age=30, service_start_age=23, retire_age=65,
    income=886.0, partner_income=1019.0, wealth=150.0,
    spending_need=1361.0, need_per_child=272.0, children=1,
)

EXAMPLE_HOUSEHOLDS = {
    "teacher": ("Teacher family", "A specialist teacher with 12 years of service (grade 5/2), a partner who does not work, and two children aged 4 and 10.",
                TEACHER_FAMILY),
    "dual": ("Two civil servants", "A civil servant (grade 9/1) and a nurse (grade 5/1), both working, with one child aged 2.",
             DUAL_EARNER_FAMILY),
}

# Pay scenario the interface starts with for each example.
EXAMPLE_PAY_SCENARIO = {"teacher": "career", "dual": "public"}
