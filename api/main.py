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
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, model_validator

from lifecycle_sim import (
    BASELINES, EXAMPLE_HOUSEHOLDS, PAY_FLAT, PAY_GROWS, Household, Market, Rule, draw_futures, simulate, summarize,
)

MAX_YEARS = 80
MARKET = Market()
WEB_DIR = Path(__file__).resolve().parent.parent / "web"

app = FastAPI(title="Lifecycle simulator", version="0.1.0",
              description="Compares saving rules for a household on the same simulated futures.")
# Lets a React dev server on another port call the API.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class HouseholdIn(BaseModel):
    age: int = Field(35, ge=18, le=70, description="Current age, years")
    service_start_age: int = Field(23, ge=16, le=70, description="Age when pension-counted work started")
    retire_age: int = Field(65, ge=40, le=80, description="Planned retirement age")
    income: float = Field(1057, ge=0, description="Own net pay, thousand TL per year")
    partner_income: float = Field(0, ge=0, description="Partner net pay, thousand TL per year")
    wealth: float = Field(300, ge=0, description="Savings today, thousand TL")
    spending_need: float = Field(750, ge=0, description="Yearly spending need, thousand TL")
    need_per_child: float = Field(100, ge=0, description="Extra yearly need per child, thousand TL")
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
    pay_scenario: Literal["grow", "flat"] = "grow"
    seed: int = Field(2026, ge=0)
    n_paths: int = Field(1000, ge=10, le=5000)


@lru_cache(maxsize=8)
def futures_for(seed: int, n_paths: int):
    """The same seed always gives the same futures, and every rule uses them."""
    return draw_futures(seed, n_paths, MAX_YEARS, MARKET)


def _bands(h: Household, rule: Rule, pay, fut) -> dict:
    r = simulate(h, rule, MARKET, pay, fut)
    s = summarize(h, r)
    q = np.percentile(r.wealth, [5, 25, 50, 75, 95], axis=0)
    lo, hi = s["share_paths_short_ci"]
    return {
        "name": rule.name,
        "ages": list(range(h.age, h.age + r.wealth.shape[1])),   # includes the final year-end
        "wealth_p5": q[0].tolist(), "wealth_p25": q[1].tolist(), "wealth_p50": q[2].tolist(),
        "wealth_p75": q[3].tolist(), "wealth_p95": q[4].tolist(),
        "consumption_median": np.median(r.consumption, axis=0).tolist(),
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
        },
    }


@app.post("/simulate")
def run_simulation(req: SimulateIn) -> dict:
    """Run the three baseline rules and the custom rule on the same futures."""
    h = Household(**req.household.model_dump())
    pay = PAY_FLAT if req.pay_scenario == "flat" else PAY_GROWS
    fut = futures_for(req.seed, req.n_paths)
    c = req.custom_rule
    rules = dict(BASELINES)
    rules["custom"] = Rule("Your rule", c.saving_rate, c.equity_share, c.withdrawal_rate)
    return {
        "seed": req.seed,
        "n_paths": req.n_paths,
        "market": asdict(MARKET),
        "pay_scenario": asdict(pay),
        "rules": {key: _bands(h, rule, pay, fut) for key, rule in rules.items()},
    }


@app.get("/households")
def example_households() -> dict:
    """Example households the interface can load. Synthetic, with sourced pay figures."""
    return {key: {"name": name, "description": desc, "household": asdict(h)}
            for key, (name, desc, h) in EXAMPLE_HOUSEHOLDS.items()}


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "version": app.version}


@app.get("/", include_in_schema=False)
def index():
    return FileResponse(WEB_DIR / "index.html")
