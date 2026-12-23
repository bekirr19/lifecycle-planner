export type RuleId = "steady" | "age" | "cautious" | "custom";
export type PayScenarioId = "career" | "public" | "grow" | "flat";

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
  pay_scenario: PayScenarioId;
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
  income: 1041,
  partner_income: 0,
  wealth: 300,
  spending_need: 637,
  need_per_child: 127,
  children: 2,
};

export const FALLBACK_EXAMPLE: ExampleHousehold = {
  key: "teacher",
  name: "Teacher family",
  description:
    "A specialist teacher with 12 years of service (grade 5/2), a partner who does not work, and two children aged 4 and 10.",
  household: DEFAULT_HOUSEHOLD,
  pay_scenario: "career",
};

export const RULE_ORDER: RuleId[] = ["steady", "age", "cautious", "custom"];

export const BASE_RULE_META: Record<RuleId, RuleMeta> = {
  steady: {
    id: "steady",
    name: "Steady saver",
    desc: "60% of savings in stocks at every age.",
    color: "#1D6A55",
  },
  age: {
    id: "age",
    name: "Age-based",
    desc: "Stocks fall with age: (100 − age)%, so 65% at 35 and 35% at 65.",
    color: "#2F6FDB",
  },
  cautious: {
    id: "cautious",
    name: "Cautious",
    desc: "Only 20% in stocks at every age, the rest in bonds.",
    color: "#B46A1A",
  },
  custom: {
    id: "custom",
    name: "Your rule",
    desc: "Set your own saving rate, stock share and withdrawal.",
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

export type EvidenceKind = "law" | "published" | "assumption" | "input";

export interface EvidenceParameter {
  group: string;
  name: string;
  value: string;
  kind: EvidenceKind;
  why: string;
  effect: string;
  sources: string[];
}

/** Monthly TL, July-December 2026. */
export interface TeacherPayRow {
  years: number;
  grade: number;
  step: number;
  title: string;
  indicator_pay: number;
  base_pay: number;
  seniority_pay: number;
  service_pay: number;
  extra_pay: number;
  title_pay: number;
  gross: number;
  deductions: number;
  net: number;
}

export interface EvidenceResponse {
  parameters: EvidenceParameter[];
  sources: Record<string, { label: string; url: string }>;
  teacher_scale: TeacherPayRow[];
  teacher_scale_no_titles: TeacherPayRow[];
  oecd_teacher_pay: Record<"0" | "10" | "15" | "top", number>;
  public_by_age: { age: number; index: number }[];
}

export interface FutureRow {
  age: number;
  working: boolean;
  start: number;
  income: number;
  need: number;
  spend: number;
  invested: number;
  stock_share: number;
  stock_return: number;
  bond_return: number;
  portfolio_return: number;
  end: number;
}

export interface ExplainResponse {
  career: {
    age: number;
    years: number;
    pay: number;
    pay_grow_1pct: number;
    pay_flat: number;
    grade?: number;
    step?: number;
    title?: string;
  }[];
  pension: {
    service_years: number;
    accrual: number;
    pensionable_share: number;
    average_pay: number;
    pension: number;
    last_pay: number;
  };
  theory: {
    merton: number;
    gamma: number;
    ages: number[];
    with_future_pay: number[];
    ours: number[];
    future_pay_value: number[];
    savings_median: number[];
  };
  candidates: {
    saving_rate: number;
    glide_start: number;
    certainty_equivalent: number;
    share_paths_short: number;
    chosen: boolean;
  }[];
  future: { path: number; rows: FutureRow[] };
}

export interface SensitivityRow {
  group: string;
  label: string;
  change: string;
  saving_rate: number;
  glide_start: number;
  stock_share: number;
  save: number;
  wealth_at_retirement: number;
  share_short: number;
}
