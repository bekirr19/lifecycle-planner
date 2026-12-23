"""Every parameter and rule of the model, who decided it, and the source behind it.

kind:
    law         set by a Turkish law or an official pay table
    published   taken from published statistics or research
    assumption  chosen by us; the advisor can change it
    input       typed in by the user

Values are read from the code, so this list cannot drift away from the model.
"""
from .career import (
    BONUS_STEP_YEARS, HEAD_AFTER, INCOME_TAX, PAY_COEF, SOCIAL_SECURITY, SPECIALIST_AFTER, STAMP_TAX,
)
from .params import PAY_GROWS, PAY_CAREER, Market
from .recommend import MAX_SHORT_SHARE, SEARCH_GLIDE_STARTS, SEARCH_SAVING_RATES
from .rules import BASELINES
from .score import DEFAULT_SCORE_CONFIG

SOURCES = {
    "merton": {"label": "Merton (1969), Lifetime Portfolio Selection under Uncertainty, Review of Economics and Statistics 51(3), 247–257",
               "url": "https://doi.org/10.2307/1926560"},
    "cgm": {"label": "Cocco, Gomes & Maenhout (2005), Consumption and Portfolio Choice over the Life Cycle, Review of Financial Studies 18(2), 491–533",
            "url": "https://ideas.repec.org/a/oup/rfinst/v18y2005i2p491-533.html"},
    "law657": {"label": "Law 657 on Civil Servants, articles 36 and 43 (starting grade, indicator table)",
               "url": "https://csgb.gov.tr/Media/xmcphftj/657-sayılı-devlet-memurları-kanunu.pdf"},
    "steps": {"label": "Law 657, articles 64 and 68 explained: one step a year, grade every 3 years, extra step per 8 clean years",
              "url": "https://www.tahanci.av.tr/derece-kademe-hesaplama/"},
    "law7417": {"label": "Law 7417 (2022): additional indicators for teachers by grade",
                "url": "https://www.lexpera.com.tr/resmi-gazete/metin/rg801y2022n31887k7417/1"},
    "titles": {"label": "Regulation on teaching career steps, article 11: specialist after 10 years, head teacher after 10 more",
               "url": "https://www.lexpera.com.tr/mevzuat/yonetmelikler/aday-ogretmenlik-ve-ogretmenli-meslegi-kariyer-basamaklari-yonetmeligi"},
    "title_pay": {"label": "Specialist and head teacher pay by grade, July 2026",
                  "url": "https://www.harbiyehukuk.com/ogretmen-maaslari/"},
    "coef": {"label": "Civil-servant pay coefficients by half-year (1.575512 for July–December 2026)",
             "url": "https://www.alomaliye.com/memur-maas-katsayisi/"},
    "payslip": {"label": "memurlar.net teacher payslip, grade 1/1, July 2026 (our formula gives the same gross and the same deductions)",
                "url": "https://www.memurlar.net/maas/ogretmen/"},
    "service_pay": {"label": "Ministry of Education staff: additional indicators and pay rates by grade",
                    "url": "https://mebpersonel.com/meb-personel/meb-tasra-personelinin-ek-odeme-yan-odeme-ve-ek-gosterge-haklari-h145399.html"},
    "oecd": {"label": "OECD Education at a Glance 2025, teacher pay by experience, in TEDMEM's report on Türkiye",
             "url": "https://tedmem.org/storage/writes/December2025/OoYkyGBs9MwxRabLIHec.pdf"},
    "aktug_thesis": {"label": "Aktuğ (2017), An Investigation of Income Profiles in Turkey, Boğaziçi University thesis, table 3",
                     "url": "https://digitalarchive.library.bogazici.edu.tr/items/278fe958-021d-448f-8ec5-c0eab63810ae/full"},
    "aktug_paper": {"label": "Aktuğ, Kuzubaş & Torul (2021), Heterogeneity in Labor Income Profiles: Evidence from Turkey, Empirical Economics 60, 2557–2587",
                    "url": "https://doi.org/10.1007/s00181-020-01848-w"},
    "bist": {"label": "Taşkıran (2026), Borsa Istanbul Review: BIST 100 monthly s.d. 6.84%, 2018–2025",
             "url": "https://www.sciencedirect.com/science/article/pii/S2214845026001377"},
    "dibs": {"label": "TÜİK real returns, June 2026 (BloombergHT): government bonds +3.62% in 12 months",
             "url": "https://www.bloomberght.com/haziran-da-en-yuksek-reel-getiri-dibs-te-oldu-3782279"},
    "law5510": {"label": "Law 5510 pension: 2% per year of service, at most 90% (memurlar.net)",
                "url": "https://www.memurlar.net/haber/972476"},
}

_M = Market()
_C = DEFAULT_SCORE_CONFIG
_pct = "{:.0%}".format


def _p(group, name, value, kind, why, effect, sources=()):
    return {"group": group, "name": name, "value": value, "kind": kind, "why": why, "effect": effect,
            "sources": list(sources)}


PARAMETERS = [
    _p("Pay", "Pay today", "typed in", "input", "The family knows its own pay slip best.",
       "Higher pay raises saving, spending and the pension together."),
    _p("Pay", "Starting grade", "9/1", "law", "Law 657 starts four-year graduates at grade 9, step 1.",
       "Sets where the career path begins.", ["law657"]),
    _p("Pay", "Climbing the table", f"1 step a year, +1 per {BONUS_STEP_YEARS} clean years, up to 1/4", "law",
       "Steps come with service; three steps make a grade. We assume no penalties and an open post at each grade.",
       "Pay rises until about 24 years of service, then stops.", ["law657", "steps"]),
    _p("Pay", "Pay coefficient", f"{PAY_COEF}", "law", "Set every half-year by collective agreement plus the inflation gap.",
       "Moves every teacher's pay together. We hold it fixed in real terms.", ["coef"]),
    _p("Pay", "Career titles", f"specialist at {SPECIALIST_AFTER} years, head teacher at {HEAD_AFTER}", "law",
       "The regulation sets the years. That a teacher finishes the training on time is our assumption.",
       "The biggest rises of the whole career.", ["titles", "title_pay"]),
    _p("Pay", "Deductions from pay", f"{_pct(SOCIAL_SECURITY)} social security, {_pct(INCOME_TAX)} income tax above the minimum wage, {STAMP_TAX:.3%} stamp tax",
       "law", "Rules for staff hired after October 2008. Higher tax brackets late in the year are left out.",
       "Only the shape matters: the user's own net pay is the starting point.", ["payslip"]),
    _p("Pay", "Pay path in other public jobs", "+69% from age 22 to 57", "published",
       "Income by age of public-sector graduates in Türkiye. It compares people of different ages in the same years, not one person over time.",
       "Used for the two civil servants example.", ["aktug_thesis", "aktug_paper"]),
    _p("Pay", "Old assumption: steady growth", f"{_pct(PAY_GROWS.real_growth)} a year", "assumption",
       "What the first version used. Kept so the two can be compared.", "Keeps growing until retirement, unlike real teacher pay."),
    _p("Pay", "Pay table against inflation", f"{_pct(PAY_CAREER.real_growth)} real growth", "assumption",
       "Agreements add the inflation gap, so we let the table only keep up with prices.",
       "Real raises for all civil servants would add to savings."),
    _p("Pay", "Yearly pay surprise", f"{_pct(PAY_CAREER.shock_vol)} standard deviation", "assumption",
       "Small, because civil-servant pay follows a table.", "Larger surprises widen the range of outcomes."),
    _p("Pension", "Pension rate", f"{_pct(_M.accrual)} per year of service, at most {_pct(_M.accrual_cap)}", "law",
       "Law 5510.", "Working longer raises the pension.", ["law5510"]),
    _p("Pension", "Share of pay that counts", _pct(_M.pensionable_share), "assumption",
       "Some pay items do not count toward the pension. We do not have an exact official share.",
       "A smaller share means a smaller pension, so the advice is to save more."),
    _p("Markets", "Stock fund: average real return", f"{_pct(_M.equity_mean)} a year", "assumption",
       "Türkiye's recent record swings too much to give a stable average (2025: −13.5% real).",
       "Higher return raises both the stock share and savings at retirement."),
    _p("Markets", "Stock fund: volatility", f"{_pct(_M.equity_vol)} a year", "published",
       "Monthly 6.84% × √12.", "More risk lowers the stock share.", ["bist"]),
    _p("Markets", "Government bonds: real return", f"{_pct(_M.safe_return)} a year", "assumption",
       "Below the latest 3.62%, because earlier years were negative.",
       "Higher return moves money from stocks to bonds.", ["dibs"]),
    _p("Family", "Spending need", "typed in", "input",
       "Examples use 85.7% of pay (TÜİK 2025 household saving rate 14.3%), split with TÜİK's equivalence scale.",
       "A higher need leaves less to save."),
    _p("Family", "Years children cost extra", f"{_M.child_years} years from today", "assumption",
       "One length for all children, to keep the model simple.", "Longer means less saving in the early years."),
    _p("Decision rule", "Saving rates tried", f"{_pct(min(SEARCH_SAVING_RATES))} to {_pct(max(SEARCH_SAVING_RATES))} of pay, in 5-point steps",
       "assumption", "A small list that anyone can check.", "The search picks one of these for the family."),
    _p("Decision rule", "Stock share falls with age", f"({min(SEARCH_GLIDE_STARTS)} to {max(SEARCH_GLIDE_STARTS)} − age)%", "assumption",
       "The direction (less risk with age) follows Cocco, Gomes & Maenhout. The straight line and its limits are ours, close to the '100 minus age' rule of thumb.",
       "A higher start number means more stocks at every age.", ["cgm"]),
    _p("Decision rule", "Withdrawal after retiring", f"{_pct(BASELINES['steady'].withdrawal_rate)} of savings a year", "assumption",
       "A common rule of thumb.", "Higher means more spending early and less left later."),
    _p("Decision rule", "Needs come first", "saving never pushes spending below need", "assumption",
       "A plan that starves the family is not useful.", "Lowers saving in years with children."),
    _p("Decision rule", "Safety limit", f"at most {_pct(MAX_SHORT_SHARE)} of futures may fall below need", "assumption",
       "Rules that fail more often are thrown out before scoring.", "A stricter limit favours saving more."),
    _p("Preferences", "Risk aversion γ", f"{_C.gamma:g}", "assumption",
       "How much the family dislikes ups and downs. The CRRA form comes from Merton; the value is ours.",
       "Higher γ means fewer stocks.", ["merton"]),
    _p("Preferences", "Patience β", f"{_C.beta:g}", "assumption", "Next year counts 97% as much as this year.",
       "Higher β means more saving."),
    _p("Simulation", "Futures", "1,000 per run, fixed seed", "assumption",
       "Every rule meets the same futures, so differences come from the rules and not from luck.",
       "More futures make the percentages steadier."),
    _p("Simulation", "Last age", f"{_M.end_age}", "assumption", "One fixed end age for everybody.",
       "A later end needs more savings."),
]

# Published numbers our teacher pay path is checked against. OECD: gross pay in USD PPP, 2024.
OECD_TEACHER_PAY = {"0": 59766, "10": 64442, "15": 67091, "top": 77396}
