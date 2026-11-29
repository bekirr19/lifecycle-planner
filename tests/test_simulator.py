"""Tests for the simulator.

The two hand-checked examples were worked out on paper (see README.md, "Hand-checked
examples"). The simulator must match them to within 0.01 thousand TL.
"""
import numpy as np
import pytest

from lifecycle_sim import (
    BASELINES, EXAMPLE_HOUSEHOLDS, PAY_FLAT, PAY_GROWS, TEACHER_FAMILY, Household, Market, Rule,
    draw_futures, fixed_futures, simulate, summarize,
)

TOL = 0.01


# ---------- Hand-checked example 1: two working years, then one retired year ----------
def test_hand_example_1_matches_paper():
    h = Household(age=60, service_start_age=30, retire_age=62, income=100, partner_income=0,
                  wealth=50, spending_need=70, need_per_child=0, children=0)
    m = Market(end_age=62, safe_return=0.02)
    rule = Rule("hand 1", saving_rate=0.20, equity_share=0.50, withdrawal_rate=0.04)
    r = simulate(h, rule, m, PAY_FLAT, fixed_futures([0.10, -0.20, 0.05]))

    # Pension: 32 service years * 2% = 64%, times 70% pensionable = 44.8% of average pay 100.
    assert r.income[0].tolist() == pytest.approx([100, 100, 44.8], abs=TOL)
    assert r.consumption[0].tolist() == pytest.approx([80, 80, 48.22888], abs=TOL)
    assert r.wealth[0].tolist() == pytest.approx([50, 74.2, 85.722, 85.1733792], abs=TOL)
    assert r.shortfall[0].tolist() == [False, False, True]


# ---------- Hand-checked example 2: spending capped by available money ----------
def test_hand_example_2_spending_never_exceeds_money():
    h = Household(age=40, service_start_age=40, retire_age=41, income=50, partner_income=0,
                  wealth=10, spending_need=30, need_per_child=0, children=0)
    m = Market(end_age=42, safe_return=0.02)
    rule = Rule("hand 2", saving_rate=0.10, equity_share=None, withdrawal_rate=1.5)
    r = simulate(h, rule, m, PAY_FLAT, fixed_futures([0.0, 0.0, 0.0]))

    # Year 0: stock share (100 - 40)% = 60%, return 0.4 * 2% = 0.8%.
    # Year 1: the rule asks for 0.7 + 1.5 * 15.12 = 23.38 but only 15.82 is available.
    assert r.equity_weight[0] == pytest.approx(0.60)
    assert r.consumption[0].tolist() == pytest.approx([45, 15.82, 0.7], abs=TOL)
    assert r.wealth[0].tolist() == pytest.approx([10, 15.12, 0, 0], abs=TOL)
    assert r.shortfall[0].tolist() == [False, True, True]


# ---------- Rules that must hold on every random path ----------
@pytest.fixture(scope="module")
def random_run():
    m = Market()
    fut = draw_futures(seed=2026, n_paths=500, n_years=80, market=m)
    return {k: simulate(TEACHER_FAMILY, rule, m, PAY_GROWS, fut) for k, rule in BASELINES.items()}


def test_no_borrowing_and_no_negative_spending(random_run):
    for r in random_run.values():
        available = r.wealth[:, :-1] + r.income
        assert (r.consumption >= 0).all()
        assert (r.consumption <= available + 1e-9).all()
        assert (r.wealth >= -1e-9).all()


def test_stock_weights_between_zero_and_one(random_run):
    for r in random_run.values():
        assert ((r.equity_weight >= 0) & (r.equity_weight <= 1)).all()


def test_same_seed_same_result():
    m = Market()
    a = simulate(TEACHER_FAMILY, BASELINES["steady"], m, PAY_GROWS, draw_futures(7, 200, 80, m))
    b = simulate(TEACHER_FAMILY, BASELINES["steady"], m, PAY_GROWS, draw_futures(7, 200, 80, m))
    c = simulate(TEACHER_FAMILY, BASELINES["steady"], m, PAY_GROWS, draw_futures(8, 200, 80, m))
    np.testing.assert_array_equal(a.wealth, b.wealth)
    assert not np.array_equal(a.wealth, c.wealth)


def test_future_shocks_do_not_change_earlier_decisions():
    """Changing returns from year k onward must leave every decision before year k unchanged."""
    m = Market()
    fut = draw_futures(11, 100, 80, m)
    k = 10
    changed = fut.equity_returns.copy()
    changed[:, k:] = -0.5     # a crash in every later year
    fut2 = type(fut)(equity_returns=changed, income_z=fut.income_z)

    a = simulate(TEACHER_FAMILY, BASELINES["age"], m, PAY_GROWS, fut)
    b = simulate(TEACHER_FAMILY, BASELINES["age"], m, PAY_GROWS, fut2)
    # Spending in year k is chosen before year k's return is known.
    np.testing.assert_array_equal(a.consumption[:, : k + 1], b.consumption[:, : k + 1])
    np.testing.assert_array_equal(a.wealth[:, : k + 1], b.wealth[:, : k + 1])
    assert not np.array_equal(a.wealth[:, k + 1], b.wealth[:, k + 1])


def test_flat_pay_has_no_randomness_in_income():
    m = Market()
    r = simulate(TEACHER_FAMILY, BASELINES["steady"], m, PAY_FLAT, draw_futures(1, 50, 80, m))
    working = r.ages < TEACHER_FAMILY.retire_age
    assert np.allclose(r.income[:, working], TEACHER_FAMILY.income)


def test_summary_interval_contains_estimate(random_run):
    s = summarize(TEACHER_FAMILY, random_run["steady"])
    lo, hi = s["share_paths_short_ci"]
    assert lo <= s["share_paths_short"] <= hi


def test_every_example_household_respects_the_budget():
    m = Market()
    fut = draw_futures(3, 200, 80, m)
    for _, _, h in EXAMPLE_HOUSEHOLDS.values():
        for rule in BASELINES.values():
            r = simulate(h, rule, m, PAY_GROWS, fut)
            assert (r.consumption <= r.wealth[:, :-1] + r.income + 1e-9).all()
            assert (r.wealth >= -1e-9).all()


def test_need_protection_saves_less_when_saving_would_cut_below_need():
    """Hand check. Pay 100, need 95, save 10%: the rule asks for 90, but need protection
    keeps spending at 95 and saves 5. With protection off, spending is 90 (a shortfall)."""
    h = Household(age=40, service_start_age=40, retire_age=42, income=100.0, partner_income=0.0,
                  wealth=0.0, spending_need=95.0, need_per_child=0.0, children=0)
    m = Market(end_age=40, safe_return=0.0)
    fut = fixed_futures([0.0])
    on = simulate(h, Rule("on", 0.10, 0.0, 0.04), m, PAY_FLAT, fut)
    off = simulate(h, Rule("off", 0.10, 0.0, 0.04, protect_need=False), m, PAY_FLAT, fut)
    assert on.consumption[0, 0] == pytest.approx(95.0)
    assert on.wealth[0, 1] == pytest.approx(5.0)
    assert not on.shortfall[0, 0]
    assert off.consumption[0, 0] == pytest.approx(90.0)
    assert off.shortfall[0, 0]
