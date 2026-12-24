"""Tests for the teacher career path, the evidence list and the Research endpoints."""
from dataclasses import replace

import numpy as np
import pytest
from fastapi.testclient import TestClient

from api.main import app
from lifecycle_sim import (
    BASELINES, DUAL_EARNER_FAMILY, PAY_CAREER, PAY_CIVIL, PAY_FLAT, PAY_PUBLIC, TEACHER_FAMILY, Household, Market,
    draw_futures, expected_pay, fixed_futures, past_pay, simulate,
)
from lifecycle_sim.career import (
    grade_and_step, job_index, job_pay, pay_at, public_index, teacher_index, teacher_pay,
)
from lifecycle_sim.evidence import OECD_TEACHER_PAY, PARAMETERS, SOURCES
from lifecycle_sim.explain import merton_share
from lifecycle_sim.params import basic_need

M = Market()
client = TestClient(app)


def test_pay_items_match_the_published_payslip():
    # memurlar.net, teacher at grade 1/1, July 2026, shown without seniority pay:
    # gross 86,847.67 TL; pension 4,643.20 + health 2,579.55 on a base of 51,591.09; stamp 408.70.
    p = teacher_pay(22, titles=False)
    assert (p.grade, p.step) == (1, 1)
    assert p.gross - p.seniority_pay == pytest.approx(86847.67, abs=0.05)
    social_base = p.indicator_pay + p.base_pay + p.service_pay
    assert social_base * 0.14 == pytest.approx(4643.20 + 2579.55, abs=0.05)
    assert 0.00759 * (p.gross - p.seniority_pay - 33030) == pytest.approx(408.70, abs=0.5)


def test_grades_follow_the_law():
    assert grade_and_step(0) == (9, 1)
    assert grade_and_step(3) == (8, 1)
    assert grade_and_step(8) == (6, 1)     # 8 steps + 1 bonus step = 9 steps = 3 grades
    assert grade_and_step(12) == (5, 2)
    assert grade_and_step(23) == (1, 2)
    assert grade_and_step(24) == (1, 4)    # 24 steps + 3 bonus steps = 27
    assert grade_and_step(40) == (1, 4)


def test_titles_add_the_published_amounts():
    # Published title pay, July 2026: 7,483.68 (specialist, grades 3-9), 17,960.83 (head teacher, grades 1-2).
    assert teacher_pay(12).title_pay == pytest.approx(7483.68, abs=0.01)
    assert teacher_pay(9).title_pay == 0
    assert teacher_pay(20).title_pay == pytest.approx(17960.83, abs=0.02)


def test_pay_never_falls_and_stops_rising_at_the_top():
    idx = [teacher_index(y) for y in range(43)]
    assert all(b >= a for a, b in zip(idx, idx[1:]))
    assert idx[25] == idx[42]


def test_teacher_scale_brackets_the_oecd_ratio():
    # OECD: top of scale / start = 1.295. Without titles we are below it, with titles above it.
    oecd = OECD_TEACHER_PAY["top"] / OECD_TEACHER_PAY["0"]
    top = lambda titles: teacher_pay(30, titles).gross / teacher_pay(0, titles).gross
    assert top(False) < oecd < top(True)


def test_example_teacher_pay_matches_the_career_table():
    family_allowance = 4763
    assert (teacher_pay(12).net + family_allowance) * 12 / 1000 == pytest.approx(TEACHER_FAMILY.income, abs=1)


# Published pay at step 1 of grades 9, 8, ..., 1 after 0, 3, ..., 24 years, July 2026, single person.
# Net pay there is after the 3% automatic private pension, which we leave out of our net pay.
CLERK_GROSS = (73278.59, 73436.14, 73601.57, 74531.12, 74743.81, 78666.83, 79399.44, 81991.18, 83290.97)
CLERK_NET = (66997.63, 67126.92, 67262.93, 68155.06, 68329.35, 71810.93, 72413.41, 74799.18, 75868.13)
NURSE_NET = (74423.51, 76366.98, 77375.98, 77784.02, 78088.61, 80512.66, 80856.55, 83631.21, 84675.17)


def net_after_private_pension(p):
    return p.net - 0.03 * (p.indicator_pay + p.base_pay + p.seniority_pay + p.service_pay)


@pytest.mark.parametrize("i", range(9))
def test_clerk_and_nurse_pay_match_the_published_tables(i):
    clerk, nurse = (pay_at(job, 3 * i, 9 - i, 1) for job in ("clerk", "nurse"))
    assert clerk.gross == pytest.approx(CLERK_GROSS[i], abs=0.05)
    assert net_after_private_pension(clerk) == pytest.approx(CLERK_NET[i], abs=2)
    assert net_after_private_pension(nurse) == pytest.approx(NURSE_NET[i], abs=2)


def test_nurse_start_matches_the_published_payslip():
    assert job_pay("nurse", 0).gross == pytest.approx(81735.93, abs=0.05)


def test_only_teachers_get_titles():
    assert job_pay("clerk", 25).title_pay == job_pay("nurse", 25).title_pay == 0
    assert job_pay("clerk", 7).title == "Clerk"


def test_example_clerk_and_nurse_are_at_the_grade_of_their_service_years():
    d = DUAL_EARNER_FAMILY
    years = d.age - d.service_start_age
    assert grade_and_step(years) == (7, 2)
    child_allowance = 788
    assert (job_pay("clerk", years).net + child_allowance) * 12 / 1000 == pytest.approx(d.income, abs=1)
    assert job_pay("nurse", years).net * 12 / 1000 == pytest.approx(d.partner_income, abs=1)


def test_partners_follow_their_own_job():
    d = DUAL_EARNER_FAMILY
    want = sum(pay * job_index(job, 17) / job_index(job, 7)
               for pay, job in ((d.income, "clerk"), (d.partner_income, "nurse")))
    assert expected_pay(d, PAY_CIVIL, 10) == pytest.approx(want)


def test_need_depends_on_family_size_and_not_on_pay():
    # 33.521 x 12 x 1.4233 x 0.415 = 237.60 per equivalent adult.
    assert basic_need(1.0) == pytest.approx(237.60, abs=0.01)
    t, d = TEACHER_FAMILY, DUAL_EARNER_FAMILY
    assert (t.spending_need, t.need_per_child) == (d.spending_need, d.need_per_child) == (356.0, 71.0)


def test_expected_pay_starts_at_the_users_pay_and_follows_the_index():
    h = TEACHER_FAMILY
    assert expected_pay(h, PAY_CAREER, 0) == pytest.approx(h.income)
    assert expected_pay(h, PAY_CAREER, 8) == pytest.approx(h.income * teacher_index(20) / teacher_index(12))
    assert expected_pay(h, PAY_CAREER, -12) == pytest.approx(h.income / teacher_index(12))
    d = DUAL_EARNER_FAMILY
    assert expected_pay(d, PAY_PUBLIC, 10) == pytest.approx(
        (d.income + d.partner_income) * public_index(40) / public_index(30))


def test_pension_uses_the_lower_pay_of_past_years():
    h = replace(TEACHER_FAMILY)
    total, years = past_pay(h, PAY_CAREER)
    assert years == 12 and total < 12 * h.income
    assert past_pay(h, PAY_FLAT) == (pytest.approx(12 * h.income), 12)


def test_career_pension_by_hand():
    # Works one year at the entry grade, then retires: pension 1 x 2% x 70% x 100 = 1.4.
    h = Household(age=23, service_start_age=23, retire_age=24, income=100.0, partner_income=0.0,
                  wealth=0.0, spending_need=0.0, need_per_child=0.0, children=0)
    r = simulate(h, BASELINES["steady"], Market(end_age=24), replace(PAY_CAREER, shock_vol=0.0),
                 fixed_futures([0.0, 0.0]))
    assert r.income[0].tolist() == pytest.approx([100.0, 1.4])


def test_merton_share_by_hand():
    assert merton_share(M, 2.0) == pytest.approx((0.04 - 0.02) / (2 * 0.24 ** 2))


def test_every_parameter_has_an_owner_and_known_sources():
    for p in PARAMETERS:
        assert p["kind"] in {"law", "published", "assumption", "input"}
        assert set(p["sources"]) <= set(SOURCES)
        if p["kind"] in {"law", "published"}:
            assert p["sources"], p["name"]


@pytest.mark.parametrize("scenario", ["career", "civil", "public", "grow", "flat"])
def test_explain_reproduces_the_budget_equation(scenario):
    d = client.post("/explain", json={"pay_scenario": scenario, "n_paths": 50, "path": 3}).json()
    rows = d["future"]["rows"]
    for a, b in zip(rows, rows[1:]):
        assert a["end"] == pytest.approx(b["start"])
    for x in rows:
        assert x["end"] == pytest.approx((x["start"] + x["income"] - x["spend"]) * (1 + x["portfolio_return"]))
    assert sum(c["chosen"] for c in d["candidates"]) == 1
    assert ("grade" in d["career"][0]) == (scenario in ("career", "civil"))


def test_explain_agrees_with_the_recommendation():
    body = {"pay_scenario": "career", "n_paths": 100}
    rec = client.post("/recommend", json=body).json()
    ex = client.post("/explain", json=body).json()
    chosen = next(c for c in ex["candidates"] if c["chosen"])
    assert chosen["saving_rate"] == rec["rule"]["saving_rate"]
    assert chosen["glide_start"] == rec["rule"]["glide_start"]
    base = client.post("/sensitivity", json=body).json()["rows"][0]
    assert base["saving_rate"] == rec["rule"]["saving_rate"]
    assert base["wealth_at_retirement"] == pytest.approx(rec["retirement"]["wealth_p50"])


def test_explain_rejects_an_unknown_path_and_evidence_is_served():
    assert client.post("/explain", json={"n_paths": 10, "path": 10}).status_code == 422
    e = client.get("/evidence").json()
    assert len(e["parameters"]) == len(PARAMETERS) and len(e["teacher_scale"]) == 31


def test_already_retired_household_plan_matches_the_simulator():
    h = Household(age=66, service_start_age=25, retire_age=65, income=500.0, partner_income=0.0,
                  wealth=1000.0, spending_need=300.0, need_per_child=0.0, children=0)
    from lifecycle_sim.recommend import this_year_plan
    rule = BASELINES["age"]
    plan = this_year_plan(h, rule, M, PAY_CAREER)
    r = simulate(h, rule, M, PAY_CAREER, draw_futures(1, 10, 80, M))
    assert np.allclose(r.income[:, 0], plan.income)
