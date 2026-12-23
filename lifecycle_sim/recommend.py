""""What should this household do this year?" (model decisions 5 and 6).

Steps:
    1. Search: every candidate rule in a small grid runs on the same search futures
       (common random numbers) and gets a CRRA score.
    2. Keep the candidates whose share of futures falling below need is at most
       MAX_SHORT_SHARE; among them pick the highest score. If none qualify, pick the
       one that falls short least often.
    3. Re-test the chosen rule, and the baseline rules for comparison, on fresh futures
       the search never saw, so the reported numbers are not flattered by the search.
    4. Turn the chosen rule into this year's plan in TL.

Candidates (all glide paths, so the stock share falls as retirement nears):
    saving rate   0%, 5%, ..., 30% of pay
    stock share   (glide_start - age)% for glide_start in 80, 90, 100, 110, 120
    withdrawal    4% of savings a year after retiring (decision 12, fixed)
"""
from dataclasses import dataclass

from .futures import Futures
from .params import PAY_FLAT, Household, Market, PayScenario
from .rules import Rule
from .score import DEFAULT_SCORE_CONFIG, GridSearchResult, ScoreConfig, grid_search
from .simulator import need_at, past_pay, pension_rate

SEARCH_SAVING_RATES = (0.0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30)
SEARCH_GLIDE_STARTS = (80, 90, 100, 110, 120)
SEARCH_WITHDRAWAL_RATES = (0.04,)
MAX_SHORT_SHARE = 0.05   # at most 5% of futures may fall below need at least once. Assumption.


@dataclass(frozen=True)
class YearPlan:
    """This year's decision in thousand TL (expected pay, no random shock)."""
    age: int
    working: bool
    income: float            # pay (or pension) this year
    need: float              # spending need this year
    save: float              # added to savings this year (negative = withdrawn)
    spend: float
    saving_rate_used: float  # save / income
    need_guard_binding: bool # the need guard lowered saving below the rule's rate
    savings_after: float     # savings today + this year's saving, to be invested
    equity_weight: float
    equity: float            # TL in the stock fund
    bonds: float             # TL in government bonds


@dataclass(frozen=True)
class Recommendation:
    rule: Rule
    search: GridSearchResult
    n_feasible: int
    constraint_met: bool
    this_year: YearPlan


def this_year_plan(h: Household, rule: Rule, m: Market, pay: PayScenario = PAY_FLAT) -> YearPlan:
    """Apply the rule to year 0 exactly as the simulator does, at expected pay."""
    need = need_at(h, m, 0)
    pay0 = h.income + h.partner_income
    working = h.age < h.retire_age
    if working:
        y = pay0
        c = (1 - rule.saving_rate) * y
        planned = c
        if rule.protect_need:
            c = max(c, min(need, y))
        guard = c > planned + 1e-9
    else:
        # Same career-average pay as in the simulator.
        total, years = past_pay(h, pay)
        y = pension_rate(h, m) * total / max(1, years)
        c = y + rule.withdrawal_rate * h.wealth
        guard = False
    c = min(max(c, 0.0), h.wealth + y)
    save = y - c
    after = h.wealth + save
    e = rule.equity_weight(h.age)
    return YearPlan(
        age=h.age, working=working, income=y, need=need, save=save, spend=c,
        saving_rate_used=save / y if y > 0 else 0.0, need_guard_binding=guard,
        savings_after=after, equity_weight=e, equity=e * after, bonds=(1 - e) * after,
    )


def recommend(
    h: Household,
    m: Market,
    pay: PayScenario,
    search_futures: Futures,
    cfg: ScoreConfig = DEFAULT_SCORE_CONFIG,
    max_short_share: float = MAX_SHORT_SHARE,
) -> Recommendation:
    """Pick the best rule for this household on the search futures (steps 1, 2 and 4)."""
    gs = grid_search(
        h, m, pay, search_futures,
        saving_rates=SEARCH_SAVING_RATES,
        equity_shares=[None],
        withdrawal_rates=SEARCH_WITHDRAWAL_RATES,
        cfg=cfg,
        glide_starts=SEARCH_GLIDE_STARTS,
    )
    feasible = [c for c in gs.candidates if c.share_paths_short <= max_short_share + 1e-12]
    if feasible:
        best = max(feasible, key=lambda c: c.score)
    else:
        best = min(gs.candidates, key=lambda c: (c.share_paths_short, -c.score))
    r = best.rule
    name = f"Recommended: save {r.saving_rate:.0%}, stocks ({r.glide_start} − age)%"
    rule = Rule(name, r.saving_rate, None, r.withdrawal_rate, r.protect_need, r.glide_start)
    return Recommendation(
        rule=rule, search=gs, n_feasible=len(feasible), constraint_met=bool(feasible),
        this_year=this_year_plan(h, rule, m, pay),
    )


def fresh_seed(seed: int) -> int:
    """Seed for the re-test futures: always different from the search seed."""
    return seed + 1_000_003
