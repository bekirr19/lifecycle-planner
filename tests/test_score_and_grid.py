"""Hand-checked score, tiny-grid search, and income non-anticipativity tests.

Success criteria verified here:
- Tiny hand-checked grid matches grid_search best score within 1e-8.
- Concave utility prefers smoother consumption over volatile consumption with the same mean.
- Zero consumption is handled cleanly via the explicit floor.
- Changing future income shocks never alters earlier consumption or wealth decisions.
"""
import math

import numpy as np
import pytest

from lifecycle_sim import (
    BASELINES,
    PAY_FLAT,
    PAY_GROWS,
    TEACHER_FAMILY,
    Household,
    Market,
    Rule,
    draw_futures,
    fixed_futures,
    simulate,
)
from lifecycle_sim.score import (
    ScoreConfig,
    crra_utility,
    grid_search,
    score_result,
)


def _hand_score_log(consumption: list[float], beta: float) -> float:
    return sum((beta ** t) * math.log(c) for t, c in enumerate(consumption))


def test_hand_checked_tiny_grid_matches_within_1e_8():
    """Exhaustive 2x2x2 hand-checked tiny grid on the 3-year Example 1 household."""
    h = Household(
        age=60, service_start_age=30, retire_age=62, income=100.0, partner_income=0.0,
        wealth=50.0, spending_need=70.0, need_per_child=0.0, children=0,
    )
    m = Market(end_age=62, safe_return=0.02)
    fut = fixed_futures([0.10, -0.20, 0.05])
    cfg = ScoreConfig(gamma=1.0, beta=0.95, c_floor=1.0, bequest_weight=0.0, c_ref=1.0)

    # Hand-calculated consumption paths for all 8 combinations of
    # saving_rate in {0.10, 0.20}, equity_share in {0.0, 0.50}, withdrawal_rate in {0.04, 0.10}.
    # Pension at age 62: 32 * 0.02 * 0.70 * 100 = 44.8.
    hand_consumptions = {
        (0.10, 0.0, 0.04): [90.0, 90.0, 44.8 + 0.04 * 72.624],
        (0.10, 0.0, 0.10): [90.0, 90.0, 44.8 + 0.10 * 72.624],
        (0.10, 0.5, 0.04): [90.0, 90.0, 44.8 + 0.04 * 66.976],
        (0.10, 0.5, 0.10): [90.0, 90.0, 44.8 + 0.10 * 66.976],
        (0.20, 0.0, 0.04): [80.0, 80.0, 44.8 + 0.04 * 93.228],
        (0.20, 0.0, 0.10): [80.0, 80.0, 44.8 + 0.10 * 93.228],
        (0.20, 0.5, 0.04): [80.0, 80.0, 44.8 + 0.04 * 85.722],
        (0.20, 0.5, 0.10): [80.0, 80.0, 44.8 + 0.10 * 85.722],
    }
    hand_scores = {k: _hand_score_log(c, cfg.beta) for k, c in hand_consumptions.items()}
    expected_best_key = max(hand_scores, key=hand_scores.get)
    expected_best_score = hand_scores[expected_best_key]

    gs = grid_search(
        household=h,
        market=m,
        pay=PAY_FLAT,
        futures=fut,
        saving_rates=[0.10, 0.20],
        equity_shares=[0.0, 0.5],
        withdrawal_rates=[0.04, 0.10],
        cfg=cfg,
    )

    assert gs.n_evaluated == 8
    best = gs.best
    assert (best.rule.saving_rate, best.rule.equity_share, best.rule.withdrawal_rate) == expected_best_key
    assert best.score == pytest.approx(expected_best_score, abs=1e-8)

    # Verify every single candidate in the tiny grid matches hand calculation within 1e-8.
    for cand in gs.candidates:
        key = (cand.rule.saving_rate, cand.rule.equity_share, cand.rule.withdrawal_rate)
        assert cand.score == pytest.approx(hand_scores[key], abs=1e-8)


def test_crra_gamma_two_matches_closed_form_and_is_concave():
    """For gamma=2, u(c) = 1 - 1/c. Concavity rewards smooth spending over volatile spending."""
    cfg = ScoreConfig(gamma=2.0, beta=1.0, c_floor=1.0, c_ref=1.0)
    vals = np.array([10.0, 50.0, 100.0])
    expected = 1.0 - 1.0 / vals
    assert crra_utility(vals, cfg).tolist() == pytest.approx(expected.tolist(), abs=1e-12)

    smooth = crra_utility(np.array([50.0, 50.0]), cfg).mean()
    volatile = crra_utility(np.array([20.0, 80.0]), cfg).mean()
    assert smooth > volatile

    # Constant 900k spending must have certainty-equivalent consumption == 900k exactly.
    h = Household(
        age=60, service_start_age=30, retire_age=63, income=900.0, partner_income=0.0,
        wealth=0.0, spending_need=700.0, need_per_child=0.0, children=0,
    )
    m = Market(end_age=62, safe_return=0.0)
    const_rule = Rule("const", saving_rate=0.0, equity_share=0.0, withdrawal_rate=0.0)
    res = simulate(h, const_rule, m, PAY_FLAT, fixed_futures([0.0, 0.0, 0.0]))
    s = score_result(res, ScoreConfig(gamma=2.0, beta=0.97, c_floor=1.0, bequest_weight=0.0))
    assert s.certainty_equivalent == pytest.approx(900.0, abs=1e-9)


def test_high_risk_aversion_still_tells_rules_apart():
    """At gamma=8 the scores used to round to one value, so the search returned its first rule."""
    cfg = ScoreConfig(gamma=8.0)
    low, high = crra_utility(np.array([700.0, 1000.0]), cfg)
    assert high > low

    gs = grid_search(
        TEACHER_FAMILY, Market(), PAY_GROWS, draw_futures(2026, 200, 95, Market()),
        saving_rates=[0.0, 0.05, 0.10, 0.15], equity_shares=[None], withdrawal_rates=[0.04],
        cfg=cfg, glide_starts=[80, 100, 120],
    )
    assert len({c.score for c in gs.candidates}) == gs.n_evaluated
    assert gs.best.rule.saving_rate > 0
    assert 500 < gs.best.certainty_equivalent < 2000


@pytest.mark.parametrize("gamma", [1.0, 2.0, 5.0])
def test_spending_unit_does_not_change_ranking_or_certainty_equivalent(gamma):
    fut = draw_futures(2026, 200, 95, Market())
    runs = [
        grid_search(
            TEACHER_FAMILY, Market(), PAY_GROWS, fut,
            saving_rates=[0.0, 0.10, 0.20], equity_shares=[None], withdrawal_rates=[0.04],
            cfg=ScoreConfig(gamma=gamma, c_ref=c_ref), glide_starts=[80, 120],
        )
        for c_ref in (1.0, 1000.0)
    ]
    order = [[(c.rule.saving_rate, c.rule.glide_start) for c in r.candidates] for r in runs]
    assert order[0] == order[1]
    ces = [[c.certainty_equivalent for c in r.candidates] for r in runs]
    assert ces[0] == pytest.approx(ces[1], rel=1e-3)


def test_zero_consumption_uses_floor_and_bequest_weight_adds_terminal_term():
    h = Household(
        age=60, service_start_age=60, retire_age=61, income=100.0, partner_income=0.0,
        wealth=0.0, spending_need=50.0, need_per_child=0.0, children=0,
    )
    m = Market(end_age=61, safe_return=0.0)
    # Year 0: save 100% -> C0 = 0, W1 = 100.
    # Year 1: pension = 1*0.02*0.70*100 = 1.4, withdraw 0% -> C1 = 1.4, W2 = 100.
    # protect_need is off so the rule really spends nothing in year 0.
    rule = Rule("all-save", saving_rate=1.0, equity_share=0.0, withdrawal_rate=0.0, protect_need=False)
    res = simulate(h, rule, m, PAY_FLAT, fixed_futures([0.0, 0.0]))

    cfg_no_bequest = ScoreConfig(gamma=1.0, beta=0.95, c_floor=1.0, bequest_weight=0.0, c_ref=1.0)
    s0 = score_result(res, cfg_no_bequest)
    # u(0) -> ln(1.0) = 0, u(1.4) = ln(1.4)
    expected_no_bequest = 0.0 + 0.95 * math.log(1.4)
    assert s0.mean == pytest.approx(expected_no_bequest, abs=1e-12)

    cfg_bequest = ScoreConfig(gamma=1.0, beta=0.95, c_floor=1.0, bequest_weight=0.5, c_ref=1.0)
    s1 = score_result(res, cfg_bequest)
    expected_bequest = expected_no_bequest + 0.5 * (0.95 ** 2) * math.log(100.0)
    assert s1.mean == pytest.approx(expected_bequest, abs=1e-12)


def test_future_income_shocks_do_not_change_earlier_decisions():
    """Changing income shocks from year k+1 onward must not alter year 0..k decisions."""
    m = Market()
    fut = draw_futures(19, 100, 80, m)
    k = 8
    changed_z = fut.income_z.copy()
    changed_z[:, k + 1 :] = -4.0
    fut2 = type(fut)(equity_returns=fut.equity_returns, income_z=changed_z)

    a = simulate(TEACHER_FAMILY, BASELINES["steady"], m, PAY_GROWS, fut)
    b = simulate(TEACHER_FAMILY, BASELINES["steady"], m, PAY_GROWS, fut2)

    np.testing.assert_array_equal(a.income[:, : k + 1], b.income[:, : k + 1])
    np.testing.assert_array_equal(a.consumption[:, : k + 1], b.consumption[:, : k + 1])
    np.testing.assert_array_equal(a.wealth[:, : k + 2], b.wealth[:, : k + 2])
    assert not np.array_equal(a.income[:, k + 1], b.income[:, k + 1])


def test_api_simulate_exposes_equity_weights_and_draft_score():
    from fastapi.testclient import TestClient
    from api.main import app

    client = TestClient(app)
    res = client.post("/simulate", json={"n_paths": 100, "seed": 2026})
    assert res.status_code == 200
    body = res.json()
    assert "score_config" in body
    assert body["score_config"]["gamma"] == pytest.approx(2.0)

    for key, rule_data in body["rules"].items():
        n_years = len(rule_data["need"])
        assert len(rule_data["equity_weight"]) == n_years
        assert all(0.0 <= w <= 1.0 for w in rule_data["equity_weight"])
        summary = rule_data["summary"]
        assert summary["draft_score_low"] <= summary["draft_score"] <= summary["draft_score_high"]
        assert summary["draft_ce_low"] <= summary["draft_ce"] <= summary["draft_ce_high"]
        assert summary["draft_ce"] > 0
        if key == "age":
            # Age-based glide path decreases monotonically as age increases.
            assert rule_data["equity_weight"][0] > rule_data["equity_weight"][-1]

