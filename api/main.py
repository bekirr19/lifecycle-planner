"""HTTP API for the simulator.

Run from the project folder:
    uvicorn api.main:app --reload
Then open http://127.0.0.1:8000 for the interface, or http://127.0.0.1:8000/docs
for the generated OpenAPI documentation.
"""
from dataclasses import asdict, replace
from functools import lru_cache, wraps
from pathlib import Path
from threading import Lock
from typing import Literal, Optional

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field, model_validator

from lifecycle_sim import (
    BASELINES, EXAMPLE_HOUSEHOLDS, EXAMPLE_PAY_SCENARIO, PAY_SCENARIOS,
    Household, Market, PayScenario, Result, Rule, draw_futures, fixed_futures, need_parts, saving_rates, simulate,
    summarize,
)
from lifecycle_sim.career import JOBS, job_pay, public_index
from lifecycle_sim.evidence import OECD_TEACHER_PAY, PARAMETERS, SOURCES
from lifecycle_sim.explain import (
    career_table, monte_carlo_histograms, one_future, pension_steps, sample_paths, sensitivity,
    teacher_scale, theory_shares,
)
from lifecycle_sim.params import AVERAGE_RENT, CHILD_NEED, COUPLE_NEED
from lifecycle_sim.recommend import (
    MAX_SHORT_SHARE, SAVING_FAMILIES, SEARCH_GLIDE_STARTS, SEARCH_SAVING_RATES, Recommendation, fresh_seed,
    is_feasible, recommend, rule_title, saving_rate_today,
)
from lifecycle_sim.score import DEFAULT_SCORE_CONFIG, GridCandidate, ScoreConfig, score_result

MAX_YEARS = 95
MARKET = Market()
ROOT_DIR = Path(__file__).resolve().parent.parent
WEB_DIR = ROOT_DIR / "web"
FRONTEND_DIST = ROOT_DIR / "frontend" / "dist"

PayScenarioKey = Literal["career", "civil", "public", "grow", "flat"]

app = FastAPI(
    title="Lifecycle simulator",
    version="0.4.0",
    description="Compares saving rules for a household on the same simulated futures.",
)
# Lets a React dev server on another port call the API.
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


class HouseholdIn(BaseModel):
    age: int = Field(35, ge=18, le=70, description="Current age, years")
    service_start_age: int = Field(23, ge=16, le=70, description="Age when pension-counted work started")
    retire_age: int = Field(65, ge=40, le=80, description="Planned retirement age")
    income: float = Field(1041, ge=0, description="Own net pay, thousand TL per year")
    partner_income: float = Field(0, ge=0, description="Partner net pay, thousand TL per year")
    wealth: float = Field(300, ge=0, description="Savings today, thousand TL")
    spending_need: float = Field(COUPLE_NEED, ge=0, description="Yearly basics without rent, loan or travel, thousand TL")
    need_per_child: float = Field(CHILD_NEED, ge=0, description="Extra yearly need per child, thousand TL")
    children: int = Field(2, ge=0, le=8)
    housing: Literal["rent", "own", "mortgage"] = Field("rent", description="own: no rent and no loan left")
    rent: float = Field(AVERAGE_RENT, ge=0, description="Yearly rent, thousand TL; used when renting")
    mortgage_payment: float = Field(0, ge=0, description="Yearly home-loan payments, thousand TL")
    mortgage_years: int = Field(0, ge=0, le=40, description="Years of home-loan payments left")
    car: Optional[bool] = Field(False, description="True: runs a car; false: public transport; null: travel not counted")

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


class MarketOverridesIn(BaseModel):
    """Optional market and institutional assumption overrides for Research Lab sensitivity checks."""
    end_age: Optional[int] = Field(None, ge=75, le=100)
    equity_mean: Optional[float] = Field(None, ge=-0.10, le=0.20)
    equity_vol: Optional[float] = Field(None, ge=0.01, le=0.60)
    safe_return: Optional[float] = Field(None, ge=-0.05, le=0.15)
    pensionable_share: Optional[float] = Field(None, ge=0.20, le=1.0)
    child_years: Optional[int] = Field(None, ge=0, le=30)


class PayOverridesIn(BaseModel):
    """Optional labor-income growth, shock volatility, and career-title overrides."""
    real_growth: Optional[float] = Field(None, ge=-0.05, le=0.10)
    shock_vol: Optional[float] = Field(None, ge=0.0, le=0.30)
    titles: Optional[bool] = None


class ScoreOverridesIn(BaseModel):
    """Optional CRRA preference overrides for sensitivity checks."""
    gamma: Optional[float] = Field(None, ge=0.5, le=10.0)
    beta: Optional[float] = Field(None, ge=0.85, le=1.0)
    c_floor: Optional[float] = Field(None, ge=0.1, le=100.0)
    bequest_weight: Optional[float] = Field(None, ge=0.0, le=5.0)


class ModelOverridesIn(BaseModel):
    market: Optional[MarketOverridesIn] = None
    pay: Optional[PayOverridesIn] = None
    score: Optional[ScoreOverridesIn] = None


class SimulateIn(BaseModel):
    household: HouseholdIn = HouseholdIn()
    custom_rule: RuleIn = RuleIn()
    pay_scenario: PayScenarioKey = "grow"
    seed: int = Field(2026, ge=0)
    n_paths: int = Field(1000, ge=10, le=5000)
    overrides: Optional[ModelOverridesIn] = None


def _resolve_params(
    pay_key: PayScenarioKey,
    overrides: Optional[ModelOverridesIn],
) -> tuple[Market, PayScenario, ScoreConfig]:
    """Merge optional Research Lab overrides onto the baseline model defaults."""
    market = MARKET
    pay = PAY_SCENARIOS[pay_key]
    score_cfg = DEFAULT_SCORE_CONFIG
    if overrides is None:
        return market, pay, score_cfg

    if overrides.market is not None:
        updates = overrides.market.model_dump(exclude_none=True)
        if updates:
            market = replace(market, **updates)

    if overrides.pay is not None:
        updates = overrides.pay.model_dump(exclude_none=True)
        if updates:
            pay = replace(pay, name=f"{pay.name} (custom)", **updates)

    if overrides.score is not None:
        updates = overrides.score.model_dump(exclude_none=True)
        if updates:
            score_cfg = replace(score_cfg, **updates)

    return market, pay, score_cfg


@lru_cache(maxsize=32)
def futures_for(
    seed: int,
    n_paths: int,
    equity_mean: float = MARKET.equity_mean,
    equity_vol: float = MARKET.equity_vol,
):
    """The same seed + equity parameters always give the same futures across rules."""
    market = Market(equity_mean=equity_mean, equity_vol=equity_vol)
    return draw_futures(seed, n_paths, MAX_YEARS, market)


def _bands(h: Household, rule: Rule, m: Market, pay: PayScenario, fut, cfg: ScoreConfig) -> dict:
    return _bands_of(h, rule, simulate(h, rule, m, pay, fut), cfg)


def _bands_of(h: Household, rule: Rule, r: Result, cfg: ScoreConfig) -> dict:
    s = summarize(h, r)
    sc = score_result(r, cfg)
    q = np.percentile(r.wealth, [5, 25, 50, 75, 95], axis=0)
    inc_q = np.percentile(r.income, [5, 50, 95], axis=0)
    lo, hi = s["share_paths_short_ci"]
    return {
        "name": rule.name,
        "ages": list(range(h.age, h.age + r.wealth.shape[1])),   # includes the final year-end
        "wealth_p5": q[0].tolist(), "wealth_p25": q[1].tolist(), "wealth_p50": q[2].tolist(),
        "wealth_p75": q[3].tolist(), "wealth_p95": q[4].tolist(),
        "income_p5": inc_q[0].tolist(),
        "income_p50": inc_q[1].tolist(),
        "income_p95": inc_q[2].tolist(),
        "consumption_median": np.median(r.consumption, axis=0).tolist(),
        "saving_rate_by_age": np.median(saving_rates(h, r), axis=0).tolist(),   # 0 after retiring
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


def _deterministic_trace(h: Household, rule: Rule, m: Market, pay: PayScenario) -> list[dict]:
    """Exact year-by-year ledger at expected equity return and zero pay shock for auditing."""
    n_years = m.end_age - h.age + 1
    det_pay = replace(pay, shock_vol=0.0)
    det_fut = fixed_futures([m.equity_mean] * n_years, n_paths=1)
    r = simulate(h, rule, m, det_pay, det_fut)
    rows: list[dict] = []
    for t in range(n_years):
        age = int(r.ages[t])
        working = age < h.retire_age
        w_start = float(r.wealth[0, t])
        inc = float(r.income[0, t])
        need = float(r.need[t])
        cons = float(r.consumption[0, t])
        w_eq = float(r.equity_weight[t])
        port_ret = w_eq * m.equity_mean + (1.0 - w_eq) * m.safe_return
        row = {
            "t": t,
            "age": age,
            "working": working,
            "wealth_start": w_start,
            "income": inc,
            "need": need,
            "consumption": cons,
            "saved": inc - cons,
            "invested": w_start + inc - cons,
            "equity_weight": w_eq,
            "portfolio_return": port_ret,
            "wealth_end": float(r.wealth[0, t + 1]),
            "shortfall": bool(r.shortfall[0, t]),
        }
        if working and pay.path in JOBS:
            tp = job_pay(pay.path, age - h.service_start_age, pay.titles)
            row["grade"] = tp.grade
            row["step"] = tp.step
            row["title"] = tp.title
        rows.append(row)
    return rows


_COMPUTE = Lock()


def one_at_a_time(endpoint):
    """Run the heavy endpoints one after another. The simulator makes thousands of short numpy calls,
    and threads that swap between those calls wait for each other: three searches at once took about
    7 s instead of 1.5 s. Waiting in line is faster, and equal requests then hit the cache."""
    @wraps(endpoint)
    def run(*args, **kwargs):
        with _COMPUTE:
            return endpoint(*args, **kwargs)
    return run


@app.post("/simulate")
@one_at_a_time
def run_simulation(req: SimulateIn) -> dict:
    """Run the three baseline rules and the custom rule on the same futures."""
    h = Household(**req.household.model_dump())
    market, pay, score_cfg = _resolve_params(req.pay_scenario, req.overrides)
    if market.end_age < h.age:
        raise HTTPException(status_code=422, detail="end_age must be at least household age")
    fut = futures_for(req.seed, req.n_paths, market.equity_mean, market.equity_vol)
    c = req.custom_rule
    rules = dict(BASELINES)
    rules["custom"] = Rule("Your rule", c.saving_rate, c.equity_share, c.withdrawal_rate)
    return {
        "seed": req.seed,
        "n_paths": req.n_paths,
        "market": asdict(market),
        "pay_scenario": asdict(pay),
        "score_config": asdict(score_cfg),
        "rules": {key: _bands(h, rule, market, pay, fut, score_cfg) for key, rule in rules.items()},
    }


class RecommendIn(BaseModel):
    household: HouseholdIn = HouseholdIn()
    pay_scenario: PayScenarioKey = "grow"
    seed: int = Field(2026, ge=0)
    n_paths: int = Field(1000, ge=10, le=5000)
    max_short_share: float = Field(MAX_SHORT_SHARE, ge=0.0, le=1.0)
    overrides: Optional[ModelOverridesIn] = None


@lru_cache(maxsize=64)
def _search_cached(
    h: Household,
    market: Market,
    pay: PayScenario,
    score_cfg: ScoreConfig,
    max_short_share: float,
    seed: int,
    n_paths: int,
) -> Recommendation:
    """The 80-rule search. /recommend, /explain and /monte-carlo share it, so it runs once per family."""
    fut = futures_for(seed, n_paths, market.equity_mean, market.equity_vol)
    return recommend(h, market, pay, fut, cfg=score_cfg, max_short_share=max_short_share)


def _candidate_row(c: GridCandidate, h: Household, market: Market, pay: PayScenario) -> dict:
    """What identifies a tested rule, and how it did on the search futures."""
    return {
        "id": c.rule.id,
        "name": c.rule.name,
        "saving_kind": c.rule.saving_kind,
        "saving_params": c.rule.saving_params,
        "saving_rate": saving_rate_today(h, c.rule, market, pay),
        "glide_start": c.rule.glide_start,
        "certainty_equivalent": c.certainty_equivalent,
        "share_paths_short": c.share_paths_short,
    }


@lru_cache(maxsize=64)
def _recommend_cached(
    h: Household,
    market: Market,
    pay: PayScenario,
    score_cfg: ScoreConfig,
    max_short_share: float,
    seed: int,
    n_paths: int,
) -> dict:
    rec = _search_cached(h, market, pay, score_cfg, max_short_share, seed, n_paths)
    fseed = fresh_seed(seed)
    fresh = futures_for(fseed, n_paths, market.equity_mean, market.equity_vol)
    rule = rec.rule
    best = _bands(h, rule, market, pay, fresh, score_cfg)   # re-tested on futures the search never saw
    comparison = {"recommended": {"name": rule.name, "summary": best["summary"]}}
    for key, base in BASELINES.items():
        comparison[key] = {"name": base.name, "summary": _bands(h, base, market, pay, fresh, score_cfg)["summary"]}

    ret_idx = min(len(best["ages"]) - 1, max(0, h.retire_age - h.age))
    plan = asdict(rec.this_year) | {"need_parts": need_parts(h, market, 0)}
    all_candidates = [
        _candidate_row(c, h, market, pay) | {
            "score": c.score,
            "feasible": is_feasible(c, max_short_share),
            "selected": c.rule.id == rule.id,
        }
        for c in rec.search.candidates   # best score first
    ]
    return {
        "market": asdict(market),
        "pay_scenario": asdict(pay),
        "score_config": asdict(score_cfg),
        "rule": {
            "id": rule.id, "name": rule.name,
            "saving_kind": rule.saving_kind, "saving_params": rule.saving_params,
            "saving_rate": saving_rate_today(h, rule, market, pay), "glide_start": rule.glide_start,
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
        "career_path": career_table(h, pay),
        "pension_info": pension_steps(h, market, pay),
        "theory_shares": theory_shares(h, rule, market, pay, fresh, score_cfg.gamma),
        "deterministic_trace": _deterministic_trace(h, rule, market, pay),
        "search": {
            "n_candidates": rec.search.n_evaluated,
            "n_feasible": rec.n_feasible,
            "constraint_met": rec.constraint_met,
            "max_short_share": max_short_share,
            "saving_families": list(SAVING_FAMILIES),
            "saving_rates": list(SEARCH_SAVING_RATES),   # flat family
            "glide_starts": list(SEARCH_GLIDE_STARTS),
            "search_seed": seed, "fresh_seed": fseed, "n_paths": n_paths,
            "runtime_seconds": rec.search.runtime_seconds,
            "top": [_candidate_row(c, h, market, pay) for c in rec.search.candidates[:5]],
            "candidates": all_candidates,
        },
    }


@app.post("/recommend")
@one_at_a_time
def recommend_this_year(req: RecommendIn) -> dict:
    """Search 80 rules (three saving families x five stock paths) for this household, re-test the best one on
    fresh futures, and return this year's plan (save, spend, stocks, bonds) plus audit details."""
    h = Household(**req.household.model_dump())
    market, pay, score_cfg = _resolve_params(req.pay_scenario, req.overrides)
    if market.end_age < h.age:
        raise HTTPException(status_code=422, detail="end_age must be at least household age")
    return _recommend_cached(
        h, market, pay, score_cfg, req.max_short_share, req.seed, req.n_paths
    )


class ExplainIn(RecommendIn):
    path: int = Field(0, ge=0, description="Which simulated future to show year by year")


@app.post("/explain")
@one_at_a_time
def explain(req: ExplainIn) -> dict:
    """The steps behind this household's advice: pay path, pension, theory, all tested rules
    and one simulated future year by year."""
    if req.path >= req.n_paths:
        raise HTTPException(status_code=422, detail="path must be below n_paths")
    h = Household(**req.household.model_dump())
    market, pay, score_cfg = _resolve_params(req.pay_scenario, req.overrides)
    rec = _search_cached(h, market, pay, score_cfg, req.max_short_share, req.seed, req.n_paths)
    fresh = futures_for(fresh_seed(req.seed), req.n_paths, market.equity_mean, market.equity_vol)
    return {
        "career": career_table(h, pay),
        "pension": pension_steps(h, market, pay),
        "theory": theory_shares(h, rec.rule, market, pay, fresh, score_cfg.gamma),
        "candidates": [
            _candidate_row(c, h, market, pay) | {"chosen": c.rule.id == rec.rule.id}
            for c in rec.search.candidates
        ],
        "future": {"path": req.path, "rows": one_future(h, rec.rule, market, pay, fresh, req.path)},
    }


class MonteCarloIn(RecommendIn):
    path: Optional[int] = Field(None, ge=0, description="Which future to show year by year; null: the median one")
    n_sample_paths: int = Field(25, ge=5, le=60, description="Real savings paths to return for the chart")


@lru_cache(maxsize=32)
def _monte_carlo_cached(
    h: Household,
    market: Market,
    pay: PayScenario,
    score_cfg: ScoreConfig,
    max_short_share: float,
    seed: int,
    n_paths: int,
    n_sample_paths: int,
) -> dict:
    """Everything in the answer that does not depend on the path being looked at."""
    rec = _search_cached(h, market, pay, score_cfg, max_short_share, seed, n_paths)
    fresh = futures_for(fresh_seed(seed), n_paths, market.equity_mean, market.equity_vol)
    top3, best_run = [], None
    for rank, c in enumerate(rec.ranked[:3], start=1):
        rule = replace(c.rule, name=rule_title(c.rule))
        run = simulate(h, rule, market, pay, fresh)
        if best_run is None:
            best_run = run
        top3.append({
            "rank": rank, "id": rule.id, "name": rule.name,
            "saving_kind": rule.saving_kind, "saving_params": rule.saving_params,
            "glide_start": rule.glide_start, "withdrawal_rate": rule.withdrawal_rate,
            "feasible": is_feasible(c, max_short_share),   # on the search futures, as in /recommend
            "bands": _bands_of(h, rule, run, score_cfg),
        })
    return {
        "top3": top3,
        "sample_paths": sample_paths(h, best_run, n_sample_paths),
        "histograms": monte_carlo_histograms(h, pay, fresh, best_run),
    }


@app.post("/monte-carlo")
@one_at_a_time
def monte_carlo(req: MonteCarloIn) -> dict:
    """The simulation behind the advice, on fresh futures: the best three rules, real savings paths
    of the best one, histograms of the random draws, and one future year by year."""
    if req.path is not None and req.path >= req.n_paths:
        raise HTTPException(status_code=422, detail="path must be below n_paths")
    h = Household(**req.household.model_dump())
    market, pay, score_cfg = _resolve_params(req.pay_scenario, req.overrides)
    if market.end_age < h.age:
        raise HTTPException(status_code=422, detail="end_age must be at least household age")
    key = (h, market, pay, score_cfg, req.max_short_share, req.seed, req.n_paths)
    shared = _monte_carlo_cached(*key, req.n_sample_paths)
    fseed = fresh_seed(req.seed)
    fresh = futures_for(fseed, req.n_paths, market.equity_mean, market.equity_vol)
    path = shared["sample_paths"]["highlights"]["median_idx"] if req.path is None else req.path
    rows = one_future(h, _search_cached(*key).rule, market, pay, fresh, path)
    at = max(0, h.retire_age - h.age)
    return {
        "seed": req.seed, "fresh_seed": fseed, "n_paths": req.n_paths,
        **shared,
        "selected_path": {
            "path_idx": path,
            "wealth_at_retirement": rows[at]["start"] if at < len(rows) else rows[-1]["end"],
            "shortfall_years": sum(row["shortfall"] for row in rows),
            "rows": rows,
        },
    }


@lru_cache(maxsize=32)
def _sensitivity_cached(h: Household, pay_key: str, seed: int, n_paths: int) -> list:
    return sensitivity(h, MARKET, PAY_SCENARIOS[pay_key], seed, n_paths, MAX_YEARS)


@app.post("/sensitivity")
@one_at_a_time
def run_sensitivity(req: RecommendIn) -> dict:
    """Rerun the search with one assumption changed at a time."""
    h = Household(**req.household.model_dump())
    return {"rows": _sensitivity_cached(h, req.pay_scenario, req.seed, req.n_paths)}


@app.get("/evidence")
def evidence() -> dict:
    """Every parameter with who decided it and its source, plus the teacher pay table."""
    return {
        "parameters": PARAMETERS,
        "sources": SOURCES,
        "teacher_scale": teacher_scale(),
        "teacher_scale_no_titles": teacher_scale(titles=False),
        "oecd_teacher_pay": OECD_TEACHER_PAY,
        "public_by_age": [{"age": a, "index": public_index(a)} for a in range(22, 66)],
    }


@app.get("/households")
def example_households() -> dict:
    """Example households the interface can load. Synthetic, with sourced pay figures."""
    return {
        key: {
            "name": name,
            "description": desc,
            "household": asdict(h),
            "pay_scenario": EXAMPLE_PAY_SCENARIO[key],
        }
        for key, (name, desc, h) in EXAMPLE_HOUSEHOLDS.items()
    }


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
