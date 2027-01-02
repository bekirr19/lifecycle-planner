import { describe, expect, it } from "vitest";
import { buildMonteCarloPreview, careerShareAt } from "./mcFallback";
import {
  deriveSavingRateByAge,
  describeProfileBadge,
  describeRulePlain,
  describeSavingScheduleLive,
  formatSavingSchedule,
  modelToWizardProfile,
  wizardProfileToModel,
} from "./wizardProfile";
import {
  DEFAULT_HOUSEHOLD,
  DEFAULT_MARKET,
  DEFAULT_MAX_SHORT_SHARE,
  DEFAULT_SCORE_CONFIG,
  DEFAULT_WIZARD_PROFILE,
  RecommendResponse,
  RuleResult,
} from "../types";

describe("Wizard personality <-> model parameter mapping", () => {
  it("maps the default balanced Wizard profile to clean default overrides", () => {
    const { overrides, maxShortShare } = wizardProfileToModel(DEFAULT_WIZARD_PROFILE);
    expect(overrides.score).toBeUndefined();
    expect(maxShortShare).toBe(DEFAULT_MAX_SHORT_SHARE);
    expect(modelToWizardProfile(DEFAULT_SCORE_CONFIG, DEFAULT_MAX_SHORT_SHARE)).toEqual(
      DEFAULT_WIZARD_PROFILE
    );
  });

  it("maps cautious / future / strong legacy / strict safety and round-trips cleanly", () => {
    const profile = {
      risk: "cautious" as const,
      patience: "future" as const,
      bequest: "strong" as const,
      safety: "strict" as const,
    };
    const { overrides, maxShortShare } = wizardProfileToModel(profile);
    expect(overrides.score?.gamma).toBe(5.0);
    expect(overrides.score?.beta).toBe(0.99);
    expect(overrides.score?.bequest_weight).toBe(4.0);
    expect(maxShortShare).toBe(0.02);

    const back = modelToWizardProfile(
      { ...DEFAULT_SCORE_CONFIG, ...overrides.score },
      maxShortShare
    );
    expect(back).toEqual(profile);
    expect(describeProfileBadge(profile)).toContain("Cautious");
    expect(describeProfileBadge(profile)).toContain("Strong legacy");
  });

  it("preserves non-score overrides (market/pay) when updating Wizard profile", () => {
    const existing = { market: { equity_mean: 0.06 }, pay: { shock_vol: 0.05 } };
    const { overrides, maxShortShare } = wizardProfileToModel(
      { risk: "growth", patience: "today", bequest: "some", safety: "flexible" },
      existing
    );
    expect(overrides.market).toEqual(existing.market);
    expect(overrides.pay).toEqual(existing.pay);
    expect(overrides.score).toEqual({ gamma: 1.0, beta: 0.94, bequest_weight: 1.5 });
    expect(maxShortShare).toBe(0.10);
  });
});

describe("Time-varying saving descriptions and saving_rate_by_age derivation", () => {
  it("formats flat, ramp, and surplus rules in plain language", () => {
    expect(formatSavingSchedule("flat", { rate: 0.15 }, 0.15)).toBe("15% of pay");
    expect(formatSavingSchedule("ramp", { start: 0.05, end: 0.25 }, 0.05)).toBe("5% → 25%");
    expect(formatSavingSchedule("surplus", { surplus_share: 0.5 }, 0.1)).toBe("50% of surplus");

    const rampMsg = describeRulePlain(
      {
        saving_kind: "ramp",
        saving_params: { start: 0, end: 0.15 },
        saving_rate: 0.0439,
        glide_start: 90,
        withdrawal_rate: 0.04,
        equity_at_retirement: 0.25,
      },
      35,
      65
    );
    // This year's rate, not the first career year's rate (0%)
    expect(rampMsg).toContain("Save 4.4% of pay this year");
    expect(rampMsg).toContain("15% in your last working year");
    expect(rampMsg).not.toContain("Save 0%");
    expect(rampMsg).toContain("55% in Turkish stocks");

    const surplusMsg = describeRulePlain(
      {
        saving_kind: "surplus",
        saving_params: { surplus_share: 0.5 },
        saving_rate: 0.1,
        glide_start: 80,
        withdrawal_rate: 0.04,
        equity_at_retirement: 0.15,
      },
      35,
      65
    );
    expect(surplusMsg).toContain("50% of what remains");

    const retiredMsg = describeRulePlain(
      { saving_kind: "flat", saving_rate: 0, glide_start: 110, withdrawal_rate: 0.04, equity_at_retirement: 0.45 },
      65,
      65
    );
    expect(retiredMsg).toContain("4% of your savings");
    expect(retiredMsg).not.toContain("working years");

    const liveRamp = describeSavingScheduleLive(
      "ramp",
      { start: 0, end: 0.15 },
      0.0439,
      { age: 35, service_start_age: 23, retire_age: 65 }
    );
    expect(liveRamp.headline).toBe("4.4% now → 15% at 64");
    expect(liveRamp.detail).toContain("age 23");

    // Also computes cleanly when backend top3 omits top-level saving_rate
    const liveRampNoRate = describeSavingScheduleLive(
      "ramp",
      { start: 0, end: 0.15 },
      undefined,
      { age: 35, service_start_age: 23, retire_age: 65 }
    );
    expect(liveRampNoRate.headline).toBe("4.4% now → 15% at 64");
    expect(liveRampNoRate.headline).not.toContain("NaN");
  });

  it("uses backend saving_rate_by_age when supplied and falls back cleanly otherwise", () => {
    const baseBands: RuleResult = {
      name: "test",
      ages: [63, 64, 65, 66],
      wealth_p5: [100, 110, 120, 115],
      wealth_p25: [100, 115, 130, 125],
      wealth_p50: [100, 120, 140, 135],
      wealth_p75: [100, 125, 150, 145],
      wealth_p95: [100, 130, 160, 155],
      income_p50: [1000, 1000, 600],
      consumption_median: [900, 800, 620],
      need: [700, 700, 500],
      share_short_by_age: [0, 0, 0],
      summary: {
        median_wealth_at_retirement: 140,
        p5_wealth_at_retirement: 120,
        mean_consumption: 773,
        mean_shortfall_years: 0,
        share_paths_short: 0,
        share_paths_short_low: 0,
        share_paths_short_high: 0,
        median_wealth_at_end: 135,
      },
    };

    expect(deriveSavingRateByAge(baseBands, 65, 0.1)).toEqual([0.1, 0.2, 0]);
    const withBackend = { ...baseBands, saving_rate_by_age: [0.05, 0.25, 0] };
    expect(deriveSavingRateByAge(withBackend, 65, 0.1)).toEqual([0.05, 0.25, 0]);
  });
});

describe("Ramp timing in the offline preview", () => {
  it("starts from the age work started, like career_share() in Python", () => {
    expect(careerShareAt(23, 23, 65)).toBe(0);
    expect(careerShareAt(35, 23, 65)).toBeCloseTo(12 / 41);
    expect(careerShareAt(64, 23, 65)).toBe(1);
    expect(careerShareAt(40, 40, 41)).toBe(0);
  });
});

describe("Monte Carlo fallback preview builder", () => {
  it("produces deterministic Top 3 trajectories, 25 sample paths, and histograms", () => {
    const ages = Array.from({ length: 12 }, (_, i) => 60 + i);
    const nYears = 11;
    const dummyBands: RuleResult = {
      name: "Recommended",
      ages,
      wealth_p5: Array(12).fill(400),
      wealth_p25: Array(12).fill(500),
      wealth_p50: Array(12).fill(600),
      wealth_p75: Array(12).fill(700),
      wealth_p95: Array(12).fill(900),
      consumption_median: Array(nYears).fill(850),
      equity_weight: Array.from({ length: nYears }, (_, t) => Math.max(0, (80 - (60 + t)) / 100)),
      need: Array(nYears).fill(700),
      share_short_by_age: Array(nYears).fill(0.01),
      summary: {
        median_wealth_at_retirement: 600,
        p5_wealth_at_retirement: 400,
        mean_consumption: 850,
        mean_shortfall_years: 0.02,
        share_paths_short: 0.01,
        share_paths_short_low: 0.0,
        share_paths_short_high: 0.02,
        median_wealth_at_end: 600,
        draft_score: -5,
        draft_ce: 950,
      },
    };

    const mockRec: RecommendResponse = {
      market: { ...DEFAULT_MARKET, end_age: 70 },
      pay_scenario: { name: "Teacher", real_growth: 0, shock_vol: 0.02 },
      score_config: DEFAULT_SCORE_CONFIG,
      rule: {
        name: "Recommended: save 10%, stocks (80 − age)%",
        saving_rate: 0.1,
        glide_start: 80,
        withdrawal_rate: 0.04,
        equity_at_retirement: 0.15,
      },
      this_year: {
        age: 60,
        working: true,
        income: 1000,
        need: 700,
        save: 100,
        spend: 900,
        saving_rate_used: 0.1,
        need_guard_binding: false,
        savings_after: 400,
        equity_weight: 0.2,
        equity: 80,
        bonds: 320,
      },
      retirement: {
        age: 65,
        wealth_p5: 400,
        wealth_p25: 500,
        wealth_p50: 600,
        wealth_p75: 700,
        wealth_p95: 900,
      },
      bands: dummyBands,
      comparison: {
        recommended: { name: "Rec", summary: dummyBands.summary },
        steady: { name: "Steady", summary: dummyBands.summary },
        age: { name: "Age", summary: dummyBands.summary },
        cautious: { name: "Cautious", summary: dummyBands.summary },
      },
      search: {
        n_candidates: 3,
        n_feasible: 3,
        constraint_met: true,
        max_short_share: 0.05,
        saving_rates: [0.05, 0.1, 0.15],
        glide_starts: [80, 90],
        search_seed: 2026,
        fresh_seed: 1002029,
        n_paths: 120,
        runtime_seconds: 0.05,
        candidates: [
          {
            name: "s=10%, glide80",
            saving_rate: 0.1,
            glide_start: 80,
            score: -5.0,
            certainty_equivalent: 950,
            share_paths_short: 0.01,
            feasible: true,
            selected: true,
          },
          {
            name: "s=15%, glide90",
            saving_rate: 0.15,
            glide_start: 90,
            score: -5.2,
            certainty_equivalent: 940,
            share_paths_short: 0.02,
            feasible: true,
            selected: false,
          },
          {
            name: "s=5%, glide80",
            saving_rate: 0.05,
            glide_start: 80,
            score: -5.4,
            certainty_equivalent: 930,
            share_paths_short: 0.03,
            feasible: true,
            selected: false,
          },
        ],
      },
    };

    const h = { ...DEFAULT_HOUSEHOLD, age: 60, retire_age: 65 };
    const out1 = buildMonteCarloPreview({ household: h, rec: mockRec, explain: null, requestedPath: null });
    const out2 = buildMonteCarloPreview({ household: h, rec: mockRec, explain: null, requestedPath: null });

    expect(out1.source).toBe("preview");
    expect(out1.top3).toHaveLength(3);
    expect(out1.top3[0].rank).toBe(1);
    expect(out1.sample_paths.paths.length).toBe(25);
    expect(out1.sample_paths.paths.some((p) => p.tag === "p5")).toBe(true);
    expect(out1.sample_paths.paths.some((p) => p.tag === "median")).toBe(true);
    expect(out1.sample_paths.paths.some((p) => p.tag === "p95")).toBe(true);
    expect(out1.histograms.equity_returns.counts.length).toBe(24);
    expect(out1.histograms.retirement_wealth.p50).toBe(out2.histograms.retirement_wealth.p50);
  });
});
