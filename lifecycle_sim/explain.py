"""Everything the Research page shows about one household: where each number comes from.

    career_table    pay by age, with grade, step, title and pay items
    one_future      one simulated future, year by year, so the budget equation can be checked
    pension_steps   the pension calculation in steps
    theory_shares   the stock share in Merton (1969), with and without future pay, next to ours
    sensitivity     how this year's advice moves when one assumption changes
"""
from dataclasses import asdict, replace

import numpy as np

from .career import JOBS, job_pay, teacher_pay
from .futures import Futures, draw_futures
from .params import PAY_FLAT, PAY_GROWS, Household, Market, PayScenario
from .recommend import fresh_seed, recommend
from .rules import Rule
from .score import DEFAULT_SCORE_CONFIG, ScoreConfig
from .simulator import expected_pay, past_pay, pension_rate, simulate


def career_table(h: Household, pay: PayScenario) -> list[dict]:
    """Expected pay for every working year from today, next to the old flat 1% growth."""
    rows = []
    for t in range(max(0, h.retire_age - h.age)):
        age = h.age + t
        row = {"age": age, "years": age - h.service_start_age,
               "pay": expected_pay(h, pay, t), "pay_grow_1pct": expected_pay(h, PAY_GROWS, t),
               "pay_flat": expected_pay(h, PAY_FLAT, t)}
        if pay.path in JOBS:
            p = job_pay(pay.path, row["years"], pay.titles)
            row |= {"grade": p.grade, "step": p.step, "title": p.title}
        rows.append(row)
    return rows


def teacher_scale(titles: bool = True) -> list[dict]:
    """The full teacher pay table for 0-30 years of service, monthly TL, July 2026."""
    return [asdict(teacher_pay(y, titles)) for y in range(31)]


def one_future(h: Household, rule: Rule, m: Market, pay: PayScenario, futures: Futures, path: int) -> list[dict]:
    """The budget equation line by line for one of the simulated futures."""
    one = Futures(futures.equity_returns[path:path + 1], futures.income_z[path:path + 1])
    r = simulate(h, rule, m, pay, one)
    rows = []
    for t, age in enumerate(r.ages):
        w, y, c = r.wealth[0, t], r.income[0, t], r.consumption[0, t]
        e, rs = r.equity_weight[t], one.equity_returns[0, t]
        rows.append({
            "age": int(age), "working": bool(age < h.retire_age), "start": float(w), "income": float(y),
            "need": float(r.need[t]), "spend": float(c), "invested": float(w + y - c),
            "stock_share": float(e), "stock_return": float(rs), "bond_return": m.safe_return,
            "portfolio_return": float(e * rs + (1 - e) * m.safe_return), "end": float(r.wealth[0, t + 1]),
        })
    return rows


def pension_steps(h: Household, m: Market, pay: PayScenario) -> dict:
    """Pension at expected pay (no random shocks)."""
    total, years = past_pay(h, pay)
    for t in range(max(0, h.retire_age - h.age)):
        total += expected_pay(h, pay, t)
        years += 1
    average = total / max(1, years)
    service = max(0, h.retire_age - h.service_start_age)
    return {"service_years": service, "accrual": min(m.accrual_cap, m.accrual * service),
            "pensionable_share": m.pensionable_share, "average_pay": average,
            "pension": pension_rate(h, m) * average,
            "last_pay": expected_pay(h, pay, max(0, h.retire_age - h.age - 1))}


def merton_share(m: Market, gamma: float) -> float:
    """Merton (1969): stock share = (mean return - safe return) / (gamma x variance)."""
    return (m.equity_mean - m.safe_return) / (gamma * m.equity_vol ** 2)


def theory_shares(h: Household, rule: Rule, m: Market, pay: PayScenario, futures: Futures,
                  gamma: float) -> dict:
    """Merton's constant share, the same share once future pay and pension count as wealth,
    and the share our rule uses.

    Second line: future pay and pension H are treated as a safe asset, discounted at the bond
    return. Holding the Merton share of W + H then means a share of merton x (W + H) / W of
    savings W, limited to 100%. This is a simplified version of the idea in Cocco, Gomes and
    Maenhout (2005), not their model.
    """
    r = simulate(h, rule, m, pay, futures)
    income, wealth = np.median(r.income, axis=0), np.median(r.wealth, axis=0)
    share = merton_share(m, gamma)
    n = len(r.ages)
    human = np.zeros(n)
    later = 0.0
    for t in range(n - 1, -1, -1):
        human[t] = later                              # pay after this year, valued today
        later = (later + income[t]) / (1 + m.safe_return)
    saved = np.maximum(wealth[:n], 1e-9)
    with_pay = np.clip(share * (saved + human) / saved, 0, 1)
    return {"merton": share, "gamma": gamma, "ages": r.ages.tolist(), "with_future_pay": with_pay.tolist(),
            "ours": r.equity_weight.tolist(), "future_pay_value": human.tolist(),
            "savings_median": wealth[:n].tolist()}


def sensitivity(h: Household, m: Market, pay: PayScenario, seed: int, n_paths: int, n_years: int) -> list[dict]:
    """Rerun the whole search with one thing changed at a time."""
    cfg = DEFAULT_SCORE_CONFIG

    def cfg_with(**kw) -> ScoreConfig:
        return replace(cfg, **kw)

    cases = [
        ("base", "Current settings", "", m, pay, cfg),
        ("stock mean", "Stocks earn less", "2.5% a year instead of 4%", replace(m, equity_mean=0.025), pay, cfg),
        ("stock mean", "Stocks earn more", "6% a year instead of 4%", replace(m, equity_mean=0.06), pay, cfg),
        ("stock risk", "Stocks swing more", "volatility 35% instead of 24%", replace(m, equity_vol=0.35), pay, cfg),
        ("bond return", "Bonds earn nothing", "0% a year instead of 2%", replace(m, safe_return=0.0), pay, cfg),
        ("bond return", "Bonds earn more", "3.6% a year instead of 2%", replace(m, safe_return=0.036), pay, cfg),
        ("risk aversion", "Family dislikes risk more", "γ = 5 instead of 2", m, pay, cfg_with(gamma=5.0)),
        ("patience", "Family is more patient", "β = 0.99 instead of 0.97", m, pay, cfg_with(beta=0.99)),
        ("pension", "Smaller pension", "50% of pay counts instead of 70%", replace(m, pensionable_share=0.5), pay, cfg),
        ("pay path", "Old assumption: pay grows 1% a year", "instead of the chosen pay path", m, PAY_GROWS, cfg),
        ("pay path", "Pay never rises", "only keeps up with inflation", m, PAY_FLAT, cfg),
    ]
    if pay.path == "teacher":
        cases.append(("pay path", "Teacher never gets a career title", "grades and steps only", m,
                      replace(pay, titles=False), cfg))
    out = []
    for group, label, change, mk, p, c in cases:
        rec = recommend(h, mk, p, draw_futures(seed, n_paths, n_years, mk), c)
        fresh = simulate(h, rec.rule, mk, p, draw_futures(fresh_seed(seed), n_paths, n_years, mk))
        ret = max(0, min(h.retire_age - h.age, fresh.wealth.shape[1] - 1))
        out.append({
            "group": group, "label": label, "change": change,
            "saving_rate": rec.rule.saving_rate, "glide_start": rec.rule.glide_start,
            "stock_share": rec.this_year.equity_weight, "save": rec.this_year.save,
            "wealth_at_retirement": float(np.median(fresh.wealth[:, ret])),
            "share_short": float(fresh.shortfall.any(axis=1).mean()),
        })
    return out
