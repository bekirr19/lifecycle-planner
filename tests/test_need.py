"""Tests for the spending need: basics, rent, home loan and travel."""
from dataclasses import asdict, replace

import pytest
from fastapi.testclient import TestClient

from api.main import app
from lifecycle_sim import DUAL_EARNER_FAMILY, TEACHER_FAMILY, Household, Market, need_at, need_parts
from lifecycle_sim.params import CAR_COST, basic_need, loan_weight

M = Market()
client = TestClient(app)
OWNER = replace(TEACHER_FAMILY, housing="own", car=None)


def test_a_household_without_home_and_car_answers_keeps_the_old_need():
    h = Household(age=60, service_start_age=30, retire_age=65, income=100, partner_income=0,
                  wealth=50, spending_need=70, need_per_child=5, children=2)
    assert need_at(h, M, 0) == 80 and need_at(h, M, M.child_years) == 70


def test_rent_is_paid_in_every_year_and_owners_pay_none():
    renter = replace(OWNER, housing="rent", rent=240.0)
    for t in (0, 20, 50):
        assert need_at(renter, M, t) - need_at(OWNER, M, t) == pytest.approx(240.0)
    assert need_parts(replace(OWNER, rent=240.0), M, 0)["home"] == 0   # rent typed earlier is ignored


def test_home_loan_shrinks_with_inflation_and_ends():
    h = replace(OWNER, housing="mortgage", mortgage_payment=100.0, mortgage_years=3)
    home = [need_parts(h, M, t)["home"] for t in range(5)]
    assert home == pytest.approx([100.0, 100 / 1.2411, 100 / (1.2411 * 1.1858), 0.0, 0.0])
    assert loan_weight(6) == pytest.approx(loan_weight(5) / 1.1232)


def test_car_costs_the_same_for_every_family_and_transit_depends_on_size():
    assert CAR_COST == 128.0
    assert need_parts(replace(OWNER, car=True), M, 40)["travel"] == CAR_COST
    # 33.521 x 12 x 1.4233 x 4.6% = 26.34 per equivalent adult; 2.1 with two children, then 1.5.
    transit = replace(OWNER, car=False)
    assert need_parts(transit, M, 0)["travel"] == pytest.approx(basic_need(2.1, 0.046)) == pytest.approx(55.31, abs=0.01)
    assert need_parts(transit, M, M.child_years)["travel"] == pytest.approx(39.50, abs=0.01)


def test_api_returns_the_parts_and_they_add_up():
    for h in (TEACHER_FAMILY, DUAL_EARNER_FAMILY):
        d = client.post("/recommend", json={"household": asdict(h), "n_paths": 50}).json()
        assert sum(d["this_year"]["need_parts"].values()) == pytest.approx(d["this_year"]["need"])
        assert d["bands"]["need"][0] == pytest.approx(d["this_year"]["need"])


def test_owning_the_home_never_makes_the_plan_less_safe():
    def short(h):
        body = {"household": asdict(h), "pay_scenario": "career", "n_paths": 200}
        return client.post("/simulate", json=body).json()["rules"]["steady"]["summary"]["share_paths_short"]
    assert short(replace(TEACHER_FAMILY, housing="own")) <= short(TEACHER_FAMILY)


def test_api_rejects_bad_home_answers():
    for bad in ({"housing": "tent"}, {"rent": -1}, {"mortgage_years": 41}):
        assert client.post("/recommend", json={"household": bad, "n_paths": 10}).status_code == 422
