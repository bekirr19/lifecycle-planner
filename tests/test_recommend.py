"""Tests for the "this year" recommendation (model decisions 5 and 6)."""
from dataclasses import asdict, replace

import pytest
from fastapi.testclient import TestClient

from api.main import app
from lifecycle_sim import PAY_FLAT, PAY_GROWS, TEACHER_FAMILY, Household, Market, Rule, draw_futures
from lifecycle_sim.recommend import (
    SEARCH_GLIDE_STARTS, SEARCH_SAVING_RATES, fresh_seed, recommend, search_rules, this_year_plan,
)
from lifecycle_sim.score import grid_search

M = Market()
client = TestClient(app)


def test_glide_start_shifts_the_age_based_stock_share():
    assert Rule("a", 0.1, None, 0.04).equity_weight(35) == pytest.approx(0.65)
    assert Rule("b", 0.1, None, 0.04, glide_start=120).equity_weight(35) == pytest.approx(0.85)
    assert Rule("c", 0.1, None, 0.04, glide_start=120).equity_weight(10) == 1.0   # capped
    assert Rule("d", 0.1, None, 0.04, glide_start=80).equity_weight(85) == 0.0    # floored
    assert Rule("e", 0.1, 0.3, 0.04, glide_start=120).equity_weight(35) == 0.3    # fixed share ignores it


def test_grid_search_tries_each_glide_start():
    fut = draw_futures(1, 50, 80, M)
    gs = grid_search(TEACHER_FAMILY, M, PAY_FLAT, fut, [0.05, 0.1], [None, 0.5], [0.04],
                     glide_starts=(90, 110))
    assert gs.n_evaluated == 2 * 3
    starts = {c.rule.glide_start for c in gs.candidates if c.rule.equity_share is None}
    assert starts == {90, 110}


def test_recommendation_is_best_score_among_rules_that_rarely_fall_short():
    fut = draw_futures(7, 300, 80, M)
    rec = recommend(TEACHER_FAMILY, M, PAY_GROWS, fut)
    assert rec.search.n_evaluated == len(search_rules()) == 80
    feasible = [c for c in rec.search.candidates if c.share_paths_short <= 0.05]
    assert rec.constraint_met and rec.n_feasible == len(feasible)
    best = max(feasible, key=lambda c: c.score)
    assert rec.rule.id == best.rule.id
    assert rec.rule.equity_share is None        # risk always falls as retirement nears
    assert rec.rule.withdrawal_rate == 0.04     # decision 12


def test_when_no_rule_qualifies_the_least_short_one_is_chosen():
    fut = draw_futures(7, 200, 80, M)
    rec = recommend(TEACHER_FAMILY, M, PAY_GROWS, fut, max_short_share=-1.0)
    assert not rec.constraint_met and rec.n_feasible == 0
    least = min(c.share_paths_short for c in rec.search.candidates)
    chosen = next(c for c in rec.search.candidates if c.rule.id == rec.rule.id)
    assert chosen.share_paths_short == least


def test_this_year_plan_by_hand():
    # Teacher family: pay 1,041k, need 356 + 2 x 71 + rent 349 = 847k plus public transport. Save 5%: 52.05k, spend 988.95k.
    # Savings after: 300 + 52.05 = 352.05k; stocks (120 - 35)% = 85% -> 299.24k, bonds 52.81k.
    p = this_year_plan(TEACHER_FAMILY, Rule("r", 0.05, None, 0.04, glide_start=120), M)
    assert p.working and p.need == pytest.approx(847.0 + 55.306, abs=0.01)
    assert p.save == pytest.approx(52.05) and p.spend == pytest.approx(988.95)
    assert not p.need_guard_binding
    assert p.equity == pytest.approx(0.85 * 352.05) and p.bonds == pytest.approx(0.15 * 352.05)


def test_this_year_plan_need_guard_lowers_saving():
    # Pay 1,000k, need 950k: a 20% rule would leave 800k, so saving is cut to 50k (5%).
    h = Household(age=40, service_start_age=25, retire_age=65, income=1000.0, partner_income=0.0,
                  wealth=0.0, spending_need=950.0, need_per_child=0.0, children=0)
    p = this_year_plan(h, Rule("r", 0.20, None, 0.04), M)
    assert p.need_guard_binding
    assert p.save == pytest.approx(50.0) and p.saving_rate_used == pytest.approx(0.05)
    assert p.equity == pytest.approx(0.60 * 50.0)


def test_this_year_plan_after_retiring_withdraws():
    # Retired at 65 after 40 years: pension 0.80 x 0.70 x 500 = 280k; withdraw 4% of 1,000k = 40k.
    h = Household(age=66, service_start_age=25, retire_age=65, income=500.0, partner_income=0.0,
                  wealth=1000.0, spending_need=300.0, need_per_child=0.0, children=0)
    p = this_year_plan(h, Rule("r", 0.10, None, 0.04), M)
    assert not p.working
    assert p.income == pytest.approx(280.0) and p.spend == pytest.approx(320.0)
    assert p.save == pytest.approx(-40.0) and p.savings_after == pytest.approx(960.0)


def test_recommend_endpoint():
    body = {"household": asdict(TEACHER_FAMILY), "n_paths": 200}
    res = client.post("/recommend", json=body)
    assert res.status_code == 200
    data = res.json()
    plan = data["this_year"]
    assert plan["save"] + plan["spend"] == pytest.approx(plan["income"])
    assert plan["equity"] + plan["bonds"] == pytest.approx(plan["savings_after"])
    assert set(data["comparison"]) == {"recommended", "steady", "age", "cautious"}
    # Reported numbers come from fresh futures, not the ones the search used.
    assert data["search"]["fresh_seed"] == fresh_seed(2026) != data["search"]["search_seed"]
    ret = data["retirement"]
    assert ret["wealth_p5"] <= ret["wealth_p50"] <= ret["wealth_p95"]
    assert data["comparison"]["recommended"]["summary"] == data["bands"]["summary"]
    assert client.post("/recommend", json=body).json() == data   # reproducible


def test_recommend_rejects_bad_inputs():
    bad = replace(TEACHER_FAMILY, retire_age=30)
    assert client.post("/recommend", json={"household": asdict(bad)}).status_code == 422


def test_recommend_returns_all_grid_candidates_trace_and_supports_overrides():
    res = client.post(
        "/recommend",
        json={
            "household": asdict(TEACHER_FAMILY),
            "n_paths": 150,
            "max_short_share": 0.10,
            "overrides": {"score": {"beta": 0.99, "bequest_weight": 1.0}},
        },
    )
    assert res.status_code == 200
    data = res.json()
    candidates = data["search"]["candidates"]
    assert len(candidates) == len({c["id"] for c in candidates}) == 80
    flat = [c for c in candidates if c["saving_kind"] == "flat"]
    assert len(flat) == len(SEARCH_SAVING_RATES) * len(SEARCH_GLIDE_STARTS)
    selected = [c for c in candidates if c["selected"]]
    assert len(selected) == 1
    assert selected[0]["id"] == data["rule"]["id"]
    assert selected[0]["saving_rate"] == data["rule"]["saving_rate"]
    assert selected[0]["glide_start"] == data["rule"]["glide_start"]
    assert data["score_config"]["beta"] == 0.99
    assert data["search"]["max_short_share"] == 0.10

    trace = data["deterministic_trace"]
    assert len(trace) == data["market"]["end_age"] - TEACHER_FAMILY.age + 1
    # Verify exact Equation 1 consistency on every single row of the audit ledger.
    for row in trace:
        assert row["invested"] == pytest.approx(row["wealth_start"] + row["income"] - row["consumption"])
        assert row["wealth_end"] == pytest.approx(row["invested"] * (1.0 + row["portfolio_return"]))
