import { needToday, formatGlide, formatMoney, formatPct, formatPerMonth, formatYearlyMoney, SourceKind } from "./format";
import { FormulaId } from "./components/MathFormula";
import {
  DEFAULT_MARKET,
  DEFAULT_MAX_SHORT_SHARE,
  DEFAULT_SCORE_CONFIG,
  Household,
  MarketParams,
  PayScenarioParams,
  RecommendResponse,
  RuleId,
  ScoreConfigParams,
  SimulateResponse,
} from "./types";

export type ResearchSectionId =
  | "theory"
  | "formulas"
  | "rules-provenance"
  | "optimization"
  | "sensitivity"
  | "ledger";

export type ExplainTopicId =
  | "this_year_save"
  | "this_year_spend"
  | "asset_split"
  | "wealth_projection"
  | "shortfall_risk"
  | "crra_score"
  | "grid_search"
  | "income_pension";

export interface ExplainContext {
  household: Household;
  selectedRule: RuleId;
  sim: SimulateResponse | null;
  rec: RecommendResponse | null;
}

export interface LiveStep {
  label: string;
  expression: string;
  result: string;
}

export interface ProvenanceBadge {
  item: string;
  source: SourceKind;
  detail: string;
}

export interface ExplainContent {
  id: ExplainTopicId;
  title: string;
  kicker: string;
  plainSummary: string;
  formulaId: FormulaId;
  researchSection: ResearchSectionId;
  liveSteps: LiveStep[];
  provenance: ProvenanceBadge[];
  theoryNote: string;
}

export interface GovernanceRow {
  item: string;
  category: "parameter" | "rule";
  value: string;
  source: SourceKind;
  whoDecided: string;
  rationale: string;
  limitation: string;
  links?: { label: string; href: string }[];
}

export const SOURCE_BADGE_LABELS: Record<SourceKind, string> = {
  user: "User input",
  published: "Published / Law",
  design: "Our model rule",
  review: "Assumption — advisor review",
  setting: "Simulation setting",
};

function activeMarket(ctx: ExplainContext): MarketParams {
  return ctx.rec?.market ?? ctx.sim?.market ?? DEFAULT_MARKET;
}

function activeScore(ctx: ExplainContext): ScoreConfigParams {
  return ctx.rec?.score_config ?? ctx.sim?.score_config ?? DEFAULT_SCORE_CONFIG;
}

function activePay(ctx: ExplainContext): PayScenarioParams {
  return (
    ctx.rec?.pay_scenario ??
    ctx.sim?.pay_scenario ?? { name: "Pay grows", real_growth: 0.01, shock_vol: 0.02 }
  );
}

export function buildExplainContent(topic: ExplainTopicId, ctx: ExplainContext): ExplainContent {
  const h = ctx.household;
  const mk = activeMarket(ctx);
  const sc = activeScore(ctx);
  const pay = activePay(ctx);
  const rec = ctx.rec;
  const plan = rec?.this_year;
  const rule = rec?.rule;
  const totalPay = h.income + h.partner_income;
  const { total: totalNeed, text: needText } = needToday(h, plan?.need_parts);
  const serviceYears = Math.max(0, h.retire_age - h.service_start_age);
  const accrualRate = Math.min(mk.accrual_cap, mk.accrual * serviceYears);
  const effectivePensionShare = accrualRate * mk.pensionable_share;

  switch (topic) {
    case "this_year_save": {
      const targetRate = rule ? rule.saving_rate : 0.1;
      const usedRate = plan ? plan.saving_rate_used : targetRate;
      const saveAmount = plan ? plan.save : totalPay * targetRate;
      const working = plan ? plan.working : h.age < h.retire_age;
      const params = rule?.saving_params;
      const savingRuleText =
        rule?.saving_kind === "ramp"
          ? "raises the saved share of net pay in a straight line over the career"
          : rule?.saving_kind === "surplus"
            ? "saves a fixed share of what is left of net pay after the need"
            : "targets a fixed share of net pay to save";
      // How this year's rate follows from the chosen rule
      const rateSteps =
        rule?.saving_kind === "ramp" && params?.start != null && params?.end != null
          ? [
              {
                label: "This year's rate on the ramp (s_t)",
                expression: `${formatPct(params.start)} + (${h.age} − ${h.service_start_age}) / (${h.retire_age} − 1 − ${h.service_start_age}) × (${formatPct(params.end)} − ${formatPct(params.start)})`,
                result: formatPct(targetRate),
              },
            ]
          : rule?.saving_kind === "surplus" && params?.surplus_share != null
            ? [
                {
                  label: "This year's rate from the surplus rule (s_t)",
                  expression: `${formatPct(params.surplus_share)} × max(0, ${formatYearlyMoney(totalPay)} − ${formatYearlyMoney(totalNeed)}) / ${formatYearlyMoney(totalPay)}`,
                  result: formatPct(targetRate),
                },
              ]
            : [];

      return {
        id: topic,
        title: working ? "How this year's saving amount is calculated" : "How retirement withdrawal is calculated",
        kicker: "Cash-flow decision · Year 0",
        plainSummary: working
          ? `While working, the rule ${savingRuleText}, but never pushes this year's spending below the household's stated need (need protection guard).`
          : "After retirement, the household lives on its simplified Law 5510 pension plus a fixed percentage withdrawal from accumulated savings.",
        formulaId: "policy",
        researchSection: "formulas",
        liveSteps: working
          ? [
              {
                label: "Household net pay (Y₀)",
                expression: `${formatYearlyMoney(h.income)} own + ${formatYearlyMoney(h.partner_income)} partner`,
                result: formatYearlyMoney(totalPay),
              },
              ...rateSteps,
              {
                label: "Target saving this year (rate × pay)",
                expression: `${formatPct(targetRate)} × ${formatYearlyMoney(totalPay)}`,
                result: formatYearlyMoney(totalPay * targetRate),
              },
              {
                label: "Spending need this year (N₀)",
                expression: needText,
                result: formatYearlyMoney(totalNeed),
              },
              {
                label: "Need protection guard",
                expression: plan?.need_guard_binding
                  ? `Binding: max spending floor cuts saving to ${formatPct(usedRate)}`
                  : `Not binding: spending (${formatYearlyMoney(totalPay - saveAmount)}) ≥ need (${formatYearlyMoney(totalNeed)})`,
                result: `${formatYearlyMoney(saveAmount)} / yr (${formatPerMonth(saveAmount)} / mo)`,
              },
            ]
          : [
              {
                label: "Annual 5510 pension (Y_ret)",
                expression: `${formatPct(accrualRate)} × ${formatPct(mk.pensionable_share)} × ${formatYearlyMoney(totalPay)}`,
                result: formatYearlyMoney(plan?.income ?? effectivePensionShare * totalPay),
              },
              {
                label: "Savings withdrawal",
                expression: `${formatPct(rule?.withdrawal_rate ?? 0.04)} × ${formatYearlyMoney(h.wealth)}`,
                result: formatYearlyMoney((rule?.withdrawal_rate ?? 0.04) * h.wealth),
              },
            ],
        provenance: [
          {
            item: "Saving rule",
            source: "design",
            detail: "Best of 80 tested rules (saving a fixed share, a share that rises over the career, or a share of the surplus after need) by CRRA utility, within the shortfall limit.",
          },
          {
            item: "Need protection guard (protect_need)",
            source: "design",
            detail: "Our rule-family design choice so high-cost child-rearing years do not trigger artificial shortfalls.",
          },
          {
            item: "Retirement withdrawal rate (4%)",
            source: "review",
            detail: "Fixed baseline rule inspired by Bengen (1994); kept constant across search candidates to keep the grid small.",
          },
        ],
        theoryNote:
          "In Merton (1969) and Cocco, Gomes & Maenhout (2005), consumption is chosen continuously as a nonlinear function of cash-on-hand and age. Following the project specification, we approximate that behavior with an interpretable, transparent saving-rate rule guarded by household need.",
      };
    }

    case "this_year_spend": {
      const spend = plan ? plan.spend : Math.max(0, totalPay - totalPay * (rule?.saving_rate ?? 0.1));
      return {
        id: topic,
        title: "Spending this year vs. household need",
        kicker: "Consumption & Need · Year 0",
        plainSummary:
          "Consumption C₀ is whatever remains of income after saving (or pension plus 4% withdrawal if retired). Borrowing is prohibited, so C_t can never exceed W_t + Y_t.",
        formulaId: "policy",
        researchSection: "rules-provenance",
        liveSteps: [
          {
            label: "Available income this year (Y₀)",
            expression: h.age < h.retire_age ? "Own + partner net pay" : "Simplified 5510 pension",
            result: formatYearlyMoney(plan?.income ?? totalPay),
          },
          {
            label: "Planned spending (C₀)",
            expression: `${formatYearlyMoney(plan?.income ?? totalPay)} − ${formatYearlyMoney(plan?.save ?? 0)} saved`,
            result: `${formatYearlyMoney(spend)} / yr (${formatPerMonth(spend)} / mo)`,
          },
          {
            label: "Spending need benchmark (N₀)",
            expression: needText,
            result: formatYearlyMoney(totalNeed),
          },
          {
            label: "Shortfall check (C₀ < N₀)",
            expression: spend < totalNeed - 1e-6 ? "Spending below need" : "Spending covers need",
            result: spend < totalNeed - 1e-6 ? "Shortfall" : "Covered (+margin)",
          },
        ],
        provenance: [
          {
            item: "Example household need baseline",
            source: "review",
            detail: "TÜİK 2025 spending per equivalent adult (33,521 TL a month × 41.5% basic items, in November 2026 prices) × family size (adult 1, partner 0.5, child 0.3). Counts food, home goods, clothing, communication, personal care, health, education and home bills. Which items count as basic is our choice: restaurants, tobacco, leisure and insurance are left out.",
          },
          {
            item: "Home",
            source: "review",
            detail: "Rent is typed in; examples start from the average asking rent in Türkiye (29,099 TL a month, November 2026). Rent continues after retiring. A home-loan payment is fixed in lira, so expected inflation (central bank survey) makes it lighter each year.",
          },
          {
            item: "Travel",
            source: "review",
            detail: "With a car: 128k TL a year for fuel (TÜİK average 13,581 km), tax, traffic insurance, inspection, service and tyres; buying the car is left out. Without a car: public transport share of TÜİK spending, by family size.",
          },
          {
            item: "Child-cost duration",
            source: "review",
            detail: `Currently ${mk.child_years} years for all children simultaneously (documented simplification).`,
          },
          {
            item: "No-borrowing constraint",
            source: "published",
            detail: "Required by project specification: 0 ≤ C_t ≤ W_t + Y_t.",
          },
        ],
        theoryNote:
          "Per the learning guide, the spending need N_t is a benchmark to measure downside shortfalls, not a guaranteed affordable floor — if wealth plus income falls below N_t in a severe downturn, consumption is capped at available cash-on-hand.",
      };
    }

    case "asset_split": {
      const glideStart = rule?.glide_start ?? 100;
      const wNow = plan ? plan.equity_weight : Math.min(1, Math.max(0, (glideStart - h.age) / 100));
      const wRet = Math.min(1, Math.max(0, (glideStart - h.retire_age) / 100));
      const investable = plan ? plan.savings_after : h.wealth + totalPay * 0.05;
      return {
        id: topic,
        title: "Stock fund (BIST 100) vs. Government bonds (DİBS)",
        kicker: "Portfolio Allocation & Glide Path",
        plainSummary:
          "Investable savings are split between a risky equity index fund (BIST 100) and a risk-free real government bond (DİBS). The equity weight starts higher while young and drops by 1 percentage point every year.",
        formulaId: "policy",
        researchSection: "theory",
        liveSteps: [
          {
            label: "Investable savings after year-0 cash flow",
            expression: `W₀ (${formatYearlyMoney(h.wealth)}) + save (${formatYearlyMoney(plan?.save ?? 0)})`,
            result: formatYearlyMoney(investable),
          },
          {
            label: `Glide path weight at age ${h.age}`,
            expression: `clip((${glideStart} − ${h.age}) / 100, 0, 1)`,
            result: `${Math.round(wNow * 100)}% stocks / ${Math.round((1 - wNow) * 100)}% bonds`,
          },
          {
            label: "Stock fund allocation (BIST 100)",
            expression: `${Math.round(wNow * 100)}% × ${formatYearlyMoney(investable)}`,
            result: formatYearlyMoney(wNow * investable),
          },
          {
            label: "Government bonds allocation (DİBS)",
            expression: `${Math.round((1 - wNow) * 100)}% × ${formatYearlyMoney(investable)}`,
            result: formatYearlyMoney((1 - wNow) * investable),
          },
          {
            label: `Equity share at retirement (age ${h.retire_age})`,
            expression: `clip((${glideStart} − ${h.retire_age}) / 100, 0, 1)`,
            result: `${Math.round(wRet * 100)}% stocks`,
          },
        ],
        provenance: [
          {
            item: "Glide path family (g − age)%",
            source: "review",
            detail: "Less risk with age follows the literature; the straight line and its values are our choice. Inspired by Bogle's 'age in bonds' rule and target-date funds; g ∈ {80, 90, 100, 110, 120} is searched per household.",
          },
          {
            item: "BIST 100 real return & volatility",
            source: "review",
            detail: `Mean ${formatPct(mk.equity_mean)} (assumption for review); volatility ${formatPct(mk.equity_vol)} from Taşkıran (2026) monthly s.d. 6.84% × √12.`,
          },
          {
            item: "DİBS real return",
            source: "review",
            detail: `${formatPct(mk.safe_return)} cautious real return (TÜİK 12-month real DİBS +3.62% to June 2026, earlier years negative).`,
          },
        ],
        theoryNote:
          "Why does stock share decline with age? In Merton (1969) without labor income, optimal risky share w* = (μ − r)/(γσ²) is constant. Cocco, Gomes & Maenhout (2005) show that for a young worker, future labor income acts like a large, bond-like implicit asset (human capital), justifying high equity exposure early on and gradual de-risking as retirement approaches.",
      };
    }

    case "wealth_projection": {
      const retMed = rec?.retirement.wealth_p50 ?? 0;
      const retP5 = rec?.retirement.wealth_p5 ?? 0;
      const nPaths = rec?.search.n_paths ?? ctx.sim?.n_paths ?? 1000;
      const mu = Math.log(1 + mk.equity_mean) - (mk.equity_vol ** 2) / 2;
      return {
        id: topic,
        title: "How projected savings & fan bands are generated",
        kicker: "Annual Budget Equation & Monte Carlo",
        plainSummary:
          "Each simulated future steps year by year from today to age 90. Every year, income arrives, spending is deducted, and remaining wealth earns a blended return of random lognormal BIST 100 returns and fixed DİBS bond returns.",
        formulaId: "budget",
        researchSection: "formulas",
        liveSteps: [
          {
            label: "Lognormal equity drift (μ)",
            expression: `ln(1 + ${formatPct(mk.equity_mean)}) − (${formatPct(mk.equity_vol)})² / 2`,
            result: `${(mu * 100).toFixed(2)}% log-mean`,
          },
          {
            label: "Monte Carlo paths & seed",
            expression: `${nPaths.toLocaleString("en-US")} independent paths · fresh seed ${rec?.search.fresh_seed ?? ctx.sim?.seed ?? 2026}`,
            result: "Common random numbers",
          },
          {
            label: `Median savings at age ${h.retire_age} (50th pct)`,
            expression: "Middle path across all simulated futures (real TL)",
            result: formatMoney(retMed),
          },
          {
            label: `Downside 1-in-20 future (5th pct)`,
            expression: "Only 5% of simulated paths end below this level",
            result: formatMoney(retP5),
          },
        ],
        provenance: [
          {
            item: "Budget timing equation",
            source: "published",
            detail: "Exact annual timing specified in the project learning guide: W_{t+1} = (W_t + Y_t − C_t)(1 + R_p).",
          },
          {
            item: "Real-terms accounting (no separate inflation)",
            source: "design",
            detail: "All amounts are in constant Nov 2026 purchasing power; inflation risk on bonds is a known simplification.",
          },
          {
            item: "Simulation horizon (end_age)",
            source: "review",
            detail: `Fixed end age ${mk.end_age}; stochastic mortality / longevity risk is not modelled.`,
          },
        ],
        theoryNote:
          "All rules are simulated on the exact same matrix of random shocks (common random numbers), so differences between rules reflect policy choices rather than Monte Carlo noise. Decisions at year t only see W_t, Y_t, and age — never future shocks (verified by automated no-lookahead tests).",
      };
    }

    case "shortfall_risk": {
      const sum = rec?.comparison.recommended.summary;
      const pShort = sum?.share_paths_short ?? 0;
      const pLo = sum?.share_paths_short_low ?? 0;
      const pHi = sum?.share_paths_short_high ?? 0;
      const maxCap = rec?.search.max_short_share ?? DEFAULT_MAX_SHORT_SHARE;
      return {
        id: topic,
        title: "Chance of falling short (Downside Risk)",
        kicker: "Shortfall Metric & 95% Confidence Interval",
        plainSummary:
          "A simulated future counts as 'falling short' if household spending C_t drops below basic spending need N_t in at least one year between today and end age.",
        formulaId: "grid",
        researchSection: "optimization",
        liveSteps: [
          {
            label: "Shortfall indicator per year",
            expression: "Shortfall_{m,t} = 1 if C_{m,t} < N_t",
            result: `${sum ? sum.mean_shortfall_years.toFixed(1) : "0.0"} avg yrs / path`,
          },
          {
            label: "Share of paths falling short at least once",
            expression: `Across ${(rec?.search.n_paths ?? 1000).toLocaleString("en-US")} unseen fresh paths`,
            result: formatPct(pShort),
          },
          {
            label: "95% Monte Carlo confidence interval",
            expression: "p̂ ± 1.96 · √(p̂(1 − p̂) / M)",
            result: `${formatPct(pLo)} to ${formatPct(pHi)}`,
          },
          {
            label: "Feasibility threshold in policy search",
            expression: `Candidate rejected if shortfall > ${formatPct(maxCap)}`,
            result: pShort <= maxCap + 1e-9 ? "Within safety cap" : "Above safety cap",
          },
        ],
        provenance: [
          {
            item: `Shortfall cap (${formatPct(maxCap)})`,
            source: "review",
            detail: "Our team's risk-budget assumption during grid search; adjustable live in Research Lab.",
          },
          {
            item: "95% sampling uncertainty interval",
            source: "published",
            detail: "Required by the specification ('report sampling uncertainty and failures').",
          },
        ],
        theoryNote:
          "Reporting both CRRA expected utility and an explicit probability-of-shortfall constraint bridges economic theory (smooth concave preferences) with practical retirement planning (avoiding severe living-standard drops).",
      };
    }

    case "crra_score": {
      const sum = rec?.comparison.recommended.summary;
      return {
        id: topic,
        title: "CRRA Utility & Certainty-Equivalent Spending",
        kicker: "Economic Objective Function",
        plainSummary:
          "CRRA (Constant Relative Risk Aversion) utility values extra consumption more when spending is low than when it is already high. Because raw utility numbers have no natural unit and are hard to read, we invert the score into 'Certainty-Equivalent (CE) annual spending': the constant, risk-free yearly spending that gives the exact same lifetime satisfaction.",
        formulaId: "crra",
        researchSection: "sensitivity",
        liveSteps: [
          {
            label: "Risk aversion (γ) & discount factor (β)",
            expression: `γ = ${sc.gamma.toFixed(1)}, β = ${sc.beta.toFixed(2)}, floor = ${formatYearlyMoney(sc.c_floor)}, bequest λ = ${sc.bequest_weight.toFixed(1)}`,
            result: sc.gamma === 1 ? "Log utility u(x)=ln(x)" : "Concave CRRA",
          },
          {
            label: "Raw discounted lifetime score (U)",
            expression: "Mean across all fresh paths",
            result: sum?.draft_score !== undefined ? sum.draft_score.toFixed(3) : "—",
          },
          {
            label: "Certainty-Equivalent annual spending (CE)",
            expression: "u⁻¹(U / Σ β^t) — higher is better",
            result:
              sum?.draft_ce !== undefined
                ? `${formatYearlyMoney(sum.draft_ce)} / yr (${formatPerMonth(sum.draft_ce)} / mo)`
                : "—",
          },
          {
            label: "95% CI on Certainty-Equivalent",
            expression: "Propagated from path-level score standard error",
            result:
              sum?.draft_ce_low !== undefined && sum?.draft_ce_high !== undefined
                ? `${formatYearlyMoney(sum.draft_ce_low)} – ${formatYearlyMoney(sum.draft_ce_high)}`
                : "—",
          },
        ],
        provenance: [
          {
            item: "CRRA utility functional form",
            source: "published",
            detail: "Standard lifecycle finance objective from Merton (1969) and Cocco, Gomes & Maenhout (2005).",
          },
          {
            item: `γ = ${sc.gamma}, β = ${sc.beta}, λ = ${sc.bequest_weight}`,
            source: "review",
            detail: "Baseline calibration to confirm with advisor; notice that β = 0.97 and λ = 0 naturally favor moderate saving when 5510 pension covers ~59% of pay.",
          },
        ],
        theoryNote:
          "Higher γ makes the household penalize bad-state consumption drops more strongly (pushing toward safer portfolios and higher buffers). Higher β makes the household more patient (increasing the recommended saving rate). You can test both live in Research Lab → Sensitivity.",
      };
    }

    case "grid_search": {
      const s = rec?.search;
      return {
        id: topic,
        title: "How the recommended rule was selected",
        kicker: "Bounded Policy Search & Out-of-Sample Test",
        plainSummary:
          "Instead of hard-coding one rule, the engine exhaustively tests 35 candidate glide-path rules on the same simulated futures, filters out rules with excessive shortfall risk, picks the highest CRRA utility score, and re-tests it on brand-new unseen futures.",
        formulaId: "grid",
        researchSection: "optimization",
        liveSteps: [
          {
            label: "Search grid (Γ)",
            expression: `${s?.saving_rates.length ?? 7} saving rates (0%–30%) × ${s?.glide_starts.length ?? 5} glide starts (80–120)`,
            result: `${s?.n_candidates ?? 35} candidate rules`,
          },
          {
            label: "Safety filter (shortfall ≤ cap)",
            expression: `Candidates with shortfall ≤ ${formatPct(s?.max_short_share ?? 0.05)}`,
            result: `${s?.n_feasible ?? 0} of ${s?.n_candidates ?? 35} feasible`,
          },
          {
            label: "Winner on search seed",
            expression: `Search seed ${s?.search_seed ?? 2026} (${s ? (s.runtime_seconds * 1000).toFixed(0) : "—"} ms)`,
            result: rec ? `Save ${formatPct(rec.rule.saving_rate)}, ${formatGlide(rec.rule.glide_start)}` : "—",
          },
          {
            label: "Out-of-sample verification (fresh paths)",
            expression: `Re-evaluated on unseen seed ${s?.fresh_seed ?? 1002029} (${s?.n_paths ?? 1000} paths)`,
            result: "Prevents selection bias",
          },
        ],
        provenance: [
          {
            item: "Bounded grid search + fresh-path re-test",
            source: "published",
            detail: "Explicitly specified in the project specification ('bounded policy search', 'compare on fresh simulation paths').",
          },
          {
            item: "Grid bounds (0–30% save, glide 80–120)",
            source: "design",
            detail: "Compact interpretable rule family; keeps runtime ~100 ms while covering conservative to aggressive rules.",
          },
        ],
        theoryNote:
          "Why bounded grid search instead of Bellman dynamic programming? Solving the full continuous state-space Bellman equation (wealth, age, persistent income) is an optional extension in the spec; bounded policy search guarantees transparency, zero black-box instability, and instant interactive re-optimization.",
      };
    }

    case "income_pension": {
      const careerPath = rec?.career_path;
      const penInfo = rec?.pension_info;
      const firstPt = careerPath?.[0];
      const lastPt = careerPath?.[careerPath.length - 1];
      const pathDesc =
        pay.path === "teacher"
          ? `Law 657 teacher grades/steps (${firstPt?.grade}/${firstPt?.step} ${firstPt?.title ?? ""} → ${lastPt?.grade}/${lastPt?.step} ${lastPt?.title ?? ""})${pay.titles === false ? " · titles off" : " · Specialist 10y, Head 20y"}`
          : pay.path === "clerk"
            ? `Law 657 grades/steps, clerk (you) and nurse (partner): ${firstPt?.grade}/${firstPt?.step} → ${lastPt?.grade}/${lastPt?.step}, no titles`
          : pay.path === "public"
            ? "Public-sector graduate age-earnings curve (Aktuğ 2017; Aktuğ, Kuzubaş & Torul 2021)"
            : `Real growth g_Y = ${formatPct(pay.real_growth)}/yr · shock vol σ_Y = ${formatPct(pay.shock_vol)}`;
      return {
        id: topic,
        title: "Career pay progression, shock variance & Law 5510 pension",
        kicker: "Income Process & Retirement Income",
        plainSummary:
          pay.path === "teacher"
            ? "During working years, pay follows the Turkish Law 657 grade/step scale (9/1 to 1/4, +1 bonus step per 8 clean years) plus Specialist (10 yrs) and Head teacher (20 yrs) titles, scaled to your starting pay. Past lower-pay years are included when computing the Law 5510 career-average pension."
            : pay.path === "clerk"
            ? "During working years, both partners climb the Law 657 grade/step scale (9/1 to 1/4, +1 bonus step per 8 clean years), each with the pay rates of their own job. There are no career titles, and promotions that need an exam are left out."
            : "During working years, real net pay follows the selected career or growth profile plus lognormal shocks. At retirement, income switches to a simplified Law 5510 pension based on service years and career-average net pay.",
        formulaId: "income",
        researchSection: "formulas",
        liveSteps: [
          {
            label: "Starting household net pay (Y₀)",
            expression: `${formatYearlyMoney(h.income)} own + ${formatYearlyMoney(h.partner_income)} partner`,
            result: `${formatYearlyMoney(totalPay)} / yr`,
          },
          {
            label: "Career pay path",
            expression: pathDesc,
            result: lastPt ? `Ends at ${formatYearlyMoney(lastPt.pay)}/yr` : pay.name,
          },
          {
            label: "Career-average pay (incl. past years)",
            expression: `Service years: ${serviceYears} (${h.service_start_age} → ${h.retire_age})`,
            result: penInfo ? `${formatYearlyMoney(penInfo.average_pay)} / yr` : `${serviceYears} yrs`,
          },
          {
            label: "Estimated Law 5510 pension",
            expression: `min(90%, 2% × ${serviceYears}) × ${formatPct(mk.pensionable_share)} × career avg`,
            result: penInfo
              ? `${formatYearlyMoney(penInfo.pension)} / yr (${formatPerMonth(penInfo.pension)} / mo)`
              : `${formatPct(effectivePensionShare)} of avg pay`,
          },
        ],
        provenance: [
          {
            item: pay.path === "teacher" ? "Law 657 grade/step + ÖMK career titles" : pay.path === "clerk" ? "Law 657 grade/step, clerk and nurse" : pay.path === "public" ? "Public-sector graduate curve (Aktuğ 2017/2021)" : "Pay trend & shock assumption",
            source: pay.path ? "published" : "review",
            detail:
              pay.path === "teacher"
                ? "July–Dec 2026 civil-servant pay coefficients, Law 7417 additional indicators, Specialist (10y) & Head teacher (20y) title pay — gross verified against published 1/1 teacher payslip."
                : pay.path === "clerk"
                  ? "July–Dec 2026 coefficients and each job's additional indicator; pay rates by grade reproduce published (unofficial) clerk and nurse pay tables within 2 TL a month. Night shifts and hospital performance pay are left out."
                : pay.path === "public"
                  ? "Published empirical log-income-by-age profile for Turkish public-sector university graduates (+69% from age 22 to 57)."
                  : "Constant-slope scenario kept for comparison against actual Turkish career scales.",
          },
          {
            item: `Yearly pay shock σ_Y = ${formatPct(pay.shock_vol)}`,
            source: "review",
            detail:
              "Small transitory shock reflecting civil-servant job tenure; adjust σ_Y live in Research Lab to test private-sector income volatility.",
          },
          {
            item: `Law 5510 accrual (${formatPct(accrualRate)}) & pensionable share (${formatPct(mk.pensionable_share)})`,
            source: "published",
            detail: "2% per service year capped at 90% (Law 5510); 70% pensionable share is an assumption to review.",
          },
        ],
        theoryNote:
          "Cocco, Gomes & Maenhout (2005) show that realistic career earnings profiles (rising early, flattening once top grade is reached) shape optimal saving and equity exposure. Modeling Law 657 progression and past lower-pay years avoids overstating both late-career wages and the 5510 pension.",
      };
    }
  }
}

/** Complete rule & parameter governance table for the Research Lab ("Who decided this?"). */
export function buildGovernanceRows(params: {
  household: Household;
  market: MarketParams;
  payScenario: PayScenarioParams;
  scoreConfig: ScoreConfigParams;
  maxShortShare: number;
  nPaths: number;
  seed: number;
}): GovernanceRow[] {
  const { household: h, market: mk, payScenario: pay, scoreConfig: sc, maxShortShare, nPaths, seed } = params;
  const serviceYears = Math.max(0, h.retire_age - h.service_start_age);
  const accrual = Math.min(mk.accrual_cap, mk.accrual * serviceYears);

  return [
    {
      item: "Annual budget & no-borrowing constraint",
      category: "rule",
      value: "0 ≤ C_t ≤ W_t + Y_t, 0 ≤ w_t ≤ 1",
      source: "published",
      whoDecided: "Project specification & learning guide",
      rationale: "Standard self-financing annual lifecycle budget equation with no debt and no short-selling.",
      limitation: "Annual step size ignores intra-year cash-flow timing and transaction fees.",
    },
    {
      item: "Stock fund (BIST 100) real volatility σ_eq",
      category: "parameter",
      value: `${formatPct(mk.equity_vol)} / yr`,
      source: "published",
      whoDecided: "Empirical literature",
      rationale: "Annualized from BIST 100 monthly standard deviation of 6.84% (2018–2025, Taşkıran 2026) × √12.",
      limitation: "Assumes i.i.d. lognormal returns; ignores fat tails and volatility clustering.",
      links: [
        {
          label: "Taşkıran (2026), Borsa Istanbul Review",
          href: "https://www.sciencedirect.com/science/article/pii/S2214845026001377",
        },
      ],
    },
    {
      item: "Stock fund (BIST 100) mean real return R̄_eq",
      category: "parameter",
      value: `${formatPct(mk.equity_mean)} / yr`,
      source: "review",
      whoDecided: "Team assumption (advisor review)",
      rationale: "Long-run real equity premium assumption (+2 pp above safe bonds). Testable live in Sensitivity Lab.",
      limitation: "Short-horizon real BIST 100 returns vary widely (e.g. −13.5% real in 2025 per TÜİK).",
    },
    {
      item: "Low-risk asset (DİBS government bonds) R_safe",
      category: "parameter",
      value: `${formatPct(mk.safe_return)} / yr`,
      source: "review",
      whoDecided: "Published benchmark + cautious team choice",
      rationale: "TÜİK reported +3.62% real DİBS return (12 months to June 2026), but earlier years were negative; 2% is a cautious middle ground.",
      limitation: "Modelled as constant real return; inflation-surprise risk on nominal bonds is omitted.",
      links: [
        {
          label: "TÜİK Financial Returns, June 2026",
          href: "https://www.bloomberght.com/haziran-da-en-yuksek-reel-getiri-dibs-te-oldu-3782279",
        },
      ],
    },
    {
      item: "Teacher career scale (Law 657 + Law 7417 + titles)",
      category: "parameter",
      value: "9/1 → 1/4 (+1/8y), Specialist 10y, Head 20y",
      source: "published",
      whoDecided: "Turkish Law 657, Law 7417 & ÖMK regulation",
      rationale:
        "July–Dec 2026 civil-servant pay coefficients (1.575512), indicator/ek gösterge tables, seniority pay, and Uzman/Başöğretmen allowances; verified against published 1/1 teacher payslip and bracketed by OECD Education at a Glance 2025.",
      limitation:
        "Assumes timely title completion and no disciplinary penalties; higher end-of-year income tax brackets are omitted.",
      links: [
        { label: "Law 657 (CSGB)", href: "https://csgb.gov.tr/Media/xmcphftj/657-sayılı-devlet-memurları-kanunu.pdf" },
        { label: "Law 7417 (Lexpera)", href: "https://www.lexpera.com.tr/resmi-gazete/metin/rg801y2022n31887k7417/1" },
        { label: "1/1 Payslip (memurlar.net)", href: "https://www.memurlar.net/maas/ogretmen/" },
        { label: "OECD 2025 (TEDMEM)", href: "https://tedmem.org/storage/writes/December2025/OoYkyGBs9MwxRabLIHec.pdf" },
      ],
    },
    {
      item: "Clerk and nurse pay scale (Law 657)",
      category: "parameter",
      value: "9/1 → 1/4 (+1/8y), no titles",
      source: "published",
      whoDecided: "Turkish Law 657; rates from published pay tables",
      rationale:
        "Same grade/step table as teachers, with each job's own additional indicator and pay rates. Reproduces published clerk and nurse pay tables within 2 TL a month.",
      limitation:
        "The pay tables are unofficial calculators. Exam promotions, night shifts and hospital performance pay are left out; both partners share one service start.",
      links: [
        { label: "Clerk pay table", href: "https://saffetcelik.com.tr/blog/memur-2026-maasi" },
        { label: "Nurse pay table", href: "https://saffetcelik.com.tr/blog/hemsire-2026-maasi" },
        { label: "Additional indicators", href: "https://sinavdefteri.com/rehber/memur-maaslari/ek-gosterge-tablosu/" },
      ],
    },
    {
      item: "Public-sector graduate pay profile",
      category: "parameter",
      value: "+69% from age 22 to 57",
      source: "published",
      whoDecided: "Aktuğ (2017) & Aktuğ, Kuzubaş & Torul (2021)",
      rationale:
        "Empirical log-income-by-age profile for public-sector university graduates in Türkiye (used when a partner's job is not known, and for comparison).",
      limitation: "Cross-sectional age-group comparison rather than one cohort tracked longitudinally.",
      links: [
        { label: "Empirical Economics (2021)", href: "https://doi.org/10.1007/s00181-020-01848-w" },
        { label: "Boğaziçi Thesis (2017)", href: "https://digitalarchive.library.bogazici.edu.tr/items/278fe958-021d-448f-8ec5-c0eab63810ae/full" },
      ],
    },
    {
      item: "Yearly pay shock volatility σ_Y & extra real growth g_Y",
      category: "parameter",
      value: `σ_Y = ${formatPct(pay.shock_vol)}, extra g_Y = ${formatPct(pay.real_growth)}/yr`,
      source: "review",
      whoDecided: "Team assumption (advisor review)",
      rationale:
        "Pay table itself holds constant in real terms (extra g_Y = 0 on career paths); small 2% shock reflects civil-servant job tenure. Adjustable live in Research Lab.",
      limitation: "Transitory i.i.d. shocks only; does not model separate permanent shocks or job loss.",
    },
    {
      item: "Law 5510 pension accrual rate",
      category: "parameter",
      value: `${formatPct(accrual)} (${serviceYears} yrs × 2%, cap 90%)`,
      source: "published",
      whoDecided: "Turkish Law No. 5510",
      rationale: "Statutory accrual rate of 2% per year of covered service, capped at 90%.",
      limitation: "Ignores cohort-specific minimum pension floors and updates in statutory multipliers.",
      links: [{ label: "Law 5510, article 29", href: "https://ms.hmb.gov.tr/uploads/2019/01/1.5.5510.pdf" }],
    },
    {
      item: "Pensionable share of net pay φ_pen",
      category: "parameter",
      value: formatPct(mk.pensionable_share),
      source: "review",
      whoDecided: "Team assumption (advisor review)",
      rationale: "Civil-servant pensions are computed on base salary components rather than all supplementary pay/allowances.",
      limitation: "Approximate multiplier; exact 5510 prime-earnings base varies by title and allowances.",
    },
    {
      item: "Example household spending need baseline",
      category: "parameter",
      value: needToday(h).text,
      source: "review",
      whoDecided: "TÜİK 2025 data + our choice of basic items (editable by user)",
      rationale: "TÜİK 2025 spending per equivalent adult (33,521 TL a month × 41.5% basic items, in November 2026 prices) × family size (adult 1, partner 0.5, child 0.3), plus the family's own rent or home loan, plus car or public transport costs. It does not depend on pay.",
      links: [
        { label: "TÜİK spending per adult (Diken)", href: "https://www.diken.com.tr/naki-bakir-tuketimin-agirlik-merkezi-zorunlu-harcamalara-kaymaya-devam-ediyor/" },
        { label: "TÜİK spending shares (CNBC-e)", href: "https://www.cnbce.com/veriler/tuik-son-tabloyu-acikladi-konut-kira-ulastirma-hangi-kaleme-ne-kadar-harcadik-h30893" },
      ],
      limitation: `Leaves out buying a car or home, restaurants, tobacco, leisure and insurance. All child costs end simultaneously after ${mk.child_years} years.`,
    },
    {
      item: "Need protection guard (protect_need)",
      category: "rule",
      value: "Enabled while working",
      source: "design",
      whoDecided: "Our team's policy-family design",
      rationale: "Prevents a mechanical saving rate from forcing spending below basic need during expensive child-rearing years when income is sufficient.",
      limitation: "Reduces realized saving in tight early years compared to the headline saving rate.",
    },
    {
      item: "Age-declining stock glide path w_t = (g − age)%",
      category: "rule",
      value: "g ∈ {80, 90, 100, 110, 120}",
      source: "review",
      whoDecided: "Direction from literature; straight line and values are our choice",
      rationale: "Captures Cocco, Gomes & Maenhout (2005) de-risking as human capital converts into financial wealth; 100 − age is the classic Bogle benchmark.",
      limitation: "Linear in age rather than wealth-to-income ratio.",
    },
    {
      item: "Post-retirement withdrawal rate α",
      category: "rule",
      value: "4.0% of wealth / yr",
      source: "review",
      whoDecided: "Bengen (1994) benchmark (fixed in search)",
      rationale: "Simple, interpretable drawdown rule kept fixed so the policy search focuses on saving rate and equity glide path.",
      limitation: "Does not adapt dynamically to remaining life expectancy (e.g., 1/remaining-years drawdown).",
    },
    {
      item: "CRRA objective (γ, β, c_floor, bequest λ)",
      category: "parameter",
      value: `γ=${sc.gamma}, β=${sc.beta}, floor=${formatYearlyMoney(sc.c_floor)}, λ=${sc.bequest_weight}`,
      source: "review",
      whoDecided: "Merton (1969) / CGM (2005) form + draft values",
      rationale: "Concave risk-averse utility over lifetime consumption; c_floor prevents −∞ at C_t = 0. Editable in Sensitivity Lab.",
      limitation: "Preference parameters are household-specific; λ = 0 ignores bequest motives by default.",
    },
    {
      item: "Policy search shortfall safety cap",
      category: "rule",
      value: `≤ ${formatPct(maxShortShare)} of futures`,
      source: "review",
      whoDecided: "Our team's risk constraint",
      rationale: "Filters out rules that chase expected utility at the expense of frequent drops below basic need.",
      limitation: "If no candidate meets the cap, the engine falls back to the candidate with the lowest shortfall rate.",
    },
    {
      item: "Simulation engine (CRN & fresh paths)",
      category: "rule",
      value: `${nPaths.toLocaleString("en-US")} paths · seed ${seed}`,
      source: "setting",
      whoDecided: "Standard Monte Carlo variance-reduction practice",
      rationale: "Common Random Numbers compare all rules on identical market/income shocks; fresh_seed (+1,000,003) avoids in-sample overfitting.",
      limitation: `Fixed end age ${mk.end_age}; longevity uncertainty is not simulated.`,
    },
  ];
}
