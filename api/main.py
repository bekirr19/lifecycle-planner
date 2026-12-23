"""HTTP API for the simulator.

Run from the project folder:
    uvicorn api.main:app --reload
Then open http://127.0.0.1:8000 for the interface, or http://127.0.0.1:8000/docs
for the generated OpenAPI documentation.
"""
from dataclasses import asdict
from functools import lru_cache
from pathlib import Path
from typing import Literal

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, model_validator

from lifecycle_sim import (
    BASELINES, EXAMPLE_HOUSEHOLDS, EXAMPLE_PAY_SCENARIO, PAY_SCENARIOS, Household, Market, Rule, draw_futures, simulate, summarize,
)
from lifecycle_sim.career import public_index
from lifecycle_sim.evidence import OECD_TEACHER_PAY, PARAMETERS, SOURCES
from lifecycle_sim.explain import (
    career_table, one_future, pension_steps, sensitivity, teacher_scale, theory_shares,
)
from lifecycle_sim.recommend import MAX_SHORT_SHARE, SEARCH_GLIDE_STARTS, SEARCH_SAVING_RATES, fresh_seed, recommend
from lifecycle_sim.score import DEFAULT_SCORE_CONFIG, score_result

MAX_YEARS = 80
MARKET = Market()
ROOT_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT_DIR / "web"
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"

PayScenarioKey = Literal["career", "public", "grow", "flat"]

app = FastAPI(title="Lifecycle simulator", version="0.1.0",
              description="Compares saving rules for a household on the same simulated futures.")
# Lets a React dev server on another port call the API.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class HouseholdIn(BaseModel):
    age: int = Field(35, ge=18, le=70, description="Current age, years")
    service_start_age: int = Field(23, ge=16, le=70, description="Age when pension-counted work started")
    retire_age: int = Field(65, ge=40, le=80, description="Planned retirement age")
    income: float = Field(1041, ge=0, description="Own net pay, thousand TL per year")
    partner_income: float = Field(0, ge=0, description="Partner net pay, thousand TL per year")
    wealth: float = Field(300, ge=0, description="Savings today, thousand TL")
    spending_need: float = Field(637, ge=0, description="Yearly spending need, thousand TL")
    need_per_child: float = Field(127, ge=0, description="Extra yearly need per child, thousand TL")
    children: int = Field(2, ge=0, le=8)

    @model_validator(mode="after")
    def check_ages(self):
        if self.retire_age < self.age:
            raise ValueError("retire_age must be at least age")
        if self.service_start_age > self.retire_age:
            raise ValueError("service_start_age must not be after retire_age")
        return self


class RuleIn(BaseModel):
    saving_rate: float = Field(0.20, ge=0, le=1)
    equity_share: float = Field(0.70, ge=0, le=1)
    withdrawal_rate: float = Field(0.05, ge=0, le=1)


class SimulateIn(BaseModel):
    household: HouseholdIn = HouseholdIn()
    custom_rule: RuleIn = RuleIn()
    pay_scenario: PayScenarioKey = "grow"
    seed: int = Field(2026, ge=0)
    n_paths: int = Field(1000, ge=10, le=5000)


@lru_cache(maxsize=8)
def futures_for(seed: int, n_paths: int):
    """The same seed always gives the same futures, and every rule uses them."""
    return draw_futures(seed, n_paths, MAX_YEARS, MARKET)


def _bands(h: Household, rule: Rule, pay, fut) -> dict:
    r = simulate(h, rule, MARKET, pay, fut)
    s = summarize(h, r)
    sc = score_result(r, DEFAULT_SCORE_CONFIG)
    q = np.percentile(r.wealth, [5, 25, 50, 75, 95], axis=0)
    lo, hi = s["share_paths_short_ci"]
    return {
        "name": rule.name,
        "ages": list(range(h.age, h.age + r.wealth.shape[1])),   # includes the final year-end
        "wealth_p5": q[0].tolist(), "wealth_p25": q[1].tolist(), "wealth_p50": q[2].tolist(),
        "wealth_p75": q[3].tolist(), "wealth_p95": q[4].tolist(),
        "consumption_median": np.median(r.consumption, axis=0).tolist(),
        "equity_weight": r.equity_weight.tolist(),
        "need": r.need.tolist(),
        "share_short_by_age": r.shortfall.mean(axis=0).tolist(),
        "summary": {
            "median_wealth_at_retirement": s["median_wealth_at_retirement"],
            "p5_wealth_at_retirement": s["p5_wealth_at_retirement"],
            "mean_consumption": s["mean_consumption"],
            "mean_shortfall_years": s["mean_shortfall_years"],
            "share_paths_short": s["share_paths_short"],
            "share_paths_short_low": lo, "share_paths_short_high": hi,
            "median_wealth_at_end": s["median_wealth_at_end"],
            "draft_score": sc.mean,
            "draft_score_low": sc.ci_low,
            "draft_score_high": sc.ci_high,
            "draft_ce": sc.certainty_equivalent,
            "draft_ce_low": sc.ce_low,
            "draft_ce_high": sc.ce_high,
        },
    }


@app.post("/simulate")
def run_simulation(req: SimulateIn) -> dict:
    """Run the three baseline rules and the custom rule on the same futures."""
    h = Household(**req.household.model_dump())
    pay = PAY_SCENARIOS[req.pay_scenario]
    fut = futures_for(req.seed, req.n_paths)
    c = req.custom_rule
    rules = dict(BASELINES)
    rules["custom"] = Rule("Your rule", c.saving_rate, c.equity_share, c.withdrawal_rate)
    return {
        "seed": req.seed,
        "n_paths": req.n_paths,
        "market": asdict(MARKET),
        "pay_scenario": asdict(pay),
        "score_config": asdict(DEFAULT_SCORE_CONFIG),
        "rules": {key: _bands(h, rule, pay, fut) for key, rule in rules.items()},
    }


class RecommendIn(BaseModel):
    household: HouseholdIn = HouseholdIn()
    pay_scenario: PayScenarioKey = "grow"
    seed: int = Field(2026, ge=0)
    n_paths: int = Field(1000, ge=10, le=5000)


@lru_cache(maxsize=64)
def _recommend_cached(h: Household, pay_key: str, seed: int, n_paths: int) -> dict:
    pay = PAY_SCENARIOS[pay_key]
    rec = recommend(h, MARKET, pay, futures_for(seed, n_paths))
    fseed = fresh_seed(seed)
    fresh = futures_for(fseed, n_paths)
    rule = rec.rule
    best = _bands(h, rule, pay, fresh)   # re-tested on futures the search never saw
    comparison = {"recommended": {"name": rule.name, "summary": best["summary"]}}
    for key, base in BASELINES.items():
        comparison[key] = {"name": base.name, "summary": _bands(h, base, pay, fresh)["summary"]}

    ret_idx = min(len(best["ages"]) - 1, max(0, h.retire_age - h.age))
    plan = asdict(rec.this_year)
    top = sorted(rec.search.candidates, key=lambda c: c.score, reverse=True)[:5]
    return {
        "rule": {
            "name": rule.name, "saving_rate": rule.saving_rate, "glide_start": rule.glide_start,
            "withdrawal_rate": rule.withdrawal_rate,
            "equity_at_retirement": rule.equity_weight(h.retire_age),
        },
        "this_year": plan,
        "retirement": {
            "age": h.retire_age,
            "wealth_p5": best["wealth_p5"][ret_idx], "wealth_p25": best["wealth_p25"][ret_idx],
            "wealth_p50": best["wealth_p50"][ret_idx], "wealth_p75": best["wealth_p75"][ret_idx],
            "wealth_p95": best["wealth_p95"][ret_idx],
        },
        "bands": best,
        "comparison": comparison,
        "search": {
            "n_candidates": rec.search.n_evaluated,
            "n_feasible": rec.n_feasible,
            "constraint_met": rec.constraint_met,
            "max_short_share": MAX_SHORT_SHARE,
            "saving_rates": list(SEARCH_SAVING_RATES),
            "glide_starts": list(SEARCH_GLIDE_STARTS),
            "search_seed": seed, "fresh_seed": fseed, "n_paths": n_paths,
            "runtime_seconds": rec.search.runtime_seconds,
            "top": [{"name": c.rule.name, "saving_rate": c.rule.saving_rate,
                     "glide_start": c.rule.glide_start, "certainty_equivalent": c.certainty_equivalent,
                     "share_paths_short": c.share_paths_short} for c in top],
        },
    }


@app.post("/recommend")
def recommend_this_year(req: RecommendIn) -> dict:
    """Search a small grid of glide-path rules for this household, re-test the best one on
    fresh futures, and return this year's plan (save, spend, stocks, bonds)."""
    h = Household(**req.household.model_dump())
    return _recommend_cached(h, req.pay_scenario, req.seed, req.n_paths)


class ExplainIn(RecommendIn):
    path: int = Field(0, ge=0, description="Which simulated future to show year by year")


@app.post("/explain")
def explain(req: ExplainIn) -> dict:
    """The steps behind this household's advice: pay path, pension, theory, all tested rules
    and one simulated future year by year."""
    if req.path >= req.n_paths:
        raise HTTPException(status_code=422, detail="path must be below n_paths")
    h = Household(**req.household.model_dump())
    pay = PAY_SCENARIOS[req.pay_scenario]
    fut = futures_for(req.seed, req.n_paths)
    rec = recommend(h, MARKET, pay, fut)
    fresh = futures_for(fresh_seed(req.seed), req.n_paths)
    return {
        "career": career_table(h, pay),
        "pension": pension_steps(h, MARKET, pay),
        "theory": theory_shares(h, rec.rule, MARKET, pay, fresh, DEFAULT_SCORE_CONFIG.gamma),
        "candidates": [{"saving_rate": c.rule.saving_rate, "glide_start": c.rule.glide_start,
                        "certainty_equivalent": c.certainty_equivalent,
                        "share_paths_short": c.share_paths_short,
                        "chosen": (c.rule.saving_rate, c.rule.glide_start)
                        == (rec.rule.saving_rate, rec.rule.glide_start)}
                       for c in rec.search.candidates],
        "future": {"path": req.path, "rows": one_future(h, rec.rule, MARKET, pay, fresh, req.path)},
    }


@lru_cache(maxsize=32)
def _sensitivity_cached(h: Household, pay_key: str, seed: int, n_paths: int) -> list:
    return sensitivity(h, MARKET, PAY_SCENARIOS[pay_key], seed, n_paths, MAX_YEARS)


@app.post("/sensitivity")
def run_sensitivity(req: RecommendIn) -> dict:
    """Rerun the search with one assumption changed at a time (takes about a second)."""
    h = Household(**req.household.model_dump())
    return {"rows": _sensitivity_cached(h, req.pay_scenario, req.seed, req.n_paths)}


@app.get("/evidence")
def evidence() -> dict:
    """Every parameter with who decided it and its source, plus the teacher pay table."""
    return {
        "parameters": PARAMETERS, "sources": SOURCES,
        "teacher_scale": teacher_scale(), "teacher_scale_no_titles": teacher_scale(titles=False),
        "oecd_teacher_pay": OECD_TEACHER_PAY,
        "public_by_age": [{"age": a, "index": public_index(a)} for a in range(22, 66)],
    }


@app.get("/households")
def example_households() -> dict:
    """Example households the interface can load. Synthetic, with sourced pay figures."""
    return {key: {"name": name, "description": desc, "household": asdict(h),
                  "pay_scenario": EXAMPLE_PAY_SCENARIO[key]}
            for key, (name, desc, h) in EXAMPLE_HOUSEHOLDS.items()}


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "version": app.version}


@app.get("/assets/{file_path:path}", include_in_schema=False)
def frontend_assets(file_path: str):
    assets_dir = (FRONTEND_DIST / "assets").resolve()
    target = (assets_dir / file_path).resolve()
    if not target.is_relative_to(assets_dir) or not target.is_file():
        raise HTTPException(status_code=404, detail="Asset not found")
    return FileResponse(target)


@app.get("/", include_in_schema=False)
def index():
    react_index = FRONTEND_DIST / "index.html"
    # no-cache so browsers always pick up the latest build's asset names
    headers = {"Cache-Control": "no-cache"}
    if react_index.is_file():
        return FileResponse(react_index, headers=headers)
    return FileResponse(WEB_DIR / "index.html", headers=headers)
