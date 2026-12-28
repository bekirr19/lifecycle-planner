"""Everything the Research page shows about one household: where each number comes from.

    career_table    pay by age, with grade, step, title and pay items
    one_future      one simulated future, year by year, so the budget equation can be checked
    pension_steps   the pension calculation in steps
    theory_shares   the stock share in Merton (1969), with and without future pay, next to ours
    sensitivity     how this year's advice moves when one assumption changes

And for the Monte Carlo page:
    path_ranks      which futures end up worst, at p5, in the middle, at p95 and best
    sample_paths    real savings paths spread between those ranks
    monte_carlo_histograms   stock returns, pay shocks and savings at retirement
"""
from dataclasses import asdict, replace

import numpy as np

from .career import JOBS, job_pay, teacher_pay
from .futures import Futures, draw_futures
from .params import PAY_FLAT, PAY_GROWS, Household, Market, PayScenario
from .recommend import fresh_seed, recommend, saving_rate_today
from .rules import Rule
from .score import DEFAULT_SCORE_CONFIG, ScoreConfig
from .simulator import Result, expected_pay, past_pay, pension_rate, saving_rates, simulate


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


def income_shocks(h: Household, pay: PayScenario, futures: Futures, n_years: int) -> np.ndarray:
    """What the simulator multiplies expected pay by, exp(s z - s^2 / 2), in the working years
    from today, shape (paths, working years). Its average is 1."""
    years = min(n_years, max(0, h.retire_age - h.age))
    s = pay.shock_vol
    return np.exp(s * futures.income_z[:, :years] - s ** 2 / 2)


def one_future(h: Household, rule: Rule, m: Market, pay: PayScenario, futures: Futures, path: int) -> list[dict]:
    """The budget equation line by line for one of the simulated futures."""
    one = Futures(futures.equity_returns[path:path + 1], futures.income_z[path:path + 1])
    r = simulate(h, rule, m, pay, one)
    shocks = income_shocks(h, pay, one, len(r.ages))[0]
    saved = saving_rates(h, r)[0]
    rows = []
    for t, age in enumerate(r.ages):
        w, y, c = r.wealth[0, t], r.income[0, t], r.consumption[0, t]
        e, rs = r.equity_weight[t], one.equity_returns[0, t]
        rows.append({
            "age": int(age), "working": bool(age < h.retire_age), "start": float(w), "income": float(y),
            "income_shock": float(shocks[t]) if t < len(shocks) else 1.0,
            "need": float(r.need[t]), "spend": float(c), "saving_rate_used": float(saved[t]),
            "invested": float(w + y - c),
            "stock_share": float(e), "bond_share": float(1 - e), "stock_return": float(rs), "bond_return": m.safe_return,
            "portfolio_return": float(e * rs + (1 - e) * m.safe_return), "end": float(r.wealth[0, t + 1]),
            "shortfall": bool(r.shortfall[0, t]),
        })
    return rows


def retirement_index(h: Household, r: Result) -> int:
    """Column of r.wealth with the savings at retirement (today's savings if already retired)."""
    return min(len(r.ages), max(0, h.retire_age - h.age))


def path_ranks(h: Household, r: Result) -> tuple[np.ndarray, dict[str, int]]:
    """Futures sorted from worst to best by savings at retirement, and the index of the worst, p5,
    middle, p95 and best one. p5, median and p95 are the real futures closest to those
    percentiles. For a family that has already retired, all futures start from the same savings,
    so they are sorted by savings at the last age instead."""
    at = retirement_index(h, r)
    value = r.wealth[:, at if at > 0 else -1]
    order = np.argsort(value, kind="stable")

    def closest(q: float) -> int:
        return int(order[np.argmin(np.abs(value[order] - np.percentile(value, q)))])

    return order, {"min_idx": int(order[0]), "p5_idx": closest(5), "median_idx": closest(50),
                   "p95_idx": closest(95), "max_idx": int(order[-1])}


def sample_paths(h: Household, r: Result, n_sample: int) -> dict:
    """n_sample real savings paths: the p5, median and p95 futures, and others spread evenly
    between p2 and p98. The worst and best futures are only named, so that one extreme path does
    not flatten the chart. With very few futures there may be fewer than n_sample paths."""
    order, marks = path_ranks(h, r)
    tags = {marks["p5_idx"]: "p5", marks["median_idx"]: "median", marks["p95_idx"]: "p95"}
    n = len(order)
    middle = [int(i) for i in order[int(np.ceil(0.02 * (n - 1))):int(np.floor(0.98 * (n - 1))) + 1]
              if int(i) not in tags]
    k = min(len(middle), max(0, n_sample - len(tags)))
    spread = np.linspace(0, len(middle) - 1, k).round().astype(int) if k else []
    chosen = set(tags) | {middle[j] for j in spread}
    at = retirement_index(h, r)
    return {
        "ages": list(range(h.age, h.age + r.wealth.shape[1])),   # includes the final year-end
        "retire_age": h.retire_age,
        "highlights": marks,
        "paths": [{"path_idx": int(i), "tag": tags.get(int(i), "sample"), "wealth": r.wealth[i].tolist(),
                   "wealth_at_retirement": float(r.wealth[i, at]),
                   "shortfall_years": int(r.shortfall[i].sum())} for i in order if int(i) in chosen],
    }


def histogram(values: np.ndarray, percentiles: tuple[int, ...] = (), bins: int = 30) -> dict:
    """Counts in equal bins with round edges (a step of 1, 2, 2.5 or 5 times a power of ten)."""
    v = np.asarray(values, dtype=float).ravel()
    if v.size == 0:
        raise ValueError("a histogram needs at least one value")
    lo, hi = float(v.min()), float(v.max())
    if hi - lo <= 1e-9 * max(1.0, abs(hi)):          # every value is the same: one bin around it
        half = 0.01 * max(1.0, abs(lo))
        edges = np.array([lo - half, lo + half])
    else:
        raw = (hi - lo) / bins
        base = 10.0 ** np.floor(np.log10(raw))
        step = base * next(k for k in (1, 2, 2.5, 5, 10) if k * base >= raw * (1 - 1e-12))
        first, last = np.floor(lo / step), np.floor(hi / step) + 1
        edges = np.round(np.arange(first, last + 1) * step, 10)
    counts, _ = np.histogram(v, bins=edges)
    out = {"edges": edges.tolist(), "counts": counts.tolist(), "mean": float(v.mean())}
    return out | {f"p{q}": float(np.percentile(v, q)) for q in percentiles}


def monte_carlo_histograms(h: Household, pay: PayScenario, futures: Futures, r: Result) -> dict:
    """What the random part of the model looks like in the futures that were used."""
    n_years = len(r.ages)
    returns = futures.equity_returns[:, :n_years]
    shocks = income_shocks(h, pay, futures, n_years)
    if shocks.size == 0:              # already retired: no more pay shocks
        shocks = np.ones(1)
    return {
        "equity_returns": histogram(returns, (5, 50, 95)) | {"std": float(returns.std())},
        "income_shocks": histogram(shocks) | {"std": float(shocks.std())},
        "retirement_wealth": histogram(r.wealth[:, retirement_index(h, r)], (5, 50, 95)),
    }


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
            "rule_id": rec.rule.id, "saving_kind": rec.rule.saving_kind,
            "saving_params": rec.rule.saving_params,
            "saving_rate": saving_rate_today(h, rec.rule, mk, p), "glide_start": rec.rule.glide_start,
            "stock_share": rec.this_year.equity_weight, "save": rec.this_year.save,
            "wealth_at_retirement": float(np.median(fresh.wealth[:, ret])),
            "share_short": float(fresh.shortfall.any(axis=1).mean()),
        })
    return out
