"""How a civil servant's pay rises over a career in Türkiye (grades, steps, teacher titles).

The gross-to-net calculation follows the pay items of Law 657 with the July-December 2026
coefficients. It is worked out per month in TL, in one fixed price level, so every rise
in this file is a real rise that comes from the career and not from inflation.

Income paths built here:
    job_index       from the legal pay table (grade, step, seniority) for a teacher, a clerk
                    or a nurse; only teachers also have career titles
    public_index    from a published income-by-age study of public-sector graduates

Both return an index. The simulator multiplies the pay the user typed in by
index(this year) / index(today), so any starting pay can be used.
Sources are listed in evidence.py.
"""
from dataclasses import dataclass

import numpy as np

# Coefficients, 1 July - 31 December 2026 (source: katsayi).
PAY_COEF = 1.575512
BASE_PAY_COEF = 25.794915
SIDE_PAY_COEF = 0.499649

# Law 657, article 43: indicator by grade, for the steps a four-year graduate passes through.
STEP_INDICATOR = {
    9: (620, 630, 645), 8: (660, 675, 690), 7: (705, 720, 740),
    6: (760, 785, 810), 5: (835, 865, 895), 4: (915, 950, 985),
    3: (1020, 1065, 1110), 2: (1155, 1210, 1265), 1: (1320, 1380, 1440, 1500),
}
# Additional indicator (ek gosterge) for teachers after Law 7417.
EXTRA_INDICATOR = {9: 0, 8: 1400, 7: 1500, 6: 1700, 5: 1800, 4: 2100, 3: 2200, 2: 3000, 1: 3600}
# Special service pay (ozel hizmet tazminati), share of 9,500 x coefficient.
SERVICE_PAY = {9: 1.0556, 8: 1.0556, 7: 1.0556, 6: 1.0556, 5: 1.0556,
               4: 1.1556, 3: 1.1556, 2: 1.2056, 1: 1.2056}
CEILING_INDICATOR = 9500
EXTRA_PAY = 0.65               # ek odeme, share of 9,500 x coefficient
SIDE_INDICATOR = 750           # yan odeme
FLAT_INDICATOR = 15965         # ilave odeme, the same for every civil servant
SENIORITY_PER_YEAR = 20        # kidem ayligi, indicator points per year, at most 25 years
SENIORITY_MAX_YEARS = 25

SOCIAL_SECURITY = 0.14         # 9% pension + 5% health, for staff hired after October 2008
STAMP_TAX = 0.00759
INCOME_TAX = 0.15              # first bracket; higher brackets late in the year are left out
MIN_WAGE_GROSS = 33030.0       # 2026 gross minimum wage: this part of pay is tax-free

TITLES = ("Teacher", "Specialist teacher", "Head teacher")   # ogretmen, uzman, basogretmen
SPECIALIST_AFTER = 10          # years of teaching
HEAD_AFTER = 20                # 10 more years as a specialist
BONUS_STEP_YEARS = 8           # one extra step per 8 years without a disciplinary penalty

_STEPS = [(g, s + 1) for g in range(9, 0, -1) for s in range(len(STEP_INDICATOR[g]))]


def _by_grade(*values: float) -> dict[int, float]:
    """Values for grades 9, 8, ..., 1."""
    return dict(zip(range(9, 0, -1), values))


@dataclass(frozen=True)
class Job:
    """What differs between civil-service jobs. Grades, steps, base and seniority pay are shared."""
    name: str
    extra_indicator: dict[int, float]   # ek gosterge
    service_pay: dict[int, float]       # ozel hizmet tazminati, share of 9,500 x coefficient
    extra_pay: dict[int, float]         # ek odeme, share of 9,500 x coefficient
    side_indicator: float               # yan odeme
    has_titles: bool = False


# Clerk and nurse: four-year graduates. Additional indicators are from Law 657, table I. The pay
# rates by grade were worked out from published pay tables (sources: clerk_pay, nurse_pay), which
# they reproduce to within 2 TL a month. Promotions that need an exam (e.g. chief) are left out,
# and so are the nurse's night shifts and the performance part of hospital revolving-fund pay.
JOBS = {
    "teacher": Job("Teacher", EXTRA_INDICATOR, SERVICE_PAY, _by_grade(*[EXTRA_PAY] * 9),
                   SIDE_INDICATOR, has_titles=True),
    "clerk": Job("Clerk", _by_grade(0, 0, 0, 0, 0, 1400, 1700, 2200, 2800), _by_grade(*[0.56] * 9),
                 _by_grade(0.85, 0.85, 0.85, 0.90, 0.90, 1.00, 1.00, 1.10, 1.10), 500),
    "nurse": Job("Nurse", EXTRA_INDICATOR,
                 _by_grade(0.94, 0.94, 0.94, 0.94, 0.94, 0.97, 0.97, 0.97, 0.97),
                 _by_grade(1.00, 1.00, 1.05, 1.05, 1.05, 1.15, 1.15, 1.25, 1.25), 1550),
}


@dataclass(frozen=True)
class MonthlyPay:
    """One month of pay after `years` of service, in TL."""
    years: int
    grade: int
    step: int
    title: str
    indicator_pay: float     # indicator + additional indicator
    base_pay: float          # taban ayligi
    seniority_pay: float
    service_pay: float
    extra_pay: float         # ek odeme + yan odeme + ilave odeme
    title_pay: float         # specialist / head teacher pay
    gross: float
    deductions: float
    net: float


def grade_and_step(years: int) -> tuple[int, int]:
    """Start at 9/1, move one step a year, plus one step every 8 clean years; stop at 1/4."""
    moved = max(0, years) + max(0, years) // BONUS_STEP_YEARS
    return _STEPS[min(moved, len(_STEPS) - 1)]


def title_level(years: int, titles: bool = True) -> int:
    if not titles or years < SPECIALIST_AFTER:
        return 0
    return 1 if years < HEAD_AFTER else 2


def title_share(level: int, grade: int) -> float:
    """Specialist / head teacher pay as a share of 9,500 x coefficient."""
    if level == 0:
        return 0.0
    top = grade <= 2
    return (0.60 if top else 0.50) if level == 1 else (1.20 if top else 1.00)


def job_pay(job: str, years: int, titles: bool = True) -> MonthlyPay:
    return pay_at(job, years, *grade_and_step(years), titles)


def pay_at(job: str, years: int, grade: int, step: int, titles: bool = True) -> MonthlyPay:
    """Pay at a given grade and step (published tables leave out the bonus steps)."""
    j = JOBS[job]
    level = title_level(years, titles and j.has_titles)
    ceiling = CEILING_INDICATOR * PAY_COEF
    indicator = (STEP_INDICATOR[grade][step - 1] + j.extra_indicator[grade]) * PAY_COEF
    base = 1000 * BASE_PAY_COEF
    seniority = SENIORITY_PER_YEAR * min(max(0, years), SENIORITY_MAX_YEARS) * PAY_COEF
    service = j.service_pay[grade] * ceiling
    side = j.side_indicator * SIDE_PAY_COEF
    extra = j.extra_pay[grade] * ceiling + side + FLAT_INDICATOR * PAY_COEF
    title = title_share(level, grade) * ceiling
    gross = indicator + base + seniority + service + extra + title

    social = SOCIAL_SECURITY * (indicator + base + seniority + service)
    taxable = indicator + base + seniority + side - social
    min_wage_tax = INCOME_TAX * MIN_WAGE_GROSS * (1 - 0.15)   # exemption: tax on the minimum wage
    income_tax = max(0.0, INCOME_TAX * taxable - min_wage_tax)
    stamp = STAMP_TAX * max(0.0, gross - MIN_WAGE_GROSS)
    deductions = social + income_tax + stamp
    return MonthlyPay(years, grade, step, TITLES[level] if j.has_titles else j.name, indicator, base, seniority, service,
                      extra, title, gross, deductions, gross - deductions)


def teacher_pay(years: int, titles: bool = True) -> MonthlyPay:
    return job_pay("teacher", years, titles)


def job_index(job: str, years: int, titles: bool = True) -> float:
    """Net pay after `years` of service relative to a new starter's in the same job."""
    return job_pay(job, years, titles).net / job_pay(job, 0, titles).net


def teacher_index(years: int, titles: bool = True) -> float:
    return job_index("teacher", years, titles)


# Aktug (2017), table 3: public-sector university graduates, log income relative to age 20-24.
# Each value sits at the middle of its five-year age group; between them we interpolate.
PUBLIC_AGE_MID = (22, 27, 32, 37, 42, 47, 52, 57)
PUBLIC_LOG_INCOME = (0.0, 0.172, 0.288, 0.358, 0.398, 0.439, 0.475, 0.525)


def public_index(age: float) -> float:
    """Average income of a public-sector graduate at this age relative to age 22."""
    return float(np.exp(np.interp(age, PUBLIC_AGE_MID, PUBLIC_LOG_INCOME)))
