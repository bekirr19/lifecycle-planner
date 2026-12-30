import {
  BequestProfile,
  DEFAULT_MAX_SHORT_SHARE,
  DEFAULT_SCORE_CONFIG,
  DEFAULT_WIZARD_PROFILE,
  ModelOverrides,
  PatienceProfile,
  RecommendedRule,
  RiskProfile,
  RuleResult,
  SafetyProfile,
  SavingKind,
  SavingParams,
  ScoreConfigParams,
  WizardProfile,
} from "../types";

export const RISK_MAP: Record<RiskProfile, { gamma: number; label: string; short: string }> = {
  cautious: { gamma: 5.0, label: "Protect my peace of mind", short: "Cautious" },
  balanced: { gamma: 2.0, label: "Stay balanced through dips", short: "Balanced" },
  growth: { gamma: 1.0, label: "Lean into long-term growth", short: "Growth-minded" },
};

export const PATIENCE_MAP: Record<PatienceProfile, { beta: number; label: string; short: string }> = {
  today: { beta: 0.94, label: "Enjoy more today", short: "Present-focused" },
  balanced: { beta: 0.97, label: "Balance today & retirement", short: "Balanced" },
  future: { beta: 0.99, label: "Prioritize retirement comfort", short: "Future-focused" },
};

export const BEQUEST_MAP: Record<BequestProfile, { lambda: number; label: string; short: string }> = {
  none: { lambda: 0.0, label: "Spend it on my own life", short: "Self-funded" },
  some: { lambda: 1.5, label: "Leave a modest cushion", short: "Modest legacy" },
  strong: { lambda: 4.0, label: "Leave a strong legacy", short: "Strong legacy" },
};

export const SAFETY_MAP: Record<SafetyProfile, { maxShort: number; label: string; short: string }> = {
  strict: { maxShort: 0.02, label: "Almost never (≤ 2% chance)", short: "Strict safety" },
  standard: { maxShort: 0.05, label: "Rarely (≤ 5% chance)", short: "Standard safety" },
  flexible: { maxShort: 0.10, label: "Can tighten if needed (≤ 10%)", short: "Flexible safety" },
};

/** Maps plain-language Wizard personality answers into exact backend score overrides & shortfall cap. */
export function wizardProfileToModel(
  profile: WizardProfile,
  existingOverrides: ModelOverrides = {}
): { overrides: ModelOverrides; maxShortShare: number } {
  const gamma = RISK_MAP[profile.risk].gamma;
  const beta = PATIENCE_MAP[profile.patience].beta;
  const bequest_weight = BEQUEST_MAP[profile.bequest].lambda;
  const maxShortShare = SAFETY_MAP[profile.safety].maxShort;

  const scoreNext: NonNullable<ModelOverrides["score"]> = { ...(existingOverrides.score ?? {}) };
  if (Math.abs(gamma - DEFAULT_SCORE_CONFIG.gamma) > 1e-6) scoreNext.gamma = gamma;
  else delete scoreNext.gamma;

  if (Math.abs(beta - DEFAULT_SCORE_CONFIG.beta) > 1e-6) scoreNext.beta = beta;
  else delete scoreNext.beta;

  if (Math.abs(bequest_weight - DEFAULT_SCORE_CONFIG.bequest_weight) > 1e-6) {
    scoreNext.bequest_weight = bequest_weight;
  } else {
    delete scoreNext.bequest_weight;
  }

  const nextOverrides: ModelOverrides = { ...existingOverrides };
  if (Object.keys(scoreNext).length > 0) {
    nextOverrides.score = scoreNext;
  } else {
    delete nextOverrides.score;
  }

  return { overrides: nextOverrides, maxShortShare };
}

/** Finds the closest Wizard personality card to the active (gamma, beta, bequest, maxShortShare). */
export function modelToWizardProfile(
  scoreCfg: ScoreConfigParams = DEFAULT_SCORE_CONFIG,
  maxShortShare: number = DEFAULT_MAX_SHORT_SHARE
): WizardProfile {
  const risk: RiskProfile =
    scoreCfg.gamma >= 3.5 ? "cautious" : scoreCfg.gamma <= 1.4 ? "growth" : "balanced";
  const patience: PatienceProfile =
    scoreCfg.beta <= 0.955 ? "today" : scoreCfg.beta >= 0.98 ? "future" : "balanced";
  const bequest: BequestProfile =
    scoreCfg.bequest_weight >= 2.75 ? "strong" : scoreCfg.bequest_weight >= 0.5 ? "some" : "none";
  const safety: SafetyProfile =
    maxShortShare <= 0.03 ? "strict" : maxShortShare >= 0.075 ? "flexible" : "standard";
  return { risk, patience, bequest, safety };
}

export function isDefaultWizardProfile(profile: WizardProfile): boolean {
  return (
    profile.risk === DEFAULT_WIZARD_PROFILE.risk &&
    profile.patience === DEFAULT_WIZARD_PROFILE.patience &&
    profile.bequest === DEFAULT_WIZARD_PROFILE.bequest &&
    profile.safety === DEFAULT_WIZARD_PROFILE.safety
  );
}

/** Human-readable personality summary badge (e.g. "Balanced · Future-focused"). */
export function describeProfileBadge(profile: WizardProfile): string {
  const parts: string[] = [RISK_MAP[profile.risk].short];
  if (profile.patience !== "balanced") parts.push(PATIENCE_MAP[profile.patience].short);
  if (profile.bequest !== "none") parts.push(BEQUEST_MAP[profile.bequest].short);
  if (profile.safety !== "standard") parts.push(SAFETY_MAP[profile.safety].short);
  if (parts.length === 1) parts.push("Standard safety");
  return parts.join(" · ");
}

/** Returns the saving family label for pills & tables. */
export function savingKindLabel(kind?: SavingKind): string {
  if (kind === "ramp") return "Step-up";
  if (kind === "surplus") return "Surplus";
  return "Steady";
}

/** Short formula-free summary of a rule's saving schedule. */
export function formatSavingSchedule(
  kind: SavingKind | undefined,
  params: SavingParams | undefined,
  fallbackRate: number
): string {
  if (kind === "ramp" && params?.start != null && params?.end != null) {
    return `${Math.round(params.start * 100)}% → ${Math.round(params.end * 100)}%`;
  }
  if (kind === "surplus" && params?.surplus_share != null) {
    return `${Math.round(params.surplus_share * 100)}% of surplus`;
  }
  return `${Math.round((params?.rate ?? fallbackRate) * 100)}% of pay`;
}

/** Plain-language explanation of the recommended saving & allocation strategy for end users. */
export function describeRulePlain(
  rule: Pick<RecommendedRule, "saving_kind" | "saving_params" | "saving_rate" | "glide_start" | "withdrawal_rate" | "equity_at_retirement">,
  age: number,
  retireAge: number
): string {
  // One decimal below 10%, so a 4.4% start is not shown as 4%
  const pct = (x: number) => `${Number((x * 100).toFixed(x < 0.1 ? 1 : 0))}%`;
  const stockNow = Math.round(Math.min(1, Math.max(0, (rule.glide_start - age) / 100)) * 100);
  const stockRet = Math.round(rule.equity_at_retirement * 100);

  if (age >= retireAge) {
    return `You are retired, so you live on your pension plus ${pct(rule.withdrawal_rate)} of your savings each year. Keep ${stockNow}% in Turkish stocks today and shift 1 point a year toward safer bonds.`;
  }

  let savingPart: string;
  if (rule.saving_kind === "ramp" && rule.saving_params?.start != null && rule.saving_params?.end != null) {
    // saving_params.start is the rate of the first career year; saving_rate is this year's rate
    savingPart = `Save ${pct(rule.saving_rate)} of pay this year and step up a little every year, to ${pct(rule.saving_params.end)} in your last working year`;
  } else if (rule.saving_kind === "surplus" && rule.saving_params?.surplus_share != null) {
    savingPart = `Save ${Math.round(rule.saving_params.surplus_share * 100)}% of what remains after essential household bills — automatically saving less in tight years and more once major expenses end`;
  } else {
    savingPart = `Aim to save ${Math.round(rule.saving_rate * 100)}% of your income during working years while always protecting essential household needs`;
  }

  return `${savingPart}. Invest ${stockNow}% in Turkish stocks today and automatically shift toward safer bonds down to ${stockRet}% by retirement at ${retireAge}.`;
}

/**
 * Returns effective saving rate by age (length = bands.need.length).
 * Uses backend `saving_rate_by_age` when available (Bekir's upgraded contract),
 * otherwise accurately derives median (income - spending) / income during working years.
 */
export function deriveSavingRateByAge(
  bands: RuleResult,
  retireAge: number,
  fallbackRate: number
): number[] {
  if (bands.saving_rate_by_age && bands.saving_rate_by_age.length === bands.need.length) {
    return bands.saving_rate_by_age;
  }
  const n = bands.need.length;
  const out: number[] = [];
  for (let t = 0; t < n; t++) {
    const age = bands.ages[t];
    if (age >= retireAge) {
      out.push(0);
      continue;
    }
    const inc = bands.income_p50?.[t];
    const cons = bands.consumption_median[t];
    if (inc !== undefined && inc > 1e-6) {
      out.push(Math.max(0, Math.min(1, (inc - cons) / inc)));
    } else {
      out.push(fallbackRate);
    }
  }
  return out;
}
