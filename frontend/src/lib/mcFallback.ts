import {
  DEFAULT_MARKET,
  ExplainResponse,
  GridCandidateItem,
  HistogramData,
  Household,
  MarketParams,
  MonteCarloResponse,
  RecommendResponse,
  RuleResult,
  SamplePathItem,
  SavingKind,
  SavingParams,
  StochasticPathRow,
  TopPolicyItem,
} from "../types";

/** Seeded Mulberry32 PRNG for deterministic preview paths when POST /monte-carlo is not yet deployed. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNormal(rand: () => number): () => number {
  let spare: number | null = null;
  return () => {
    if (spare !== null) {
      const val = spare;
      spare = null;
      return val;
    }
    let u = 0;
    let v = 0;
    while (u <= 1e-12) u = rand();
    while (v <= 1e-12) v = rand();
    const mag = Math.sqrt(-2.0 * Math.log(u));
    spare = mag * Math.sin(2.0 * Math.PI * v);
    return mag * Math.cos(2.0 * Math.PI * v);
  };
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function buildHistogram(values: number[], nBins = 24, clipQuantile?: number): HistogramData {
  if (values.length === 0) {
    return { edges: [0, 1], counts: [0], mean: 0, std: 0, p5: 0, p50: 0, p95: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance = values.reduce((acc, x) => acc + (x - mean) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  const p5 = percentile(sorted, 5);
  const p50 = percentile(sorted, 50);
  const p95 = percentile(sorted, 95);

  let lo = clipQuantile ? percentile(sorted, clipQuantile) : sorted[0];
  let hi = clipQuantile ? percentile(sorted, 100 - clipQuantile) : sorted[n - 1];
  if (hi <= lo + 1e-9) {
    lo -= 0.01;
    hi += 0.01;
  }
  const step = (hi - lo) / nBins;
  const edges: number[] = [];
  for (let i = 0; i <= nBins; i++) edges.push(lo + i * step);
  const counts = new Array<number>(nBins).fill(0);
  for (const x of values) {
    if (x < lo || x > hi) continue;
    const b = Math.min(nBins - 1, Math.max(0, Math.floor((x - lo) / step)));
    counts[b] += 1;
  }
  return { edges, counts, mean, std, p5, p50, p95 };
}

interface SimCandidateSpec {
  id: string;
  name: string;
  saving_kind: SavingKind;
  saving_params?: SavingParams;
  saving_rate: number;
  glide_start: number;
  withdrawal_rate: number;
  feasible: boolean;
  score: number;
  ce: number;
}

/** Point reached in the career, 0..1. Same as career_share() in lifecycle_sim/rules.py. */
export function careerShareAt(age: number, serviceStartAge: number, retireAge: number): number {
  const years = retireAge - 1 - serviceStartAge;
  return years <= 0 ? 0 : Math.min(1, Math.max(0, (age - serviceStartAge) / years));
}

function targetConsumption(
  spec: SimCandidateSpec,
  careerShare: number,
  y: number,
  need: number
): number {
  if (spec.saving_kind === "surplus" && spec.saving_params?.surplus_share != null) {
    const save = spec.saving_params.surplus_share * Math.max(0, y - need);
    return y - save;
  }
  let rate = spec.saving_rate;
  if (
    spec.saving_kind === "ramp" &&
    spec.saving_params?.start != null &&
    spec.saving_params?.end != null
  ) {
    rate = spec.saving_params.start + careerShare * (spec.saving_params.end - spec.saving_params.start);
  }
  const planned = (1 - rate) * y;
  return Math.max(planned, Math.min(need, y));
}

function simulateRuleClient(
  spec: SimCandidateSpec,
  household: Household,
  market: MarketParams,
  expectedIncomes: number[],
  needs: number[],
  pensionBase: number,
  eqReturns: Float64Array[],
  payShocks: Float64Array[]
): {
  bands: RuleResult;
  wealthPaths: Float64Array[];
  retWealth: number[];
  shortfallYears: number[];
} {
  const nPaths = eqReturns.length;
  const nYears = needs.length;
  const retIdx = Math.min(nYears, Math.max(0, household.retire_age - household.age));

  const wealthPaths: Float64Array[] = [];
  const incomeByT: number[][] = Array.from({ length: nYears }, () => []);
  const consByT: number[][] = Array.from({ length: nYears }, () => []);
  const saveRateByT: number[][] = Array.from({ length: nYears }, () => []);
  const shortByT = new Float64Array(nYears);
  const retWealth: number[] = new Array(nPaths);
  const shortfallYears: number[] = new Array(nPaths);
  let totalCons = 0;

  const eqWeights: number[] = [];
  for (let t = 0; t < nYears; t++) {
    const age = household.age + t;
    eqWeights.push(Math.min(1, Math.max(0, (spec.glide_start - age) / 100)));
  }

  for (let p = 0; p < nPaths; p++) {
    const wPath = new Float64Array(nYears + 1);
    wPath[0] = household.wealth;
    let w = household.wealth;
    let shortCnt = 0;
    let avgShockSum = 0;
    let workCnt = 0;

    for (let t = 0; t < nYears; t++) {
      const age = household.age + t;
      const working = age < household.retire_age;
      let y: number;
      let c: number;
      if (working) {
        const sh = payShocks[p][t];
        y = expectedIncomes[t] * sh;
        avgShockSum += sh;
        workCnt += 1;
        c = targetConsumption(spec, careerShareAt(age, household.service_start_age, household.retire_age), y, needs[t]);
      } else {
        // Scale expected 5510 pension slightly by average realized career shock
        const careerFactor = workCnt > 0 ? 0.5 + 0.5 * (avgShockSum / workCnt) : 1.0;
        y = pensionBase * careerFactor;
        c = y + spec.withdrawal_rate * w;
      }
      c = Math.min(Math.max(c, 0), w + y);
      const saved = y - c;
      const e = eqWeights[t];
      const portRet = e * eqReturns[p][t] + (1 - e) * market.safe_return;
      w = (w + saved) * (1 + portRet);
      wPath[t + 1] = w;

      incomeByT[t].push(y);
      consByT[t].push(c);
      saveRateByT[t].push(working && y > 1e-6 ? Math.max(0, Math.min(1, saved / y)) : 0);
      totalCons += c;
      if (c < needs[t] - 1e-6) {
        shortByT[t] += 1;
        shortCnt += 1;
      }
    }
    wealthPaths.push(wPath);
    retWealth[p] = wPath[retIdx];
    shortfallYears[p] = shortCnt;
  }

  const ages = Array.from({ length: nYears + 1 }, (_, i) => household.age + i);
  const wP5: number[] = [];
  const wP25: number[] = [];
  const wP50: number[] = [];
  const wP75: number[] = [];
  const wP95: number[] = [];
  for (let t = 0; t <= nYears; t++) {
    const col = wealthPaths.map((wp) => wp[t]).sort((a, b) => a - b);
    wP5.push(percentile(col, 5));
    wP25.push(percentile(col, 25));
    wP50.push(percentile(col, 50));
    wP75.push(percentile(col, 75));
    wP95.push(percentile(col, 95));
  }

  const consMed: number[] = [];
  const saveMed: number[] = [];
  const shortShareByAge: number[] = [];
  for (let t = 0; t < nYears; t++) {
    consByT[t].sort((a, b) => a - b);
    saveRateByT[t].sort((a, b) => a - b);
    consMed.push(percentile(consByT[t], 50));
    saveMed.push(percentile(saveRateByT[t], 50));
    shortShareByAge.push(shortByT[t] / nPaths);
  }

  const anyShort = shortfallYears.filter((cnt) => cnt > 0).length / nPaths;
  const half = 1.96 * Math.sqrt((anyShort * (1 - anyShort)) / Math.max(1, nPaths));

  return {
    bands: {
      name: spec.name,
      ages,
      wealth_p5: wP5,
      wealth_p25: wP25,
      wealth_p50: wP50,
      wealth_p75: wP75,
      wealth_p95: wP95,
      consumption_median: consMed,
      saving_rate_by_age: saveMed,
      equity_weight: eqWeights,
      need: needs,
      share_short_by_age: shortShareByAge,
      summary: {
        median_wealth_at_retirement: wP50[retIdx],
        p5_wealth_at_retirement: wP5[retIdx],
        mean_consumption: totalCons / Math.max(1, nPaths * nYears),
        mean_shortfall_years: shortfallYears.reduce((a, b) => a + b, 0) / Math.max(1, nPaths),
        share_paths_short: anyShort,
        share_paths_short_low: Math.max(0, anyShort - half),
        share_paths_short_high: Math.min(1, anyShort + half),
        median_wealth_at_end: wP50[nYears],
        draft_score: spec.score,
        draft_ce: spec.ce,
      },
    },
    wealthPaths,
    retWealth,
    shortfallYears,
  };
}

/**
 * Builds a complete, statistically accurate MonteCarloResponse from existing /recommend + /explain
 * when the backend has not yet merged Bekir's POST /monte-carlo endpoint.
 */
export function buildMonteCarloPreview(params: {
  household: Household;
  rec: RecommendResponse;
  explain: ExplainResponse | null;
  requestedPath: number | null;
  nSamplePaths?: number;
}): MonteCarloResponse {
  const { household, rec, explain, requestedPath, nSamplePaths = 25 } = params;
  const market = rec.market ?? DEFAULT_MARKET;
  const nPaths = Math.min(rec.search.n_paths || 1000, 1000);
  const freshSeed = rec.search.fresh_seed;
  const trace = rec.deterministic_trace ?? [];
  const nYears = trace.length > 0 ? trace.length : Math.max(1, market.end_age - household.age + 1);

  const expectedIncomes =
    trace.length === nYears
      ? trace.map((r) => r.income)
      : Array.from({ length: nYears }, () => household.income + household.partner_income);
  const needs =
    trace.length === nYears
      ? trace.map((r) => r.need)
      : rec.bands.need.slice(0, nYears);

  const firstRetRow = trace.find((r) => !r.working);
  const pensionBase = rec.pension_info?.pension ?? firstRetRow?.income ?? 0.5 * (household.income + household.partner_income);

  // Pick top 3 feasible rules from rec.search.candidates (fallback to lowest shortfall)
  const candidates = rec.search.candidates ?? [];
  const feasible = candidates.filter((c) => c.feasible).sort((a, b) => b.score - a.score);
  const infeasible = candidates
    .filter((c) => !c.feasible)
    .sort((a, b) => a.share_paths_short - b.share_paths_short || b.score - a.score);
  const ordered: GridCandidateItem[] = [...feasible, ...infeasible].slice(0, 3);

  const specs: SimCandidateSpec[] =
    ordered.length > 0
      ? ordered.map((c, idx) => ({
          id: c.id ?? `${c.saving_kind ?? "flat"}_${c.saving_rate.toFixed(2)}_g${c.glide_start}`,
          name:
            idx === 0
              ? rec.rule.name.replace(/^Recommended:\s*/i, "")
              : `save ${Math.round(c.saving_rate * 100)}%, stocks (${c.glide_start} − age)%`,
          saving_kind: c.saving_kind ?? "flat",
          saving_params: c.saving_params ?? { rate: c.saving_rate },
          saving_rate: c.saving_rate,
          glide_start: c.glide_start,
          withdrawal_rate: rec.rule.withdrawal_rate,
          feasible: c.feasible,
          score: c.score,
          ce: c.certainty_equivalent,
        }))
      : [
          {
            id: rec.rule.id ?? `flat_${rec.rule.saving_rate.toFixed(2)}_g${rec.rule.glide_start}`,
            name: rec.rule.name.replace(/^Recommended:\s*/i, ""),
            saving_kind: rec.rule.saving_kind ?? "flat",
            saving_params: rec.rule.saving_params ?? { rate: rec.rule.saving_rate },
            saving_rate: rec.rule.saving_rate,
            glide_start: rec.rule.glide_start,
            withdrawal_rate: rec.rule.withdrawal_rate,
            feasible: rec.search.constraint_met,
            score: rec.comparison.recommended.summary.draft_score ?? 0,
            ce: rec.comparison.recommended.summary.draft_ce ?? 0,
          },
        ];

  // Draw common random futures (matching lifecycle_sim/futures.py lognormal formulas)
  const rand = mulberry32(freshSeed);
  const randn = makeNormal(rand);
  const sigma = market.equity_vol;
  const mu = Math.log(1 + market.equity_mean) - (sigma ** 2) / 2;
  const sv = rec.pay_scenario?.shock_vol ?? 0.02;

  const eqReturns: Float64Array[] = [];
  const payShocks: Float64Array[] = [];
  const allEq: number[] = [];
  const allShocks: number[] = [];
  const nWorkYears = Math.max(0, household.retire_age - household.age);

  for (let p = 0; p < nPaths; p++) {
    const eq = new Float64Array(nYears);
    const sh = new Float64Array(nYears);
    for (let t = 0; t < nYears; t++) {
      const rEq = Math.exp(mu + sigma * randn()) - 1;
      const mult = sv > 0 ? Math.exp(sv * randn() - (sv ** 2) / 2) : 1.0;
      eq[t] = rEq;
      sh[t] = mult;
      allEq.push(rEq);
      if (t < nWorkYears) allShocks.push(mult);
    }
    eqReturns.push(eq);
    payShocks.push(sh);
  }

  const top3: TopPolicyItem[] = [];
  let winnerSim: ReturnType<typeof simulateRuleClient> | null = null;

  specs.forEach((spec, idx) => {
    const simOut = simulateRuleClient(
      spec,
      household,
      market,
      expectedIncomes,
      needs,
      pensionBase,
      eqReturns,
      payShocks
    );
    if (idx === 0) winnerSim = simOut;
    // Use exact Python backend bands for Rank #1 so KPI numbers match 100% identically
    const bands =
      idx === 0
        ? {
            ...rec.bands,
            saving_rate_by_age:
              rec.bands.saving_rate_by_age ?? simOut.bands.saving_rate_by_age,
          }
        : simOut.bands;

    top3.push({
      rank: idx + 1,
      id: spec.id,
      name: spec.name,
      saving_kind: spec.saving_kind,
      saving_params: spec.saving_params,
      saving_rate: spec.saving_rate,
      glide_start: spec.glide_start,
      withdrawal_rate: spec.withdrawal_rate,
      feasible: spec.feasible,
      bands,
    });
  });

  const win = winnerSim!;
  const sortedIdx = win.retWealth
    .map((val, idx) => ({ val, idx }))
    .sort((a, b) => a.val - b.val);

  const pickAt = (q: number) =>
    sortedIdx[Math.min(sortedIdx.length - 1, Math.max(0, Math.round(q * (sortedIdx.length - 1))))].idx;

  const min_idx = sortedIdx[0]?.idx ?? 0;
  const p5_idx = pickAt(0.05);
  const median_idx = pickAt(0.5);
  const p95_idx = pickAt(0.95);
  const max_idx = sortedIdx[sortedIdx.length - 1]?.idx ?? 0;

  // Pick nSamplePaths quantile-stratified real trajectories between p2 and p98
  const chosenSet = new Set<number>([p5_idx, median_idx, p95_idx]);
  for (let i = 0; i < nSamplePaths; i++) {
    const q = 0.02 + (0.96 * i) / Math.max(1, nSamplePaths - 1);
    chosenSet.add(pickAt(q));
  }
  const paths: SamplePathItem[] = Array.from(chosenSet)
    .slice(0, Math.max(nSamplePaths, 3))
    .map((pIdx) => ({
      path_idx: pIdx,
      tag:
        pIdx === p5_idx
          ? "p5"
          : pIdx === median_idx
            ? "median"
            : pIdx === p95_idx
              ? "p95"
              : "sample",
      wealth: Array.from(win.wealthPaths[pIdx]),
      wealth_at_retirement: win.retWealth[pIdx],
      shortfall_years: win.shortfallYears[pIdx],
    }));

  // Selected single stochastic path: prefer real Python POST /explain rows!
  const chosenPathIdx =
    requestedPath !== null && requestedPath >= 0 && requestedPath < nPaths
      ? requestedPath
      : median_idx;

  let selectedRows: StochasticPathRow[];
  let selectedRetWealth: number;
  let selectedShortfallYears: number;

  if (explain && explain.future.rows.length > 0) {
    selectedRows = explain.future.rows.map((row, t) => {
      const expInc = expectedIncomes[t] || row.income || 1;
      return {
        ...row,
        income_shock: row.working && expInc > 0 ? row.income / expInc : 1.0,
        saving_rate_used:
          row.working && row.income > 1e-6
            ? Math.max(0, Math.min(1, (row.income - row.spend) / row.income))
            : 0,
        bond_share: 1 - row.stock_share,
        shortfall: row.spend < row.need - 1e-6,
      };
    });
    const retRow = selectedRows.find((r) => r.age === household.retire_age);
    selectedRetWealth = retRow ? retRow.start : selectedRows[selectedRows.length - 1].end;
    selectedShortfallYears = selectedRows.filter((r) => r.shortfall).length;
  } else {
    // Pure fallback if /explain wasn't reachable
    const pIdx = chosenPathIdx;
    const spec = specs[0];
    selectedRows = [];
    let w = household.wealth;
    for (let t = 0; t < nYears; t++) {
      const age = household.age + t;
      const working = age < household.retire_age;
      const y = working ? expectedIncomes[t] * payShocks[pIdx][t] : pensionBase;
      const c = Math.min(
        Math.max(
          working
            ? targetConsumption(spec, careerShareAt(age, household.service_start_age, household.retire_age), y, needs[t])
            : y + spec.withdrawal_rate * w,
          0
        ),
        w + y
      );
      const e = Math.min(1, Math.max(0, (spec.glide_start - age) / 100));
      const rs = eqReturns[pIdx][t];
      const pr = e * rs + (1 - e) * market.safe_return;
      const inv = w + y - c;
      const end = inv * (1 + pr);
      selectedRows.push({
        age,
        working,
        start: w,
        income: y,
        income_shock: working ? payShocks[pIdx][t] : 1.0,
        need: needs[t],
        spend: c,
        saving_rate_used: working && y > 1e-6 ? Math.max(0, Math.min(1, (y - c) / y)) : 0,
        invested: inv,
        stock_share: e,
        bond_share: 1 - e,
        stock_return: rs,
        bond_return: market.safe_return,
        portfolio_return: pr,
        end,
        shortfall: c < needs[t] - 1e-6,
      });
      w = end;
    }
    selectedRetWealth = win.retWealth[pIdx];
    selectedShortfallYears = win.shortfallYears[pIdx];
  }

  return {
    seed: rec.search.search_seed,
    fresh_seed: freshSeed,
    n_paths: nPaths,
    source: "preview",
    top3,
    sample_paths: {
      ages: rec.bands.ages,
      retire_age: household.retire_age,
      highlights: { min_idx, p5_idx, median_idx, p95_idx, max_idx },
      paths,
    },
    histograms: {
      equity_returns: buildHistogram(allEq, 24, 0.5),
      income_shocks: buildHistogram(allShocks.length ? allShocks : [1.0], 20, 0.5),
      retirement_wealth: buildHistogram(win.retWealth, 24, 1.0),
    },
    selected_path: {
      path_idx: explain ? explain.future.path : chosenPathIdx,
      wealth_at_retirement: selectedRetWealth,
      shortfall_years: selectedShortfallYears,
      rows: selectedRows,
    },
  };
}
