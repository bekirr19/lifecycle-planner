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

Candidates: 16 ways to save x 5 stock paths = 80 rules.
    flat          0%, 5%, ..., 30% of pay every year (7)
    ramp          0 to 15%, 5 to 20%, 5 to 30%, 10 to 25%, 10 to 30% of pay, from the first to the last working year (5)
    surplus       25%, 50%, 75% or 100% of pay left after this year's need (4)
    stock share   (glide_start - age)% for glide_start in 80, 90, 100, 110, 120, so it falls
                  as retirement nears
    withdrawal    4% of savings a year after retiring (decision 12, fixed)
"""
from dataclasses import dataclass, replace

from .futures import Futures
from .params import PAY_FLAT, Household, Market, PayScenario
from .rules import Rule, career_share
from .score import (
    DEFAULT_SCORE_CONFIG, GridCandidate, GridSearchResult, ScoreConfig, evaluate_rules, grid_rules,
)
from .simulator import need_at, past_pay, pension_rate

SEARCH_SAVING_RATES = (0.0, 0.05, 0.10, 0.15, 0.20, 0.25, 0.30)
SEARCH_RAMPS = ((0.0, 0.15), (0.05, 0.20), (0.05, 0.30), (0.10, 0.25), (0.10, 0.30))
SEARCH_SURPLUS_SHARES = (0.25, 0.50, 0.75, 1.0)
SAVING_FAMILIES = ("flat", "ramp", "surplus")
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
    ranked: tuple[GridCandidate, ...]   # best first: rules within the limit by score, then the
                                        # others by how rarely they fall short. ranked[0] is chosen.


def this_year_plan(h: Household, rule: Rule, m: Market, pay: PayScenario = PAY_FLAT) -> YearPlan:
    """Apply the rule to year 0 exactly as the simulator does, at expected pay."""
    need = need_at(h, m, 0)
    pay0 = h.income + h.partner_income
    working = h.age < h.retire_age
    if working:
        y = pay0
        career = career_share(h.age, h.service_start_age, h.retire_age)
        c = float(rule.working_spending(y, need, career))
        planned = float(replace(rule, protect_need=False).working_spending(y, need, career))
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


def search_rules() -> list[Rule]:
    """The 80 candidate rules: 35 flat, 25 ramp, 20 surplus."""
    rules = grid_rules(SEARCH_SAVING_RATES, [None], SEARCH_WITHDRAWAL_RATES, SEARCH_GLIDE_STARTS)
    for wr in SEARCH_WITHDRAWAL_RATES:
        for start, end in SEARCH_RAMPS:
            rules += [Rule(f"ramp {start:.0%}→{end:.0%}, glide{g}", start, None, wr, glide_start=g,
                           saving_kind="ramp", saving_rate_end=end) for g in SEARCH_GLIDE_STARTS]
        for share in SEARCH_SURPLUS_SHARES:
            rules += [Rule(f"surplus {share:.0%}, glide{g}", 0.0, None, wr, glide_start=g,
                           saving_kind="surplus", surplus_share=share) for g in SEARCH_GLIDE_STARTS]
    return rules


def rule_title(rule: Rule) -> str:
    """Name shown to people, for glide-path rules."""
    return f"{rule.saving_label}, stocks ({rule.glide_start} − age)%"


def saving_rate_today(h: Household, rule: Rule, m: Market, pay: PayScenario = PAY_FLAT) -> float:
    """One number for this year's saving: the rate the rule asks for at this age (flat, ramp)
    or, for a surplus rule, the share of expected pay it comes to for this family this year."""
    if rule.saving_kind != "surplus":
        return rule.planned_rate(career_share(h.age, h.service_start_age, h.retire_age))
    plan = this_year_plan(h, rule, m, pay)
    return plan.saving_rate_used if plan.working else 0.0


def is_feasible(c: GridCandidate, max_short_share: float) -> bool:
    """Does the rule stay within the limit on falling below need?"""
    return c.share_paths_short <= max_short_share + 1e-12


def recommend(
    h: Household,
    m: Market,
    pay: PayScenario,
    search_futures: Futures,
    cfg: ScoreConfig = DEFAULT_SCORE_CONFIG,
    max_short_share: float = MAX_SHORT_SHARE,
) -> Recommendation:
    """Pick the best rule for this household on the search futures (steps 1, 2 and 4)."""
    gs = evaluate_rules(h, m, pay, search_futures, search_rules(), cfg)
    feasible = [c for c in gs.candidates if is_feasible(c, max_short_share)]   # still best score first
    others = sorted((c for c in gs.candidates if not is_feasible(c, max_short_share)),
                    key=lambda c: (c.share_paths_short, -c.score))
    ranked = tuple(feasible + others)
    rule = replace(ranked[0].rule, name=f"Recommended: {rule_title(ranked[0].rule)}")
    return Recommendation(
        rule=rule, search=gs, n_feasible=len(feasible), constraint_met=bool(feasible),
        this_year=this_year_plan(h, rule, m, pay), ranked=ranked,
    )


def fresh_seed(seed: int) -> int:
    """Seed for the re-test futures: always different from the search seed."""
    return seed + 1_000_003
