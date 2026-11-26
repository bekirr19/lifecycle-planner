"""Tests for the HTTP API."""
from fastapi.testclient import TestClient

from api.main import app

client = TestClient(app)


def test_simulate_returns_all_rules_with_matching_lengths():
    res = client.post("/simulate", json={"n_paths": 100})
    assert res.status_code == 200
    data = res.json()
    assert set(data["rules"]) == {"steady", "age", "cautious", "custom"}
    for r in data["rules"].values():
        n_years = len(r["need"])
        assert len(r["wealth_p50"]) == n_years + 1
        assert len(r["consumption_median"]) == n_years
        assert r["wealth_p5"][0] <= r["wealth_p50"][0] <= r["wealth_p95"][0]
        s = r["summary"]
        assert s["share_paths_short_low"] <= s["share_paths_short"] <= s["share_paths_short_high"]


def test_same_request_same_answer():
    body = {"seed": 5, "n_paths": 50, "pay_scenario": "flat"}
    assert client.post("/simulate", json=body).json() == client.post("/simulate", json=body).json()


def test_bad_inputs_are_rejected():
    res = client.post("/simulate", json={"household": {"age": 50, "retire_age": 45}})
    assert res.status_code == 422
    res = client.post("/simulate", json={"custom_rule": {"saving_rate": 1.5}})
    assert res.status_code == 422


def test_interface_is_served():
    res = client.get("/")
    assert res.status_code == 200
    assert "Lifecycle Planner" in res.text


def test_example_households_are_listed_and_run():
    examples = client.get("/households").json()
    assert {"teacher", "dual"} <= set(examples)
    for ex in examples.values():
        res = client.post("/simulate", json={"household": ex["household"], "n_paths": 50})
        assert res.status_code == 200
