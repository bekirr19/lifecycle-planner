export type RuleId = "steady" | "age" | "cautious" | "custom";
export type PayScenarioId = "career" | "civil" | "public" | "grow" | "flat";
export type SavingKind = "flat" | "ramp" | "surplus";

export interface SavingParams {
  rate?: number | null;
  start?: number | null;
  end?: number | null;
  surplus_share?: number | null;
}

export const PAY_SCENARIO_LABELS: Record<PayScenarioId, { short: string; label: string }> = {
  career: { short: "Teacher 657", label: "Teacher career (Law 657 + titles)" },
  civil: { short: "Clerk + nurse 657", label: "Clerk and nurse careers (Law 657, no titles)" },
  public: { short: "Public (Aktuğ)", label: "Public-sector graduate (Aktuğ 2017)" },
  grow: { short: "Old +1%/yr", label: "Old assumption (+1%/yr steady)" },
  flat: { short: "Flat real", label: "Flat real (keeps up with inflation)" },
};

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
  housing: "rent" | "own" | "mortgage";
  /** Yearly rent, thousand TL; counted only while housing is "rent". */
  rent: number;
  /** Yearly home-loan payments, thousand TL; counted only while housing is "mortgage". */
  mortgage_payment: number;
  mortgage_years: number;
  /** true: runs a car; false: public transport; null: travel not counted. */
  car: boolean | null;
}

export interface NeedParts {
  basics: number;
  children: number;
  home: number;
  travel: number;
}

export interface CustomRuleParams {
  saving_rate: number;
  equity_share: number;
  withdrawal_rate: number;
}

export interface MarketOverrides {
  end_age?: number;
  equity_mean?: number;
  equity_vol?: number;
  safe_return?: number;
  pensionable_share?: number;
  child_years?: number;
}

export interface PayOverrides {
  real_growth?: number;
  shock_vol?: number;
  titles?: boolean;
}

export interface ScoreOverrides {
  gamma?: number;
  beta?: number;
  c_floor?: number;
  bequest_weight?: number;
}

export interface ModelOverrides {
  market?: MarketOverrides;
  pay?: PayOverrides;
  score?: ScoreOverrides;
}

export interface SimulateRequest {
  household: Household;
  custom_rule: CustomRuleParams;
  pay_scenario: PayScenarioId;
  seed: number;
  n_paths: number;
  overrides?: ModelOverrides;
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
  path?: "teacher" | "clerk" | "nurse" | "public" | null;
  partner_path?: "teacher" | "clerk" | "nurse" | "public" | null;
  titles?: boolean;
}

export interface ScoreConfigParams {
  gamma: number;
  beta: number;
  c_floor: number;
  bequest_weight: number;
}

export const DEFAULT_MARKET: MarketParams = {
  end_age: 90,
  equity_mean: 0.04,
  equity_vol: 0.24,
  safe_return: 0.02,
  accrual: 0.02,
  accrual_cap: 0.9,
  pensionable_share: 0.7,
  child_years: 15,
};

export const DEFAULT_SCORE_CONFIG: ScoreConfigParams = {
  gamma: 2.0,
  beta: 0.97,
  c_floor: 1.0,
  bequest_weight: 0.0,
};

export const DEFAULT_MAX_SHORT_SHARE = 0.05;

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
  income_p5?: number[];
  income_p50?: number[];
  income_p95?: number[];
  consumption_median: number[];
  saving_rate_by_age?: number[];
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
  pay_scenario?: PayScenarioId;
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
  spending_need: 356,
  need_per_child: 71,
  children: 2,
  housing: "rent",
  rent: 349,
  mortgage_payment: 0,
  mortgage_years: 0,
  car: false,
};

export const FALLBACK_EXAMPLE: ExampleHousehold = {
  key: "teacher",
  name: "Teacher family",
  description:
    "A specialist teacher with 12 years of service (grade 5/2), a partner who does not work, and two children aged 4 and 10. They rent and have no car.",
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
  max_short_share?: number;
  overrides?: ModelOverrides;
}

export interface YearPlan {
  age: number;
  working: boolean;
  income: number;
  need: number;
  need_parts?: NeedParts;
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
  id?: string;
  name: string;
  saving_kind?: SavingKind;
  saving_params?: SavingParams;
  saving_rate: number;
  glide_start: number;
  withdrawal_rate: number;
  equity_at_retirement: number;
}

export interface GridCandidateItem {
  id?: string;
  name: string;
  saving_kind?: SavingKind;
  saving_params?: SavingParams;
  saving_rate: number;
  glide_start: number;
  score: number;
  certainty_equivalent: number;
  share_paths_short: number;
  feasible: boolean;
  selected: boolean;
}

export interface DeterministicTraceRow {
  t: number;
  age: number;
  working: boolean;
  wealth_start: number;
  income: number;
  need: number;
  consumption: number;
  saved: number;
  invested: number;
  equity_weight: number;
  portfolio_return: number;
  wealth_end: number;
  shortfall: boolean;
  grade?: number;
  step?: number;
  title?: string;
}

export interface CareerPoint {
  age: number;
  years: number;
  pay: number;
  pay_grow_1pct: number;
  pay_flat: number;
  grade?: number;
  step?: number;
  title?: string;
}

export interface PensionInfo {
  service_years: number;
  accrual: number;
  pensionable_share: number;
  average_pay: number;
  pension: number;
  last_pay: number;
}

export interface TheoryShares {
  merton: number;
  gamma: number;
  ages: number[];
  with_future_pay: number[];
  ours: number[];
  future_pay_value: number[];
  savings_median: number[];
}

export interface RecommendResponse {
  market?: MarketParams;
  pay_scenario?: PayScenarioParams;
  score_config?: ScoreConfigParams;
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
  career_path?: CareerPoint[];
  pension_info?: PensionInfo;
  theory_shares?: TheoryShares;
  deterministic_trace?: DeterministicTraceRow[];
  search: {
    n_candidates: number;
    n_feasible: number;
    constraint_met: boolean;
    max_short_share: number;
    saving_families?: SavingKind[];
    saving_rates: number[];
    glide_starts: number[];
    search_seed: number;
    fresh_seed: number;
    n_paths: number;
    runtime_seconds: number;
    top?: {
      id?: string;
      name: string;
      saving_kind?: SavingKind;
      saving_params?: SavingParams;
      saving_rate: number;
      glide_start: number;
      certainty_equivalent: number;
      share_paths_short: number;
    }[];
    candidates?: GridCandidateItem[];
  };
}

/* ==================== MONTE CARLO, EXPLAIN & SENSITIVITY CONTRACTS ==================== */

export interface ExplainRequest extends RecommendRequest {
  path: number;
}

export interface StochasticPathRow {
  age: number;
  working: boolean;
  start: number;
  income: number;
  income_shock?: number;
  need: number;
  spend: number;
  saving_rate_used?: number;
  invested: number;
  stock_share: number;
  bond_share?: number;
  stock_return: number;
  bond_return: number;
  portfolio_return: number;
  end: number;
  shortfall?: boolean;
}

export interface ExplainResponse {
  career: CareerPoint[];
  pension: PensionInfo;
  theory: TheoryShares;
  candidates: {
    saving_rate: number;
    glide_start: number;
    certainty_equivalent: number;
    share_paths_short: number;
    chosen: boolean;
  }[];
  future: {
    path: number;
    rows: StochasticPathRow[];
  };
}

export interface MonteCarloRequest extends RecommendRequest {
  path?: number | null;
  n_sample_paths?: number;
}

export interface TopPolicyItem {
  rank: number;
  id: string;
  name: string;
  saving_kind: SavingKind;
  saving_params?: SavingParams;
  saving_rate?: number;
  glide_start: number;
  withdrawal_rate: number;
  feasible: boolean;
  bands: RuleResult;
}

export interface SamplePathItem {
  path_idx: number;
  tag: "p5" | "median" | "p95" | "sample";
  wealth: number[];
  wealth_at_retirement: number;
  shortfall_years: number;
}

export interface HistogramData {
  edges: number[];
  counts: number[];
  mean: number;
  std?: number;
  p5?: number;
  p50?: number;
  p95?: number;
}

export interface MonteCarloResponse {
  seed: number;
  fresh_seed: number;
  n_paths: number;
  /** "backend" when served by POST /monte-carlo; "preview" when synthesized from /recommend + /explain */
  source?: "backend" | "preview";
  top3: TopPolicyItem[];
  sample_paths: {
    ages: number[];
    retire_age: number;
    highlights: {
      min_idx: number;
      p5_idx: number;
      median_idx: number;
      p95_idx: number;
      max_idx: number;
    };
    paths: SamplePathItem[];
  };
  histograms: {
    equity_returns: HistogramData;
    income_shocks: HistogramData;
    retirement_wealth: HistogramData;
  };
  selected_path: {
    path_idx: number;
    wealth_at_retirement: number;
    shortfall_years: number;
    rows: StochasticPathRow[];
  };
}

export interface SensitivityRow {
  group: string;
  label: string;
  change: string;
  rule_id?: string;
  saving_kind?: SavingKind;
  saving_params?: SavingParams;
  saving_rate: number;
  glide_start: number;
  stock_share: number;
  save: number;
  wealth_at_retirement: number;
  share_short: number;
}

export interface SensitivityResponse {
  rows: SensitivityRow[];
}

/* ==================== CUSTOMER WIZARD PERSONALITY PROFILE ==================== */

export type RiskProfile = "cautious" | "balanced" | "growth";
export type PatienceProfile = "today" | "balanced" | "future";
export type BequestProfile = "none" | "some" | "strong";
export type SafetyProfile = "strict" | "standard" | "flexible";

export interface WizardProfile {
  risk: RiskProfile;
  patience: PatienceProfile;
  bequest: BequestProfile;
  safety: SafetyProfile;
}

export const DEFAULT_WIZARD_PROFILE: WizardProfile = {
  risk: "balanced",
  patience: "balanced",
  bequest: "none",
  safety: "standard",
};
