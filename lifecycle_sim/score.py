"""Consumption utility score and bounded policy grid search.

Draft objective for advisor review (Dr. Fatih Ozhamaratli):
- Concave CRRA utility u(x) = (x^(1 - gamma) - 1) / (1 - gamma) for gamma != 1,
  and u(x) = ln(x) for gamma == 1, where x = max(c, c_floor) / c_ref.
- c_ref (1,000 thousand TL) only sets the unit. It does not change which rule wins or the
  certainty equivalent, but it keeps x near 1. Without it, c^(1 - gamma) is about 1e-21 at
  gamma = 8, the "- 1" rounds it away, every rule gets the same score and the search
  returns the first rule in the grid.
- Zero consumption (C_t = 0) is floored at c_floor (default 1.0 thousand TL/year)
  so utility stays finite while strongly penalising near-zero spending.
- Terminal wealth W_T is weighted by bequest_weight (default 0.0: pure consumption
  objective; can be set > 0 if the advisor prefers a terminal-wealth term).
- Lifetime score is averaged across all simulated paths on the same Futures object.
"""
from dataclasses import dataclass
from itertools import product
import time
from typing import Iterable, Optional

import numpy as np

from .futures import Futures
from .params import Household, Market, PayScenario
from .rules import Rule
from .simulator import Result, simulate


@dataclass(frozen=True)
class ScoreConfig:
    """Risk-preference and discounting settings (draft, to confirm with advisor)."""
    gamma: float = 2.0          # relative risk aversion (> 0); gamma = 1 gives log utility
    beta: float = 0.97          # yearly discount factor in (0, 1]
    c_floor: float = 1.0        # floor for C_t = 0 handling, thousand TL/year (> 0)
    bequest_weight: float = 0.0 # weight on terminal wealth utility u(W_T) (>= 0)
    c_ref: float = 1000.0       # unit of spending inside u(), thousand TL/year (> 0)

    def __post_init__(self) -> None:
        if self.gamma <= 0:
            raise ValueError("gamma must be positive")
        if not (0 < self.beta <= 1.0):
            raise ValueError("beta must be in (0, 1]")
        if self.c_floor <= 0:
            raise ValueError("c_floor must be positive")
        if self.bequest_weight < 0:
            raise ValueError("bequest_weight must be non-negative")
        if self.c_ref <= 0:
            raise ValueError("c_ref must be positive")


DEFAULT_SCORE_CONFIG = ScoreConfig()


def crra_utility(values: np.ndarray, cfg: ScoreConfig = DEFAULT_SCORE_CONFIG) -> np.ndarray:
    """Evaluate concave CRRA utility elementwise with a positive floor."""
    eff = np.maximum(np.asarray(values, dtype=float), cfg.c_floor) / cfg.c_ref
    if np.isclose(cfg.gamma, 1.0):
        return np.log(eff)
    one_minus_g = 1.0 - cfg.gamma
    return (np.power(eff, one_minus_g) - 1.0) / one_minus_g


def path_scores(result: Result, cfg: ScoreConfig = DEFAULT_SCORE_CONFIG) -> np.ndarray:
    """Discounted lifetime utility score for each simulated path, shape (n_paths,)."""
    n_years = result.consumption.shape[1]
    discounts = np.power(cfg.beta, np.arange(n_years, dtype=float))
    lifetime = (crra_utility(result.consumption, cfg) * discounts).sum(axis=1)
    if cfg.bequest_weight > 0.0:
        terminal_discount = cfg.beta ** n_years
        lifetime = lifetime + cfg.bequest_weight * terminal_discount * crra_utility(
            result.wealth[:, -1], cfg
        )
    return lifetime


@dataclass(frozen=True)
class ScoreSummary:
    mean: float
    ci_low: float
    ci_high: float
    certainty_equivalent: float
    ce_low: float
    ce_high: float


def _utility_inverse(u_per_period: float, cfg: ScoreConfig) -> float:
    """Invert CRRA utility u(c) back to certainty-equivalent consumption (thousand TL/yr)."""
    if np.isclose(cfg.gamma, 1.0):
        return float(cfg.c_ref * np.exp(u_per_period))
    one_minus_g = 1.0 - cfg.gamma
    inner = 1.0 + one_minus_g * u_per_period
    if inner <= 0.0:
        return float(cfg.c_floor)
    return float(cfg.c_ref * np.power(inner, 1.0 / one_minus_g))


def score_result(result: Result, cfg: ScoreConfig = DEFAULT_SCORE_CONFIG) -> ScoreSummary:
    """Mean lifetime score and certainty-equivalent annual spending with 95% CIs."""
    scores = path_scores(result, cfg)
    n = scores.shape[0]
    n_years = result.consumption.shape[1]
    weight_sum = float(np.power(cfg.beta, np.arange(n_years, dtype=float)).sum())
    if cfg.bequest_weight > 0.0:
        weight_sum += cfg.bequest_weight * (cfg.beta ** n_years)

    mean = float(scores.mean())
    if n <= 1:
        lo, hi = mean, mean
    else:
        se = float(scores.std(ddof=1) / np.sqrt(n))
        half = 1.96 * se
        lo, hi = mean - half, mean + half

    return ScoreSummary(
        mean=mean,
        ci_low=lo,
        ci_high=hi,
        certainty_equivalent=_utility_inverse(mean / weight_sum, cfg),
        ce_low=_utility_inverse(lo / weight_sum, cfg),
        ce_high=_utility_inverse(hi / weight_sum, cfg),
    )


@dataclass(frozen=True)
class GridCandidate:
    rule: Rule
    score: float
    ci_low: float
    ci_high: float
    certainty_equivalent: float = float("nan")  # thousand TL/year
    share_paths_short: float = 0.0              # share of paths below need at least once


@dataclass(frozen=True)
class GridSearchResult:
    best: GridCandidate
    candidates: tuple[GridCandidate, ...]
    n_evaluated: int
    runtime_seconds: float


def evaluate_rules(
    household: Household,
    market: Market,
    pay: PayScenario,
    futures: Futures,
    rules: Iterable[Rule],
    cfg: ScoreConfig = DEFAULT_SCORE_CONFIG,
) -> GridSearchResult:
    """Score every rule on the exact same Futures (common random numbers), best score first."""
    t0 = time.perf_counter()
    candidates: list[GridCandidate] = []
    for rule in rules:
        res = simulate(household, rule, market, pay, futures)
        summary = score_result(res, cfg)
        short = float(res.shortfall.any(axis=1).mean())
        candidates.append(
            GridCandidate(rule=rule, score=summary.mean, ci_low=summary.ci_low, ci_high=summary.ci_high,
                          certainty_equivalent=summary.certainty_equivalent, share_paths_short=short)
        )
    if not candidates:
        raise ValueError("At least one rule is needed")

    candidates.sort(key=lambda c: c.score, reverse=True)
    return GridSearchResult(
        best=candidates[0],
        candidates=tuple(candidates),
        n_evaluated=len(candidates),
        runtime_seconds=time.perf_counter() - t0,
    )


def grid_rules(
    saving_rates: Iterable[float],
    equity_shares: Iterable[Optional[float]],
    withdrawal_rates: Iterable[float],
    glide_starts: Iterable[int] = (100,),
) -> list[Rule]:
    """Every combination of the given values, as flat saving rules."""
    s_list = list(saving_rates)
    e_list: list[tuple[Optional[float], int]] = []
    for e in equity_shares:
        if e is None:
            e_list.extend((None, int(g)) for g in glide_starts)
        else:
            e_list.append((e, 100))
    w_list = list(withdrawal_rates)
    if not s_list or not e_list or not w_list:
        raise ValueError("Each grid axis must contain at least one value")

    rules = []
    for s, (e, g), wr in product(s_list, e_list, w_list):
        if e is None:
            glide = "glide" if g == 100 else f"glide{g}"
            label = f"s={s:.0%}, e={glide}, wr={wr:.1%}"
        else:
            label = f"s={s:.0%}, e={e:.0%}, wr={wr:.1%}"
        rules.append(Rule(name=label, saving_rate=float(s), equity_share=e, withdrawal_rate=float(wr),
                          glide_start=g))
    return rules


def grid_search(
    household: Household,
    market: Market,
    pay: PayScenario,
    futures: Futures,
    saving_rates: Iterable[float],
    equity_shares: Iterable[Optional[float]],
    withdrawal_rates: Iterable[float],
    cfg: ScoreConfig = DEFAULT_SCORE_CONFIG,
    glide_starts: Iterable[int] = (100,),
) -> GridSearchResult:
    """Exhaustive small-grid search over (saving_rate, equity_share, withdrawal_rate).

    An equity_share of None means a glide path; it is tried once for each value in
    glide_starts (stock share = (glide_start - age)%).
    Every candidate is evaluated on the exact same Futures (common random numbers).
    """
    rules = grid_rules(saving_rates, equity_shares, withdrawal_rates, glide_starts)
    return evaluate_rules(household, market, pay, futures, rules, cfg)
