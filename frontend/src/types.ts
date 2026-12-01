export type RuleId = "steady" | "age" | "cautious" | "custom";
export type PayScenarioId = "grow" | "flat";

export interface Household {
  age: number;
  service_start_age: number;
  retire_age: number;
  income: number;
  partner_income: number;
  wealth: number;
  spending_need: number;
  need_per_child: number;
  children: number;
}

export interface CustomRuleParams {
  saving_rate: number;
  equity_share: number;
  withdrawal_rate: number;
}

export interface SimulateRequest {
  household: Household;
  custom_rule: CustomRuleParams;
  pay_scenario: PayScenarioId;
  seed: number;
  n_paths: number;
}

export interface MarketParams {
  end_age: number;
  equity_mean: number;
  equity_vol: number;
  safe_return: number;
  accrual: number;
  accrual_cap: number;
  pensionable_share: number;
  child_years: number;
}

export interface PayScenarioParams {
  name: string;
  real_growth: number;
  shock_vol: number;
}

export interface ScoreConfigParams {
  gamma: number;
  beta: number;
  c_floor: number;
  bequest_weight: number;
}

export interface RuleSummary {
  median_wealth_at_retirement: number;
  p5_wealth_at_retirement: number;
  mean_consumption: number;
  mean_shortfall_years: number;
  share_paths_short: number;
  share_paths_short_low: number;
  share_paths_short_high: number;
  median_wealth_at_end: number;
  draft_score?: number;
  draft_score_low?: number;
  draft_score_high?: number;
  draft_ce?: number;
  draft_ce_low?: number;
  draft_ce_high?: number;
}

export interface RuleResult {
  name: string;
  ages: number[];
  wealth_p5: number[];
  wealth_p25: number[];
  wealth_p50: number[];
  wealth_p75: number[];
  wealth_p95: number[];
  consumption_median: number[];
  equity_weight?: number[];
  need: number[];
  share_short_by_age: number[];
  summary: RuleSummary;
}

export interface SimulateResponse {
  seed: number;
  n_paths: number;
  market: MarketParams;
  pay_scenario: PayScenarioParams;
  score_config?: ScoreConfigParams;
  rules: Record<RuleId, RuleResult>;
}

export interface ExampleHousehold {
  key: string;
  name: string;
  description: string;
  household: Household;
}

export interface RuleMeta {
  id: RuleId;
  name: string;
  desc: string;
  color: string;
}

export const DEFAULT_HOUSEHOLD: Household = {
  age: 35,
  service_start_age: 23,
  retire_age: 65,
  income: 1057,
  partner_income: 0,
  wealth: 300,
  spending_need: 750,
  need_per_child: 100,
  children: 2,
};

export const FALLBACK_EXAMPLE: ExampleHousehold = {
  key: "teacher",
  name: "Teacher family",
  description:
    "A teacher (grade 1/4), a spouse who does not work, and two children aged 4 and 10.",
  household: DEFAULT_HOUSEHOLD,
};

export const RULE_ORDER: RuleId[] = ["steady", "age", "cautious", "custom"];

export const BASE_RULE_META: Record<RuleId, RuleMeta> = {
  steady: {
    id: "steady",
    name: "Steady saver",
    desc: "Save 10%, hold 60% in stocks, withdraw 4% a year.",
    color: "#1D6A55",
  },
  age: {
    id: "age",
    name: "Age-based",
    desc: "Save 10%, hold (100 − age)% in stocks, withdraw 4% a year.",
    color: "#2F6FDB",
  },
  cautious: {
    id: "cautious",
    name: "Cautious",
    desc: "Save 10%, hold 20% in stocks, withdraw 4% a year.",
    color: "#B46A1A",
  },
  custom: {
    id: "custom",
    name: "Your rule",
    desc: "Set saving rate, stock share, and retirement withdrawal rate.",
    color: "#7C3AED",
  },
};

export interface RecommendRequest {
  household: Household;
  pay_scenario: PayScenarioId;
  seed: number;
  n_paths: number;
}

export interface YearPlan {
  age: number;
  working: boolean;
  income: number;
  need: number;
  save: number;
  spend: number;
  saving_rate_used: number;
  need_guard_binding: boolean;
  savings_after: number;
  equity_weight: number;
  equity: number;
  bonds: number;
}

export interface RecommendedRule {
  name: string;
  saving_rate: number;
  glide_start: number;
  withdrawal_rate: number;
  equity_at_retirement: number;
}

export interface RecommendResponse {
  rule: RecommendedRule;
  this_year: YearPlan;
  retirement: {
    age: number;
    wealth_p5: number;
    wealth_p25: number;
    wealth_p50: number;
    wealth_p75: number;
    wealth_p95: number;
  };
  bands: RuleResult;
  comparison: Record<"recommended" | "steady" | "age" | "cautious", { name: string; summary: RuleSummary }>;
  search: {
    n_candidates: number;
    n_feasible: number;
    constraint_met: boolean;
    max_short_share: number;
    saving_rates: number[];
    glide_starts: number[];
    search_seed: number;
    fresh_seed: number;
    n_paths: number;
    runtime_seconds: number;
  };
}
