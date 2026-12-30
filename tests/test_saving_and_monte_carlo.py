"""Tests for saving that changes over time (ramp, surplus) and the /monte-carlo endpoint."""
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, replace

import numpy as np
import pytest
from fastapi.testclient import TestClient

import api.main as api_main
from lifecycle_sim import (
    DUAL_EARNER_FAMILY, PAY_CAREER, PAY_FLAT, TEACHER_FAMILY, Household, Market, Rule, draw_futures,
    fixed_futures, saving_rates, simulate,
)
from lifecycle_sim.explain import histogram
from lifecycle_sim.recommend import recommend, saving_rate_today, search_rules, this_year_plan
from lifecycle_sim.rules import career_share

M = Market()
client = TestClient(api_main.app)

RAMP = Rule("ramp", 0.0, 0.0, 0.04, saving_kind="ramp", saving_rate_end=0.20)
RAMP_5_20 = Rule("ramp", 0.05, 0.0, 0.04, saving_kind="ramp", saving_rate_end=0.20)
HALF_OF_SURPLUS = Rule("surplus", 0.0, 0.0, 0.04, saving_kind="surplus", surplus_share=0.50)


def three_year_family(**changes) -> Household:
    """Works at 60, 61 and 62, pay 100, need 60, no savings."""
    return replace(Household(age=60, service_start_age=60, retire_age=63, income=100.0, partner_income=0.0,
                             wealth=0.0, spending_need=60.0, need_per_child=0.0, children=0), **changes)


# ---------- Saving families, by hand ----------
def test_ramp_by_hand():
    # Three working years, 0% to 20%: rates 0%, 10%, 20%, so savings 0, 10, 30 with no returns.
    r = simulate(three_year_family(), RAMP, Market(end_age=63, safe_return=0.0), PAY_FLAT, fixed_futures([0.0] * 4))
    assert r.consumption[0, :3].tolist() == pytest.approx([100.0, 90.0, 80.0])
    assert r.wealth[0, :4].tolist() == pytest.approx([0.0, 0.0, 10.0, 30.0])
    assert saving_rates(three_year_family(), r)[0].tolist() == pytest.approx([0.0, 0.10, 0.20, 0.0])


def test_ramp_also_respects_the_need_guard():
    # Need 85: the last year asks for 20%, but only 15 is left above need.
    h = three_year_family(spending_need=85.0)
    r = simulate(h, RAMP, Market(end_age=63), PAY_FLAT, fixed_futures([0.0] * 4))
    assert r.consumption[0, :3].tolist() == pytest.approx([100.0, 90.0, 85.0])
    assert not r.shortfall[0, :3].any()


def test_career_share_by_hand():
    # Works from 23 to 64: 41 steps between the first and the last year. At 35: 12 / 41.
    assert [career_share(a, 23, 65) for a in (23, 35, 64)] == pytest.approx([0.0, 12 / 41, 1.0])
    assert career_share(20, 23, 65) == 0.0      # not started yet
    assert career_share(60, 60, 61) == 0.0      # a career of one year stays at the start


def test_asking_again_next_year_continues_the_same_ramp():
    fut = fixed_futures([0.0] * 80)
    now = saving_rates(TEACHER_FAMILY, simulate(TEACHER_FAMILY, RAMP_5_20, M, PAY_FLAT, fut))[0]
    next_year = replace(TEACHER_FAMILY, age=36)
    m = replace(M, child_years=M.child_years - 1)   # the children are a year older too
    later = saving_rates(next_year, simulate(next_year, RAMP_5_20, m, PAY_FLAT, fut))[0]
    assert later.tolist() == pytest.approx(now[1:].tolist())
    assert now[0] == pytest.approx(0.05 + 12 / 41 * 0.15)


def test_surplus_by_hand():
    # A child costs 20 in the first year only. Surplus 100 - 80 = 20, then 100 - 60 = 40: save half.
    h = three_year_family(need_per_child=20.0, children=1)
    r = simulate(h, HALF_OF_SURPLUS, Market(end_age=63, safe_return=0.0, child_years=1), PAY_FLAT,
                 fixed_futures([0.0] * 4))
    assert r.consumption[0, :3].tolist() == pytest.approx([90.0, 80.0, 80.0])
    assert r.wealth[0, :4].tolist() == pytest.approx([0.0, 10.0, 30.0, 50.0])


def test_surplus_saves_nothing_when_pay_is_below_need():
    spend = HALF_OF_SURPLUS.working_spending(np.array([50.0, 60.0, 100.0]), 60.0, 0.5)
    assert spend.tolist() == pytest.approx([50.0, 60.0, 80.0])


def test_incomplete_rules_are_rejected():
    with pytest.raises(ValueError):
        Rule("r", 0.0, None, 0.04, saving_kind="ramp")
    with pytest.raises(ValueError):
        Rule("r", 0.0, None, 0.04, saving_kind="surplus")


# ---------- The search ----------
def test_search_has_80_different_rules():
    rules = search_rules()
    assert Counter(r.saving_kind for r in rules) == {"flat": 35, "ramp": 25, "surplus": 20}
    assert len({r.id for r in rules}) == 80
    assert {"flat_0.10_g80", "ramp_0.05_0.20_g80", "surplus_0.50_g90"} <= {r.id for r in rules}


@pytest.mark.parametrize("h", [TEACHER_FAMILY, DUAL_EARNER_FAMILY, replace(TEACHER_FAMILY, income=950.0)])
def test_this_year_plan_matches_the_simulator_for_every_rule(h):
    fut = fixed_futures([0.0] * 80)
    for rule in search_rules():
        plan = this_year_plan(h, rule, M, PAY_FLAT)
        r = simulate(h, rule, M, PAY_FLAT, fut)
        assert plan.spend == pytest.approx(r.consumption[0, 0]), rule.id
        assert plan.savings_after == pytest.approx(r.wealth[0, 0] + r.income[0, 0] - r.consumption[0, 0])


def test_saving_rate_today():
    # Teacher family: 1,041 - 902.306 = 138.694 above need; half of it is 6.66% of pay.
    assert saving_rate_today(TEACHER_FAMILY, HALF_OF_SURPLUS, M) == pytest.approx(0.5 * 138.694 / 1041, abs=1e-5)
    assert saving_rate_today(TEACHER_FAMILY, RAMP_5_20, M) == pytest.approx(0.05 + 12 / 41 * 0.15)


def test_ranked_puts_allowed_rules_first_then_the_least_short():
    rec = recommend(TEACHER_FAMILY, M, PAY_CAREER, draw_futures(7, 200, 80, M))
    n = rec.n_feasible
    assert 0 < n < 80 and rec.ranked[0].rule.id == rec.rule.id
    assert all(c.share_paths_short <= 0.05 for c in rec.ranked[:n])
    scores = [c.score for c in rec.ranked[:n]]
    assert scores == sorted(scores, reverse=True)
    short = [c.share_paths_short for c in rec.ranked[n:]]
    assert short == sorted(short) and short[0] > 0.05


# ---------- /recommend ----------
def test_recommend_describes_the_saving_family():
    d = client.post("/recommend", json={"pay_scenario": "career", "n_paths": 200}).json()
    assert d["search"]["saving_families"] == ["flat", "ramp", "surplus"]
    used = {"flat": {"rate"}, "ramp": {"start", "end"}, "surplus": {"surplus_share"}}
    for c in [d["rule"], *d["search"]["candidates"]]:
        assert set(c["saving_params"]) == {"rate", "start", "end", "surplus_share"}
        assert {k for k, v in c["saving_params"].items() if v is not None} == used[c["saving_kind"]]
    bands = d["bands"]
    assert len(bands["saving_rate_by_age"]) == len(bands["need"])
    for age, rate in zip(bands["ages"], bands["saving_rate_by_age"]):
        assert 0 <= rate <= 1 and (age < 65 or rate == 0)


# ---------- /monte-carlo ----------
@pytest.fixture(scope="module")
def body():
    return {"pay_scenario": "career", "n_paths": 300}


@pytest.fixture(scope="module")
def mc(body):
    res = client.post("/monte-carlo", json=body)
    assert res.status_code == 200
    return res.json()


def test_monte_carlo_first_rule_is_the_recommendation(mc, body):
    rec = client.post("/recommend", json=body).json()
    assert mc["fresh_seed"] == rec["search"]["fresh_seed"]
    assert [t["rank"] for t in mc["top3"]] == [1, 2, 3]
    assert len({t["id"] for t in mc["top3"]}) == 3
    first = mc["top3"][0]
    assert first["id"] == rec["rule"]["id"]
    assert {k: v for k, v in first["bands"].items() if k != "name"} == {
        k: v for k, v in rec["bands"].items() if k != "name"}


def test_sample_paths_are_real_futures_of_the_first_rule(mc, body):
    s = mc["sample_paths"]
    assert len(s["paths"]) == 25 and s["ages"] == mc["top3"][0]["bands"]["ages"]
    assert Counter(p["tag"] for p in s["paths"]) == {"p5": 1, "median": 1, "p95": 1, "sample": 22}
    by_tag = {p["tag"]: p for p in s["paths"]}
    for tag in ("p5", "median", "p95"):
        assert by_tag[tag]["path_idx"] == s["highlights"][f"{tag}_idx"]
    p = by_tag["p5"]
    one = client.post("/monte-carlo", json=body | {"path": p["path_idx"]}).json()["selected_path"]
    assert [row["start"] for row in one["rows"]] == pytest.approx(p["wealth"][:-1])
    assert one["rows"][-1]["end"] == pytest.approx(p["wealth"][-1])
    assert one["wealth_at_retirement"] == pytest.approx(p["wealth_at_retirement"])
    assert one["shortfall_years"] == p["shortfall_years"]


def test_highlights_are_in_order_and_extremes_are_not_drawn(mc, body):
    marks = mc["sample_paths"]["highlights"]
    at_65 = [client.post("/monte-carlo", json=body | {"path": marks[k]}).json()["selected_path"]["wealth_at_retirement"]
             for k in ("min_idx", "p5_idx", "median_idx", "p95_idx", "max_idx")]
    assert at_65 == sorted(at_65)
    drawn = {p["path_idx"] for p in mc["sample_paths"]["paths"]}
    assert marks["min_idx"] not in drawn and marks["max_idx"] not in drawn


def test_selected_path_defaults_to_the_median_and_adds_up(mc):
    sel = mc["selected_path"]
    assert sel["path_idx"] == mc["sample_paths"]["highlights"]["median_idx"]
    for x in sel["rows"]:
        assert x["stock_share"] + x["bond_share"] == pytest.approx(1)
        assert x["end"] == pytest.approx((x["start"] + x["income"] - x["spend"]) * (1 + x["portfolio_return"]))
        if x["working"]:
            assert x["saving_rate_used"] == pytest.approx((x["income"] - x["spend"]) / x["income"])
        else:
            assert x["income_shock"] == 1.0 and x["saving_rate_used"] == 0.0


def test_pay_shock_explains_pay_in_the_selected_path(mc):
    first = mc["selected_path"]["rows"][0]
    assert first["income"] == pytest.approx(1041 * first["income_shock"])


def test_histograms_count_every_draw(mc):
    hist = mc["histograms"]
    draws = {"equity_returns": 300 * 56, "income_shocks": 300 * 30, "retirement_wealth": 300}
    for key, n in draws.items():
        assert sum(hist[key]["counts"]) == n
        assert len(hist[key]["edges"]) == len(hist[key]["counts"]) + 1
    assert hist["equity_returns"]["mean"] == pytest.approx(0.04, abs=0.01)
    assert hist["income_shocks"]["mean"] == pytest.approx(1.0, abs=0.002)
    assert hist["income_shocks"]["std"] == pytest.approx(0.02, abs=0.001)
    assert hist["retirement_wealth"]["p50"] == pytest.approx(mc["top3"][0]["bands"]["wealth_p50"][30])


def test_histogram_by_hand():
    # 0 to 10 in at most 5 bins: a step of 2, plus one bin for the largest value.
    d = histogram(np.arange(11), (50,), bins=5)
    assert d["edges"] == [0, 2, 4, 6, 8, 10, 12] and d["counts"] == [2, 2, 2, 2, 2, 1]
    assert d["mean"] == d["p50"] == 5
    assert histogram(np.ones(4))["counts"] == [4]


def test_top3_is_filled_up_when_no_rule_is_allowed(body):
    poor = asdict(replace(TEACHER_FAMILY, income=700.0))
    d = client.post("/monte-carlo", json=body | {"household": poor, "max_short_share": 0.0}).json()
    assert [t["feasible"] for t in d["top3"]] == [False] * 3


def test_changing_the_path_does_not_search_again(mc, body):
    before = api_main._search_cached.cache_info().misses, api_main._monte_carlo_cached.cache_info().misses
    d = client.post("/monte-carlo", json=body | {"path": 7}).json()
    client.post("/explain", json=body)
    after = api_main._search_cached.cache_info().misses, api_main._monte_carlo_cached.cache_info().misses
    assert before == after
    assert d["selected_path"]["path_idx"] == 7 and d["top3"] == mc["top3"]


@pytest.mark.parametrize("changes", [
    {"path": 300}, {"path": -1}, {"n_sample_paths": 4}, {"n_sample_paths": 61},
    {"household": {"age": 50, "retire_age": 45}},
])
def test_monte_carlo_rejects_bad_inputs(body, changes):
    assert client.post("/monte-carlo", json=body | changes).status_code == 422


@pytest.mark.parametrize("household, scenario", [
    ({"age": 65, "retire_age": 65}, "career"),            # already retired
    ({"age": 64, "retire_age": 65}, "flat"),              # one working year left, no pay shocks
    ({"income": 0, "partner_income": 0}, "career"),       # no pay at all
])
def test_monte_carlo_edge_households(household, scenario):
    res = client.post("/monte-carlo", json={"household": household, "pay_scenario": scenario, "n_paths": 10,
                                            "n_sample_paths": 60})
    assert res.status_code == 200
    d = res.json()
    assert 3 <= len(d["sample_paths"]["paths"]) <= 10
    assert len(d["top3"]) == 3


# ---------- Requests at the same time ----------
def test_heavy_requests_run_one_at_a_time():
    active, seen = [], []

    @api_main.one_at_a_time
    def work(i):
        active.append(i)
        time.sleep(0.01)
        seen.append(len(active))
        active.remove(i)
        return i

    with ThreadPoolExecutor(5) as pool:
        assert list(pool.map(work, range(5))) == list(range(5))
    assert seen == [1] * 5


def test_a_failed_request_does_not_block_the_next_one():
    assert client.post("/recommend", json={"household": {"age": 5}}).status_code == 422
    with pytest.raises(ValueError):
        api_main.one_at_a_time(lambda: int("x"))()
    assert api_main.one_at_a_time(lambda: 1)() == 1
