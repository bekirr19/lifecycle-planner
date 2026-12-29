"""Yearly lifecycle simulator.

Timing in each year t (the budget equation from the learning guide):
    1. income Y_t arrives (pay while working, pension after retiring)
    2. the rule chooses spending C_t, limited to 0 <= C_t <= W_t + Y_t
    3. the rest is invested with stock weight w_t and earns the return R_{t+1}
    W_{t+1} = (W_t + Y_t - C_t) * (1 + w_t * R_equity + (1 - w_t) * R_safe)

Decisions in year t use only W_t, Y_t and age, never later returns.
"""
from dataclasses import dataclass

import numpy as np

from .career import job_index, public_index
from .futures import Futures
from .params import (
    CAR_COST, CHILD_WEIGHT, COUPLE_WEIGHT, TRANSIT_SHARE, Household, Market, PayScenario, basic_need, loan_weight,
)
from .rules import Rule, career_share


@dataclass
class Result:
    ages: np.ndarray          # (years,) age at the start of each simulated year
    wealth: np.ndarray        # (paths, years + 1) savings at the start of each year, plus the end
    income: np.ndarray        # (paths, years)
    consumption: np.ndarray   # (paths, years)
    equity_weight: np.ndarray # (years,)
    need: np.ndarray          # (years,)
    shortfall: np.ndarray     # (paths, years) True where spending is below need


def need_at(h: Household, m: Market, t: int) -> float:
    """Spending need in simulated year t."""
    return sum(need_parts(h, m, t).values())


def need_parts(h: Household, m: Market, t: int) -> dict[str, float]:
    """The need in simulated year t, by part (children's cost lasts m.child_years from today)."""
    children = h.children if t < m.child_years else 0
    home = 0.0
    if h.housing == "rent":
        home = h.rent
    elif h.housing == "mortgage" and t < h.mortgage_years:
        home = h.mortgage_payment * loan_weight(t)
    travel = 0.0
    if h.car is not None:
        travel = CAR_COST if h.car else basic_need(COUPLE_WEIGHT + CHILD_WEIGHT * children, TRANSIT_SHARE)
    return {"basics": h.spending_need, "children": children * h.need_per_child, "home": home, "travel": travel}


def pension_rate(h: Household, m: Market) -> float:
    """Share of career-average net pay paid as pension (5510-style, simplified)."""
    service_years = max(0, h.retire_age - h.service_start_age)
    return min(m.accrual_cap, m.accrual * service_years) * m.pensionable_share


def _career_level(h: Household, pay: PayScenario, age: int, partner: bool = False) -> float:
    """Position on the career path at this age. A job path (teacher, clerk, nurse) is for the
    person who fills in the form. The partner follows partner_path; if that job is not known, the
    public-sector average. Both are counted from the same service start (a simplification)."""
    if pay.path is None:
        return 1.0
    path = (pay.partner_path or "public") if partner else pay.path
    if path == "public":
        return public_index(age)
    return job_index(path, age - h.service_start_age, pay.titles)


def expected_pay(h: Household, pay: PayScenario, t: int) -> float:
    """Household pay t years from today before random shocks (negative t: years already worked).

    Career paths scale today's pay by index(then) / index(today). Real growth applies from
    today on; without a career path, past years count at today's pay level.
    """
    today = min(h.age, max(h.service_start_age, h.retire_age - 1))
    growth = (1 + pay.real_growth) ** max(0, t)
    own = h.income * _career_level(h, pay, today + t) / _career_level(h, pay, today)
    partner = h.partner_income * (
        _career_level(h, pay, today + t, True) / _career_level(h, pay, today, True))
    return (own + partner) * growth


def past_pay(h: Household, pay: PayScenario) -> tuple[float, int]:
    """Total pay in the years already worked, and the number of those years."""
    years = max(0, min(h.age, h.retire_age) - h.service_start_age)
    return sum(expected_pay(h, pay, -k) for k in range(1, years + 1)), years


def simulate(h: Household, rule: Rule, m: Market, pay: PayScenario, futures: Futures) -> Result:
    n_years = m.end_age - h.age + 1
    if futures.n_years < n_years:
        raise ValueError(f"futures cover {futures.n_years} years, need {n_years}")
    n = futures.n_paths

    wealth = np.zeros((n, n_years + 1))
    income = np.zeros((n, n_years))
    consumption = np.zeros((n, n_years))
    weights = np.zeros(n_years)
    need = np.array([need_at(h, m, t) for t in range(n_years)])
    wealth[:, 0] = h.wealth

    past_sum, pay_count = past_pay(h, pay)
    pay_sum = np.full(n, float(past_sum))
    rate = pension_rate(h, m)
    pension = None
    sv = pay.shock_vol

    for t in range(n_years):
        age = h.age + t
        w_t = wealth[:, t]
        if age < h.retire_age:
            y = expected_pay(h, pay, t) * np.exp(sv * futures.income_z[:, t] - sv ** 2 / 2)
            pay_sum = pay_sum + y
            pay_count += 1
            c = rule.working_spending(y, need[t], career_share(age, h.service_start_age, h.retire_age))
        else:
            if pension is None:   # fixed at retirement from the career-average pay
                pension = rate * pay_sum / max(1, pay_count)
            y = pension
            c = y + rule.withdrawal_rate * w_t
        c = np.clip(c, 0.0, w_t + y)            # no borrowing
        e = rule.equity_weight(age)              # 0 <= e <= 1, no short selling
        portfolio_return = e * futures.equity_returns[:, t] + (1 - e) * m.safe_return
        wealth[:, t + 1] = (w_t + y - c) * (1 + portfolio_return)

        income[:, t] = y
        consumption[:, t] = c
        weights[t] = e

    shortfall = consumption < need - 1e-9
    ages = np.arange(h.age, h.age + n_years)
    return Result(ages, wealth, income, consumption, weights, need, shortfall)


def saving_rates(h: Household, r: Result) -> np.ndarray:
    """Share of pay really saved in each path and year, shape (paths, years). Zero after retiring."""
    working = (r.ages < h.retire_age) & (r.income > 0)
    return np.where(working, (r.income - r.consumption) / np.where(working, r.income, 1.0), 0.0)


def summarize(h: Household, r: Result) -> dict:
    """Headline numbers for comparing rules, with a 95% interval where results are random."""
    n = r.wealth.shape[0]
    ret_idx = min(len(r.ages), max(0, h.retire_age - h.age))
    at_ret = r.wealth[:, ret_idx]
    any_short = r.shortfall.any(axis=1)
    p = any_short.mean()
    half = 1.96 * np.sqrt(p * (1 - p) / n)
    return {
        "median_wealth_at_retirement": float(np.median(at_ret)),
        "p5_wealth_at_retirement": float(np.percentile(at_ret, 5)),
        "mean_consumption": float(r.consumption.mean()),
        "mean_shortfall_years": float(r.shortfall.sum(axis=1).mean()),
        "share_paths_short": float(p),
        "share_paths_short_ci": (float(max(0.0, p - half)), float(min(1.0, p + half))),
        "median_wealth_at_end": float(np.median(r.wealth[:, -1])),
    }
