import { useEffect, useMemo, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { PlotlyChart } from "../components/PlotlyChart";
import { FormulaId, StandardFormula } from "../components/MathFormula";
import {
  buildGovernanceRows,
  ResearchSectionId,
  SOURCE_BADGE_LABELS,
} from "../explainTopics";
import { needToday,
  formatGlide,
  formatMoney,
  formatPct,
  formatPerMonth,
  formatYearlyMoney,
  SourceKind,
} from "../format";
import {
  BASE_RULE_META,
  DEFAULT_MARKET,
  DEFAULT_MAX_SHORT_SHARE,
  DEFAULT_SCORE_CONFIG,
  ExampleHousehold,
  GridCandidateItem,
  Household,
  ModelOverrides,
  PayScenarioId,
  RecommendResponse,
  SimulateResponse,
} from "../types";

interface ResearchViewProps {
  dark: boolean;
  examples: ExampleHousehold[];
  presetKey: string;
  household: Household;
  presetName: string;
  payScenario: PayScenarioId;
  seed: number;
  nPaths: number;
  maxShortShare: number;
  overrides: ModelOverrides;
  sim: SimulateResponse | null;
  rec: RecommendResponse | null;
  baselineRec: RecommendResponse | null;
  loading: boolean;
  recLoading: boolean;
  hasOverrides: boolean;
  targetSection: ResearchSectionId | null;
  onClearTargetSection: () => void;
  onSelectPreset: (ex: ExampleHousehold) => void;
  onChangePayScenario: (id: PayScenarioId) => void;
  onChangeSeed: (seed: number) => void;
  onChangeNPaths: (n: number) => void;
  onChangeMaxShortShare: (val: number) => void;
  onChangeOverrides: (next: ModelOverrides) => void;
  onResetOverrides: () => void;
  onSwitchToPlanner: () => void;
}

type ResearchTab = "overview" | "formulas" | "search" | "sources" | "audit";
type ControlGroup = "prefs" | "income" | "markets";
type HeroChartMode = "wealth" | "income" | "glide";
type PipelineStage = "income" | "policy" | "budget" | "crra" | "plan";

interface QuickExperiment {
  id: string;
  label: string;
  overrides: ModelOverrides;
  maxShortShare: number;
}

const QUICK_EXPERIMENTS: QuickExperiment[] = [
  { id: "default", label: "Baseline", overrides: {}, maxShortShare: DEFAULT_MAX_SHORT_SHARE },
  { id: "beta99", label: "Patient (β=0.99)", overrides: { score: { beta: 0.99 } }, maxShortShare: DEFAULT_MAX_SHORT_SHARE },
  { id: "gamma5", label: "Cautious (γ=5)", overrides: { score: { gamma: 5.0 } }, maxShortShare: DEFAULT_MAX_SHORT_SHARE },
  { id: "sigma10", label: "Risky pay (σ=10%)", overrides: { pay: { shock_vol: 0.1 } }, maxShortShare: DEFAULT_MAX_SHORT_SHARE },
];

function formatDeltaPp(curr: number, base: number): string | null {
  const diff = Math.round((curr - base) * 1000) / 10;
  if (Math.abs(diff) < 0.05) return null;
  return `${diff > 0 ? "+" : ""}${diff} pp`;
}

function formatDeltaTL(curr: number, base: number): string | null {
  const diff = curr - base;
  if (Math.abs(diff) < 1) return null;
  return `${diff > 0 ? "+" : "−"}${formatMoney(Math.abs(diff))}`;
}

export function ResearchView({
  dark,
  examples,
  presetKey,
  household,
  presetName,
  payScenario,
  seed,
  nPaths,
  maxShortShare,
  overrides,
  sim,
  rec,
  baselineRec,
  loading,
  recLoading,
  hasOverrides,
  targetSection,
  onClearTargetSection,
  onSelectPreset,
  onChangePayScenario,
  onChangeSeed,
  onChangeNPaths,
  onChangeMaxShortShare,
  onChangeOverrides,
  onResetOverrides,
  onSwitchToPlanner,
}: ResearchViewProps) {
  const [tab, setTab] = useState<ResearchTab>("overview");
  const [controlGroup, setControlGroup] = useState<ControlGroup>("prefs");
  const [chartMode, setChartMode] = useState<HeroChartMode>("wealth");
  const [activeStage, setActiveStage] = useState<PipelineStage | null>(null);
  const [sourceFilter, setSourceFilter] = useState<SourceKind | "all">("all");
  const [expandedSourceItem, setExpandedSourceItem] = useState<string | null>(null);
  const [inspectedKey, setInspectedKey] = useState<string | null>(null);
  const [showAllLedger, setShowAllLedger] = useState(false);
  const [selectedLedgerAge, setSelectedLedgerAge] = useState<number | null>(null);
  const [showMcPopover, setShowMcPopover] = useState(false);

  // Respect deep-links from End-User ExplainDrawer
  useEffect(() => {
    if (!targetSection) return;
    if (targetSection === "optimization") setTab("search");
    else if (targetSection === "formulas") setTab("formulas");
    else if (targetSection === "theory" || targetSection === "rules-provenance") setTab("sources");
    else if (targetSection === "ledger") setTab("audit");
    else setTab("overview");
    onClearTargetSection();
  }, [targetSection, onClearTargetSection]);

  const market = rec?.market ?? sim?.market ?? DEFAULT_MARKET;
  const scoreCfg = rec?.score_config ?? sim?.score_config ?? DEFAULT_SCORE_CONFIG;
  const defaultPayGrowth = payScenario === "grow" ? 0.01 : 0.0;
  const defaultPayVol = payScenario === "flat" ? 0.0 : 0.02;
  const payActive = rec?.pay_scenario ?? sim?.pay_scenario ?? {
    name:
      payScenario === "career"
        ? "Teacher career"
        : payScenario === "civil"
          ? "Clerk and nurse"
        : payScenario === "public"
          ? "Public-sector graduate"
          : payScenario === "flat"
            ? "Pay stays the same"
            : "Pay grows",
    real_growth: defaultPayGrowth,
    shock_vol: defaultPayVol,
    path: payScenario === "career" ? "teacher" : payScenario === "civil" ? "clerk" : payScenario === "public" ? "public" : null,
    titles: true,
  };
  const titlesEnabled = overrides.pay?.titles ?? payActive.titles !== false;

  const totalPay = household.income + household.partner_income;
  const totalNeed = needToday(household, rec?.this_year.need_parts).total;
  const serviceYears = Math.max(0, household.retire_age - household.service_start_age);
  const accrualRate = Math.min(market.accrual_cap, market.accrual * serviceYears);
  const effectivePensionPct = accrualRate * market.pensionable_share;
  const logMu = Math.log(1 + market.equity_mean) - (market.equity_vol ** 2) / 2;

  const isMod = (val: number, def: number) => Math.abs(val - def) > 1e-6;
  const prefsMod =
    isMod(scoreCfg.gamma, DEFAULT_SCORE_CONFIG.gamma) ||
    isMod(scoreCfg.beta, DEFAULT_SCORE_CONFIG.beta) ||
    isMod(scoreCfg.bequest_weight, DEFAULT_SCORE_CONFIG.bequest_weight) ||
    isMod(maxShortShare, DEFAULT_MAX_SHORT_SHARE);
  const incomeMod =
    isMod(payActive.real_growth, defaultPayGrowth) ||
    isMod(payActive.shock_vol, defaultPayVol) ||
    isMod(market.pensionable_share, DEFAULT_MARKET.pensionable_share) ||
    (payScenario === "career" && !titlesEnabled);
  const marketsMod =
    isMod(market.equity_mean, DEFAULT_MARKET.equity_mean) ||
    isMod(market.equity_vol, DEFAULT_MARKET.equity_vol) ||
    isMod(market.safe_return, DEFAULT_MARKET.safe_return);

  const governanceRows = useMemo(
    () =>
      buildGovernanceRows({
        household,
        market,
        payScenario: payActive,
        scoreConfig: scoreCfg,
        maxShortShare,
        nPaths,
        seed,
      }),
    [household, market, payActive, scoreCfg, maxShortShare, nPaths, seed]
  );

  const filteredGovernance = useMemo(
    () =>
      sourceFilter === "all"
        ? governanceRows
        : governanceRows.filter((row) => row.source === sourceFilter),
    [governanceRows, sourceFilter]
  );

  const { savingRates, glideStarts, gridMap, ceRange } = useMemo(() => {
    const sRates = rec?.search.saving_rates ?? [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3];
    const gStarts = rec?.search.glide_starts ?? [80, 90, 100, 110, 120];
    const map = new Map<string, GridCandidateItem>();
    const feasibleCes: number[] = [];
    for (const c of rec?.search.candidates ?? []) {
      map.set(`${c.saving_rate.toFixed(4)}_${c.glide_start}`, c);
      if (c.feasible && Number.isFinite(c.certainty_equivalent)) {
        feasibleCes.push(c.certainty_equivalent);
      }
    }
    const minCe = feasibleCes.length ? Math.min(...feasibleCes) : 0;
    const maxCe = feasibleCes.length ? Math.max(...feasibleCes) : 1;
    return { savingRates: sRates, glideStarts: gStarts, gridMap: map, ceRange: { min: minCe, max: maxCe } };
  }, [rec]);

  // Single spacious Hero Chart in Overview tab (switches cleanly between Wealth / Income / Glide)
  const heroChart = useMemo(() => {
    const ink = dark ? "#F1F5F9" : "#0F172A";
    const muted = dark ? "#94A3B8" : "#64748B";
    const grid = dark ? "#1E293B" : "#EDF0F5";
    const accent = dark ? "#34D399" : "#059669";
    const outer = dark ? "rgba(52,211,153,0.11)" : "rgba(5,150,105,0.09)";
    const inner = dark ? "rgba(52,211,153,0.26)" : "rgba(5,150,105,0.21)";
    const blue = dark ? "#60A5FA" : "#2563EB";
    const blueFill = dark ? "rgba(96,165,250,0.16)" : "rgba(37,99,235,0.11)";
    const amber = dark ? "#FBBF24" : "#D97706";
    const hoverBg = dark ? "#11151D" : "#FFFFFF";
    const hoverBorder = dark ? "#232B3A" : "#DCE2EC";
    const font = { family: "Inter, system-ui, sans-serif", color: ink, size: 12 };

    const rb = rec?.bands ?? null;
    if (!rb) return null;

    const baseLayout = (yTick: string, yRange?: number[]): PlotlyLayout => ({
      height: 360,
      margin: { l: 56, r: 16, t: 18, b: 64 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font,
      hovermode: "x unified",
      hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: -0.2, xanchor: "left", yanchor: "top", font: { size: 11.5 } },
      xaxis: {
        title: { text: "Age", font: { size: 11.5, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
      },
      yaxis: {
        ticksuffix: yTick,
        ...(yRange ? { range: yRange } : { rangemode: "tozero" }),
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
      },
    });

    const retireMarker = (minA: number, maxA: number, label: string) =>
      household.retire_age > minA && household.retire_age < maxA
        ? {
            shapes: [
              {
                type: "line",
                xref: "x",
                yref: "paper",
                x0: household.retire_age,
                x1: household.retire_age,
                y0: 0,
                y1: 1,
                line: { color: muted, width: 1, dash: "dot" },
              },
            ],
            annotations: [
              {
                x: household.retire_age,
                y: 0.99,
                xref: "x",
                yref: "paper",
                text: label,
                showarrow: false,
                xanchor: "left",
                yanchor: "top",
                xshift: 6,
                font: { size: 11, color: muted },
              },
            ],
          }
        : { shapes: [], annotations: [] };

    if (chartMode === "wealth") {
      const xs = rb.ages;
      const toM = (arr: number[]) => arr.map((v) => v / 1000);
      const traces: PlotlyTrace[] = [
        { type: "scatter", mode: "lines", name: "5th", x: xs, y: toM(rb.wealth_p5), line: { width: 0 }, showlegend: false, hovertemplate: "Worst 5%: %{y:,.2f}M TL<extra></extra>" },
        { type: "scatter", mode: "lines", name: "90% of futures", x: xs, y: toM(rb.wealth_p95), fill: "tonexty", fillcolor: outer, line: { width: 0 }, hovertemplate: "Best 5%: %{y:,.2f}M TL<extra></extra>" },
        { type: "scatter", mode: "lines", name: "25th", x: xs, y: toM(rb.wealth_p25), line: { width: 0 }, showlegend: false, hovertemplate: "25th pct: %{y:,.2f}M TL<extra></extra>" },
        { type: "scatter", mode: "lines", name: "Middle 50%", x: xs, y: toM(rb.wealth_p75), fill: "tonexty", fillcolor: inner, line: { width: 0 }, hovertemplate: "75th pct: %{y:,.2f}M TL<extra></extra>" },
        { type: "scatter", mode: "lines", name: hasOverrides ? "Current median" : "Median savings", x: xs, y: toM(rb.wealth_p50), line: { color: accent, width: 2.8 }, hovertemplate: "<b>Median: %{y:,.2f}M TL</b><extra></extra>" },
      ];
      if (hasOverrides && baselineRec?.bands) {
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Baseline median",
          x: baselineRec.bands.ages,
          y: toM(baselineRec.bands.wealth_p50),
          line: { color: amber, width: 2.2, dash: "dash" },
          hovertemplate: "Baseline: %{y:,.2f}M TL<extra></extra>",
        });
      }
      const mark = retireMarker(xs[0], xs[xs.length - 1], `Retire at ${household.retire_age}`);
      return { data: traces, layout: { ...baseLayout("M TL"), ...mark } };
    }

    if (chartMode === "income" && rb.income_p50 && rb.income_p5 && rb.income_p95) {
      const ages = rb.ages.slice(0, rb.income_p50.length);
      const traces: PlotlyTrace[] = [
        { type: "scatter", mode: "lines", name: "5th", x: ages, y: rb.income_p5, line: { width: 0 }, showlegend: false, hovertemplate: "5th pct: %{y:,.0f}k<extra></extra>" },
        { type: "scatter", mode: "lines", name: "Income 90% band", x: ages, y: rb.income_p95, fill: "tonexty", fillcolor: blueFill, line: { width: 0 }, hovertemplate: "95th pct: %{y:,.0f}k<extra></extra>" },
        { type: "scatter", mode: "lines", name: payActive.path === "clerk" ? "Clerk + nurse 657 / 5510" : payActive.path === "teacher" ? "Teacher 657 / 5510" : "Income / 5510", x: ages, y: rb.income_p50, line: { color: blue, width: 2.5 }, hovertemplate: "<b>Income: %{y:,.0f}k TL</b><extra></extra>" },
        { type: "scatter", mode: "lines", name: "Median spending", x: ages, y: rb.consumption_median, line: { color: accent, width: 2.1 }, hovertemplate: "Spending: %{y:,.0f}k TL<extra></extra>" },
        { type: "scatter", mode: "lines", name: "Spending need", x: ages, y: rb.need, line: { color: ink, width: 1.5, dash: "dash" }, hovertemplate: "Need: %{y:,.0f}k TL<extra></extra>" },
      ];
      if (payActive.path && rec?.career_path && rec.career_path.length > 0) {
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Old +1%/yr",
          x: rec.career_path.map((pt) => pt.age),
          y: rec.career_path.map((pt) => pt.pay_grow_1pct),
          line: { color: muted, width: 1.4, dash: "dot" },
          hovertemplate: "Old +1%/yr: %{y:,.0f}k TL<extra></extra>",
        });
      }
      const mark = retireMarker(ages[0], ages[ages.length - 1], `5510 Pension (${household.retire_age})`);
      return { data: traces, layout: { ...baseLayout("k TL"), ...mark } };
    }

    if (chartMode === "glide" && sim) {
      const ages = sim.rules.age.ages.slice(0, sim.rules.age.need.length);
      const traces: PlotlyTrace[] = [];
      if (rb.equity_weight) {
        traces.push({
          type: "scatter",
          mode: "lines",
          name: `Our rule ${formatGlide(rec!.rule.glide_start)}`,
          x: ages,
          y: rb.equity_weight.map((w) => w * 100),
          line: { color: accent, width: 3 },
          hovertemplate: "<b>Our rule: %{y:.0f}% stocks</b><extra></extra>",
        });
      }
      if (rec?.theory_shares) {
        const th = rec.theory_shares;
        traces.push({
          type: "scatter",
          mode: "lines",
          name: `Merton w* (${Math.round(Math.min(1, Math.max(0, th.merton)) * 100)}%)`,
          x: th.ages,
          y: th.ages.map(() => Math.min(100, Math.max(0, th.merton * 100))),
          line: { color: muted, width: 1.6, dash: "dot" },
          hovertemplate: "Merton (1969): %{y:.0f}%<extra></extra>",
        });
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Merton + human capital",
          x: th.ages,
          y: th.with_future_pay.map((w) => w * 100),
          line: { color: blue, width: 2, dash: "dashdot" },
          hovertemplate: "With future pay (CGM idea): %{y:.0f}%<extra></extra>",
        });
      }
      if (hasOverrides && baselineRec?.bands.equity_weight) {
        traces.push({
          type: "scatter",
          mode: "lines",
          name: `Baseline ${formatGlide(baselineRec.rule.glide_start)}`,
          x: ages,
          y: baselineRec.bands.equity_weight.map((w) => w * 100),
          line: { color: amber, width: 2, dash: "dash" },
          hovertemplate: "Baseline: %{y:.0f}% stocks<extra></extra>",
        });
      }
      for (const id of ["age", "steady", "cautious"] as const) {
        const rr = sim.rules[id];
        if (!rr.equity_weight) continue;
        traces.push({
          type: "scatter",
          mode: "lines",
          name: rr.name,
          x: ages,
          y: rr.equity_weight.map((w) => w * 100),
          line: { color: BASE_RULE_META[id].color, width: 1.3, dash: "dot" },
          hovertemplate: `${rr.name}: %{y:.0f}% stocks<extra></extra>`,
        });
      }
      return { data: traces, layout: baseLayout("%", [0, 105]) };
    }

    return null;
  }, [rec, baselineRec, sim, chartMode, dark, hasOverrides, household.retire_age, payActive.path]);

  const ledgerRows = useMemo(() => {
    const all = rec?.deterministic_trace ?? [];
    if (showAllLedger || all.length <= 14) return all;
    const retIdx = all.findIndex((row) => !row.working);
    return all.filter((_, idx) => {
      if (idx < 5) return true;
      if (idx >= all.length - 2) return true;
      if (retIdx >= 0 && Math.abs(idx - retIdx) <= 2) return true;
      return false;
    });
  }, [rec, showAllLedger]);

  const inspectedLedgerRow = useMemo(() => {
    const all = rec?.deterministic_trace ?? [];
    if (all.length === 0) return null;
    if (selectedLedgerAge !== null) {
      const found = all.find((r) => r.age === selectedLedgerAge);
      if (found) return found;
    }
    return all.find((r) => r.age === household.retire_age) ?? all[0];
  }, [rec, selectedLedgerAge, household.retire_age]);

  function patchMarket(key: keyof NonNullable<ModelOverrides["market"]>, val: number) {
    onChangeOverrides({ ...overrides, market: { ...overrides.market, [key]: val } });
  }

  function patchPay<K extends keyof NonNullable<ModelOverrides["pay"]>>(
    key: K,
    val: NonNullable<ModelOverrides["pay"]>[K]
  ) {
    onChangeOverrides({ ...overrides, pay: { ...overrides.pay, [key]: val } });
  }

  function patchScore(key: keyof NonNullable<ModelOverrides["score"]>, val: number) {
    onChangeOverrides({ ...overrides, score: { ...overrides.score, [key]: val } });
  }

  function drawNewSeed() {
    onChangeSeed(((seed * 1103515245 + 12345) >>> 0) % 100000);
  }

  const activeCandidate =
    (inspectedKey ? gridMap.get(inspectedKey) : undefined) ??
    rec?.search.candidates?.find((c) => c.selected) ??
    null;

  const p = rec?.this_year;
  const r = rec?.rule;
  const ret = rec?.retirement;
  const recSum = rec?.comparison.recommended.summary;

  const baseRule = baselineRec?.rule;
  const baseRet = baselineRec?.retirement;
  const baseSum = baselineRec?.comparison.recommended.summary;

  const saveDelta =
    hasOverrides && r && baseRule ? formatDeltaPp(r.saving_rate, baseRule.saving_rate) : null;
  const stockDelta =
    hasOverrides && p && baselineRec?.this_year
      ? formatDeltaPp(p.equity_weight, baselineRec.this_year.equity_weight)
      : null;
  const wealthDelta =
    hasOverrides && ret && baseRet ? formatDeltaTL(ret.wealth_p50, baseRet.wealth_p50) : null;
  const shortDelta =
    hasOverrides && recSum && baseSum
      ? formatDeltaPp(recSum.share_paths_short, baseSum.share_paths_short)
      : null;

  // Compact formula sheet rows — pure math + live key/value numbers; prose tucked in <details>
  const formulaRows: {
    id: FormulaId;
    values: [string, string][];
    why: string;
  }[] = [
    {
      id: "budget",
      values: rec?.deterministic_trace?.[0]
        ? [
            [`W₀ + Y₀ − C₀`, formatYearlyMoney(rec.deterministic_trace[0].invested)],
            [`Blended R_p`, `${(rec.deterministic_trace[0].portfolio_return * 100).toFixed(2)}%`],
            [`Closing W₁`, formatYearlyMoney(rec.deterministic_trace[0].wealth_end)],
          ]
        : [["W₀", formatYearlyMoney(household.wealth)]],
      why: "Annual self-financing budget from the project learning guide. Borrowing (C_t > W_t + Y_t) and short selling (w_t < 0 or > 1) are strictly prohibited.",
    },
    {
      id: "income",
      values:
        (payActive.path === "teacher" || payActive.path === "clerk") && rec?.career_path?.length
          ? [
              ["Starting pay Y₀", `${formatYearlyMoney(totalPay)}/yr (${rec.career_path[0].grade}/${rec.career_path[0].step})`],
              ["End of career", `${formatYearlyMoney(rec.career_path[rec.career_path.length - 1].pay)}/yr (${rec.career_path[rec.career_path.length - 1].grade}/${rec.career_path[rec.career_path.length - 1].step})`],
              ["Titles & shock σ_Y", `${payActive.path === "teacher" && titlesEnabled ? "Uzman + Başöğretmen" : "No titles"} · ${(payActive.shock_vol * 100).toFixed(1)}%`],
            ]
          : [
              ["Starting pay Y₀", `${formatYearlyMoney(totalPay)}/yr`],
              ["Profile / growth", payActive.path === "public" ? "Aktuğ (2017/2021) curve" : `${(payActive.real_growth * 100).toFixed(1)}%/yr`],
              ["Shock vol σ_Y", `${(payActive.shock_vol * 100).toFixed(1)}%`],
            ],
      why:
        payActive.path === "teacher"
          ? "Uses Turkish Law 657 grades/steps (9/1 → 1/4, +1 bonus step per 8 yrs), Law 7417 additional indicators, and Specialist (10y) / Head teacher (20y) allowances with July–Dec 2026 coefficients; gross verified against the published 1/1 payslip."
          : payActive.path === "clerk"
            ? "Both partners climb the Law 657 grade/step table (9/1 → 1/4, +1 bonus step per 8 yrs), each with their own job's pay rates. No career titles; exam promotions are left out. Rates reproduce published clerk and nurse pay tables."
          : payActive.path === "public"
            ? "Empirical age-earnings profile of Turkish public-sector university graduates from Aktuğ (2017) and Aktuğ, Kuzubaş & Torul (2021)."
            : "Simple constant-growth scenario kept for direct comparison against Law 657 and Aktuğ career curves.",
    },
    {
      id: "returns",
      values: [
        ["BIST 100 mean / vol", `${formatPct(market.equity_mean)} / ${formatPct(market.equity_vol)}`],
        ["Log-drift μ", `${(logMu * 100).toFixed(2)}%`],
        ["DİBS safe real", formatPct(market.safe_return)],
      ],
      why: "BIST volatility (24%) is annualized from Taşkıran (2026) monthly s.d. 6.84% × √12. DİBS 2% is a cautious real rate (TÜİK 12-month real DİBS was +3.62% to June 2026).",
    },
    {
      id: "pension",
      values: [
        ["Service years", `${serviceYears} yrs (${household.service_start_age}→${household.retire_age})`],
        ["Career avg (incl. past)", rec?.pension_info ? `${formatYearlyMoney(rec.pension_info.average_pay)}/yr` : "—"],
        ["Est. 5510 pension", rec?.pension_info ? `${formatYearlyMoney(rec.pension_info.pension)}/yr (${formatPct(effectivePensionPct)})` : formatPct(effectivePensionPct)],
      ],
      why: "Law 5510 grants 2% per service year up to 90%. Career-average pay accounts for lower historical grades before today; the 70% pensionable share approximates base salary excluding non-pensionable allowances.",
    },
    {
      id: "policy",
      values: [
        ["Saving rate s*", r ? `${Math.round(r.saving_rate * 100)}% of pay` : "—"],
        ["Need guard N₀", `${formatYearlyMoney(totalNeed)}/yr`],
        ["Glide path", r ? `${formatGlide(r.glide_start)} → ${Math.round(r.equity_at_retirement * 100)}% at ${household.retire_age}` : "—"],
      ],
      why: "The need-protection guard prevents mechanical saving from cutting spending below need during child-rearing years. Equity share drops 1 pp/yr per lifecycle de-risking (CGM 2005 / Bogle).",
    },
    {
      id: "crra",
      values: [
        ["Preferences", `γ=${scoreCfg.gamma.toFixed(1)}, β=${scoreCfg.beta.toFixed(2)}, λ=${scoreCfg.bequest_weight.toFixed(1)}`],
        ["Fresh CRRA CE", recSum?.draft_ce ? `${formatYearlyMoney(recSum.draft_ce)}/yr` : "—"],
        ["Raw score U", recSum?.draft_score !== undefined ? recSum.draft_score.toFixed(3) : "—"],
      ],
      why: "CRRA penalizes downside consumption drops more than equivalent upside gains. Certainty-Equivalent (CE) converts raw utility into a readable steady annual TL amount.",
    },
  ];

  // Compact stage inspect drawer content inside Overview
  const stageMeta: Record<PipelineStage, { formula: FormulaId; facts: [string, string][] }> = {
    income: {
      formula: "income",
      facts:
        (payActive.path === "teacher" || payActive.path === "clerk") && rec?.career_path?.length
          ? [
              ["Grade & title", `${rec.career_path[0].grade}/${rec.career_path[0].step} → ${rec.career_path[rec.career_path.length - 1].grade}/${rec.career_path[rec.career_path.length - 1].step} (${payActive.path === "teacher" && titlesEnabled ? "Uzman/Head" : "no titles"})`],
              ["Pay path", `${formatYearlyMoney(totalPay)} → ${formatYearlyMoney(rec.career_path[rec.career_path.length - 1].pay)}/yr`],
              ["5510 Pension", rec?.pension_info ? `${formatYearlyMoney(rec.pension_info.pension)}/yr (${serviceYears} yrs)` : `${formatPct(effectivePensionPct)}`],
            ]
          : [
              ["Pay Y₀", `${formatYearlyMoney(totalPay)}/yr`],
              ["Growth / Shock", `${(payActive.real_growth * 100).toFixed(1)}% / ${(payActive.shock_vol * 100).toFixed(1)}%`],
              ["5510 Pension", rec?.pension_info ? `${formatYearlyMoney(rec.pension_info.pension)}/yr (${serviceYears} yrs)` : `${formatPct(effectivePensionPct)}`],
            ],
    },
    policy: {
      formula: "policy",
      facts: [
        ["Saving rate", r ? `${Math.round(r.saving_rate * 100)}% of pay` : "—"],
        ["Stock share now", p ? `${Math.round(p.equity_weight * 100)}% (${r ? formatGlide(r.glide_start) : ""})` : "—"],
        ["Need guard N₀", `${formatYearlyMoney(totalNeed)}/yr`],
      ],
    },
    budget: {
      formula: "budget",
      facts: [
        ["BIST 100", `${formatPct(market.equity_mean)} mean · ${formatPct(market.equity_vol)} vol`],
        ["DİBS safe", `${formatPct(market.safe_return)} real`],
        ["Year-0 end W₁", rec?.deterministic_trace?.[0] ? formatYearlyMoney(rec.deterministic_trace[0].wealth_end) : "—"],
      ],
    },
    crra: {
      formula: "crra",
      facts: [
        ["γ / β / λ", `${scoreCfg.gamma.toFixed(1)} / ${scoreCfg.beta.toFixed(2)} / ${scoreCfg.bequest_weight.toFixed(1)}`],
        ["Feasible rules", `${rec?.search.n_feasible ?? 0} / ${rec?.search.n_candidates ?? 35} (≤ ${formatPct(maxShortShare)} short)`],
        ["CRRA CE", recSum?.draft_ce ? `${formatYearlyMoney(recSum.draft_ce)}/yr` : "—"],
      ],
    },
    plan: {
      formula: "grid",
      facts: [
        ["Search → Fresh", `Seed ${rec?.search.search_seed ?? seed} → ${rec?.search.fresh_seed ?? seed + 1000003}`],
        ["Save / Spend", p ? `${formatYearlyMoney(Math.abs(p.save))} / ${formatYearlyMoney(p.spend)}` : "—"],
        [`At age ${household.retire_age}`, ret ? `${formatMoney(ret.wealth_p50)} median (${formatMoney(ret.wealth_p5)} p5)` : "—"],
      ],
    },
  };

  return (
    <main className="rw-shell">
      {/* ==================== LEFT CONTROL RAIL (QUIET, ZERO SCROLL CLUTTER) ==================== */}
      <aside className="rw-rail" aria-label="Model controls">
        <div className="rw-rail-sec">
          <div className="rw-rail-row">
            <span className="rw-eyebrow">Household</span>
            <button type="button" className="lp-link-btn" onClick={onSwitchToPlanner}>
              Edit
            </button>
          </div>
          <div className="lp-tabs" role="group" aria-label="Example household">
            {examples.map((ex) => (
              <button
                key={ex.key}
                type="button"
                className="lp-tab"
                aria-pressed={presetKey === ex.key}
                onClick={() => onSelectPreset(ex)}
              >
                {ex.name}
              </button>
            ))}
          </div>
          <div className="rw-hh-meta">
            Age {household.age}&rarr;{household.retire_age} &middot; {formatYearlyMoney(totalPay)}/yr &middot; {formatYearlyMoney(household.wealth)} saved
          </div>
        </div>

        <div className="rw-rail-sec">
          <div className="rw-rail-row">
            <span className="rw-eyebrow">Scenarios</span>
            {hasOverrides && (
              <button type="button" className="lp-link-btn" onClick={onResetOverrides}>
                Reset
              </button>
            )}
          </div>
          <div className="rw-preset-grid">
            {QUICK_EXPERIMENTS.map((exp) => {
              const active =
                (exp.id === "default" && !hasOverrides) ||
                (exp.id === "beta99" && isMod(scoreCfg.beta, DEFAULT_SCORE_CONFIG.beta) && Math.abs(scoreCfg.beta - 0.99) < 1e-6) ||
                (exp.id === "gamma5" && Math.abs(scoreCfg.gamma - 5.0) < 1e-6) ||
                (exp.id === "sigma10" && Math.abs(payActive.shock_vol - 0.1) < 1e-6);
              return (
                <button
                  key={exp.id}
                  type="button"
                  className={`rw-chip ${active ? "is-active" : ""}`}
                  onClick={() => {
                    onChangeOverrides(exp.overrides);
                    onChangeMaxShortShare(exp.maxShortShare);
                  }}
                >
                  {exp.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Categorized Sliders — only 3-4 clean controls visible at a time */}
        <div className="rw-rail-sec rw-rail-grow">
          <span className="rw-eyebrow">Parameters</span>
          <div className="rw-cat-tabs" role="tablist" aria-label="Parameter group">
            <button
              type="button"
              role="tab"
              aria-selected={controlGroup === "prefs"}
              className={controlGroup === "prefs" ? "is-active" : ""}
              onClick={() => setControlGroup("prefs")}
            >
              Preferences{prefsMod && <i className="rw-mod-dot" aria-label="Modified" />}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={controlGroup === "income"}
              className={controlGroup === "income" ? "is-active" : ""}
              onClick={() => setControlGroup("income")}
            >
              Income{incomeMod && <i className="rw-mod-dot" aria-label="Modified" />}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={controlGroup === "markets"}
              className={controlGroup === "markets" ? "is-active" : ""}
              onClick={() => setControlGroup("markets")}
            >
              Markets{marketsMod && <i className="rw-mod-dot" aria-label="Modified" />}
            </button>
          </div>

          {controlGroup === "prefs" && (
            <div className="rw-sliders">
              <label className={`rw-slider ${isMod(scoreCfg.gamma, DEFAULT_SCORE_CONFIG.gamma) ? "is-mod" : ""}`}>
                <span>Risk aversion &gamma; <b>{scoreCfg.gamma.toFixed(1)}</b></span>
                <input type="range" min={0.5} max={8.0} step={0.5} value={scoreCfg.gamma} onChange={(e) => patchScore("gamma", Number(e.target.value))} />
              </label>
              <label className={`rw-slider ${isMod(scoreCfg.beta, DEFAULT_SCORE_CONFIG.beta) ? "is-mod" : ""}`}>
                <span>Patience &beta; <b>{scoreCfg.beta.toFixed(2)}</b></span>
                <input type="range" min={0.9} max={1.0} step={0.01} value={scoreCfg.beta} onChange={(e) => patchScore("beta", Number(e.target.value))} />
              </label>
              <label className={`rw-slider ${isMod(scoreCfg.bequest_weight, DEFAULT_SCORE_CONFIG.bequest_weight) ? "is-mod" : ""}`}>
                <span>Bequest weight &lambda; <b>{scoreCfg.bequest_weight.toFixed(1)}</b></span>
                <input type="range" min={0} max={3} step={0.2} value={scoreCfg.bequest_weight} onChange={(e) => patchScore("bequest_weight", Number(e.target.value))} />
              </label>
              <label className={`rw-slider ${isMod(maxShortShare, DEFAULT_MAX_SHORT_SHARE) ? "is-mod" : ""}`}>
                <span>Shortfall cap <b>{formatPct(maxShortShare)}</b></span>
                <input type="range" min={0} max={25} step={1} value={Math.round(maxShortShare * 100)} onChange={(e) => onChangeMaxShortShare(Number(e.target.value) / 100)} />
              </label>
            </div>
          )}

          {controlGroup === "income" && (
            <div className="rw-sliders">
              <div className="lp-seg-grid" role="group" aria-label="Career pay path">
                {(
                  [
                    ["career", "Teacher 657"],
                    ["civil", "Clerk + nurse 657"],
                    ["public", "Public (Aktuğ)"],
                    ["grow", "Old +1%/yr"],
                    ["flat", "Flat real"],
                  ] as [PayScenarioId, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={payScenario === id}
                    onClick={() => onChangePayScenario(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {payScenario === "career" && (
                <label className="rw-check">
                  <input
                    type="checkbox"
                    checked={titlesEnabled}
                    onChange={(e) => patchPay("titles", e.target.checked)}
                  />
                  <span>Uzman (10y) &amp; Başöğretmen (20y)</span>
                </label>
              )}
              <label className={`rw-slider ${isMod(payActive.real_growth, defaultPayGrowth) ? "is-mod" : ""}`}>
                <span><em>Extra growth g<sub>Y</sub></em> <b>{(payActive.real_growth * 100).toFixed(1)}%</b></span>
                <input type="range" min={-2} max={5} step={0.5} value={Number((payActive.real_growth * 100).toFixed(1))} onChange={(e) => patchPay("real_growth", Number(e.target.value) / 100)} />
              </label>
              <label className={`rw-slider ${isMod(payActive.shock_vol, defaultPayVol) ? "is-mod" : ""}`}>
                <span><em>Shock vol &sigma;<sub>Y</sub></em> <b>{(payActive.shock_vol * 100).toFixed(1)}%</b></span>
                <input type="range" min={0} max={20} step={1} value={Math.round(payActive.shock_vol * 100)} onChange={(e) => patchPay("shock_vol", Number(e.target.value) / 100)} />
              </label>
              <label className={`rw-slider ${isMod(market.pensionable_share, DEFAULT_MARKET.pensionable_share) ? "is-mod" : ""}`}>
                <span><em>5510 share &phi;</em> <b>{Math.round(market.pensionable_share * 100)}%</b></span>
                <input type="range" min={40} max={100} step={5} value={Math.round(market.pensionable_share * 100)} onChange={(e) => patchMarket("pensionable_share", Number(e.target.value) / 100)} />
              </label>
            </div>
          )}

          {controlGroup === "markets" && (
            <div className="rw-sliders">
              <label className={`rw-slider ${isMod(market.equity_mean, DEFAULT_MARKET.equity_mean) ? "is-mod" : ""}`}>
                <span><em>BIST 100 mean</em> <b>{(market.equity_mean * 100).toFixed(1)}%</b></span>
                <input type="range" min={0} max={10} step={0.5} value={Number((market.equity_mean * 100).toFixed(1))} onChange={(e) => patchMarket("equity_mean", Number(e.target.value) / 100)} />
              </label>
              <label className={`rw-slider ${isMod(market.equity_vol, DEFAULT_MARKET.equity_vol) ? "is-mod" : ""}`}>
                <span><em>BIST 100 vol &sigma;<sub>eq</sub></em> <b>{Math.round(market.equity_vol * 100)}%</b></span>
                <input type="range" min={10} max={40} step={1} value={Math.round(market.equity_vol * 100)} onChange={(e) => patchMarket("equity_vol", Number(e.target.value) / 100)} />
              </label>
              <label className={`rw-slider ${isMod(market.safe_return, DEFAULT_MARKET.safe_return) ? "is-mod" : ""}`}>
                <span><em>DİBS real return</em> <b>{(market.safe_return * 100).toFixed(1)}%</b></span>
                <input type="range" min={-2} max={6} step={0.5} value={Number((market.safe_return * 100).toFixed(1))} onChange={(e) => patchMarket("safe_return", Number(e.target.value) / 100)} />
              </label>
            </div>
          )}
        </div>

        {/* Quiet single-line Monte Carlo footer */}
        <div className="rw-rail-foot">
          <div className="rw-rail-row">
            <span className="rw-mc-summary">
              {nPaths.toLocaleString("en-US")} paths &middot; Seed {seed}
            </span>
            <button
              type="button"
              className="lp-link-btn"
              onClick={() => setShowMcPopover((v) => !v)}
            >
              {showMcPopover ? "Done" : "Seed"}
            </button>
          </div>
          {showMcPopover && (
            <div className="rw-mc-expand">
              <select
                aria-label="Simulated paths"
                value={nPaths}
                onChange={(e) => onChangeNPaths(Number(e.target.value))}
              >
                <option value={500}>500 paths</option>
                <option value={1000}>1,000 paths</option>
                <option value={2000}>2,000 paths</option>
              </select>
              <button type="button" className="rw-chip" onClick={drawNewSeed}>
                New seed
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* ==================== RIGHT WORKSPACE ==================== */}
      <section className="rw-main">
        {/* Clean 4-Metric End-User Output Strip (Zero subtitle clutter) */}
        <div className={`rw-kpi-bar ${recLoading || loading ? "is-loading" : ""}`}>
          <div className="rw-kpi-item">
            <span className="rw-kpi-lbl">Save this year</span>
            <div className="rw-kpi-row">
              <strong>{p ? formatYearlyMoney(Math.abs(p.save)) : "—"}</strong>
              <span className="rw-kpi-unit">{r ? `${Math.round(r.saving_rate * 100)}%` : ""}</span>
              {saveDelta && <span className="rw-delta">{saveDelta}</span>}
            </div>
          </div>

          <div className="rw-kpi-item">
            <span className="rw-kpi-lbl">BIST / DİBS split</span>
            <div className="rw-kpi-row">
              <strong>
                {p ? `${Math.round(p.equity_weight * 100)}% / ${Math.round((1 - p.equity_weight) * 100)}%` : "—"}
              </strong>
              {stockDelta && <span className="rw-delta">{stockDelta}</span>}
            </div>
          </div>

          <div className="rw-kpi-item">
            <span className="rw-kpi-lbl">Median at {household.retire_age}</span>
            <div className="rw-kpi-row">
              <strong>{ret ? formatMoney(ret.wealth_p50) : "—"}</strong>
              {wealthDelta && <span className="rw-delta">{wealthDelta}</span>}
            </div>
          </div>

          <div className="rw-kpi-item">
            <span className="rw-kpi-lbl">Shortfall risk</span>
            <div className="rw-kpi-row">
              <strong>{recSum ? formatPct(recSum.share_paths_short) : "—"}</strong>
              {shortDelta && <span className="rw-delta">{shortDelta}</span>}
            </div>
          </div>
        </div>

        {/* Clean 5-tab bar */}
        <nav className="rw-tabs" role="tablist" aria-label="Research views">
          {(
            [
              ["overview", "Overview"],
              ["formulas", "Formulas"],
              ["search", "Policy Search"],
              ["sources", "Theory & Sources"],
              ["audit", "Audit Ledger"],
            ] as [ResearchTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={tab === id ? "is-active" : ""}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        {/* ==================== TAB 1: OVERVIEW (ONE BIG CHART + INTERACTIVE FLOW) ==================== */}
        {tab === "overview" && (
          <div className="rw-body">
            <div className="rw-chart-section">
              <div className="rw-chart-top">
                <div className="lp-mini-toggle" role="group" aria-label="Chart focus">
                  <button type="button" aria-pressed={chartMode === "wealth"} onClick={() => setChartMode("wealth")}>
                    Savings
                  </button>
                  <button type="button" aria-pressed={chartMode === "income"} onClick={() => setChartMode("income")}>
                    Income &amp; 5510
                  </button>
                  <button type="button" aria-pressed={chartMode === "glide"} onClick={() => setChartMode("glide")}>
                    Stock Share
                  </button>
                </div>
                <span className="rw-chart-meta">
                  {presetName} &middot;{" "}
                  {hasOverrides ? "Dashed line = baseline defaults" : `${nPaths.toLocaleString("en-US")} unseen futures`}
                </span>
              </div>

              {heroChart ? (
                <PlotlyChart
                  data={heroChart.data}
                  layout={heroChart.layout}
                  ariaLabel={`Live ${chartMode} chart`}
                />
              ) : (
                <div className="lp-skeleton" />
              )}
            </div>

            {/* Quiet 5-Step Pipeline — click any step to peek at its formula */}
            <div className="rw-flow-section">
              <div className="rw-flow-head">
                <span className="rw-eyebrow">Calculation flow &mdash; click a step to inspect</span>
                {activeStage && (
                  <button type="button" className="lp-link-btn" onClick={() => setActiveStage(null)}>
                    Close
                  </button>
                )}
              </div>

              <div className="rw-steps">
                {(
                  [
                    ["income", "1. Income", `${formatYearlyMoney(totalPay)} → ${formatPct(effectivePensionPct)}`],
                    ["policy", "2. Policy", r ? `Save ${Math.round(r.saving_rate * 100)}% · ${formatGlide(r.glide_start)}` : "—"],
                    ["budget", "3. Markets", `${formatPct(market.equity_mean)} BIST / ${formatPct(market.safe_return)} DİBS`],
                    ["crra", "4. Scoring", `γ=${scoreCfg.gamma.toFixed(1)}, β=${scoreCfg.beta.toFixed(2)}`],
                    ["plan", "5. Output", ret ? `${formatMoney(ret.wealth_p50)} at ${household.retire_age}` : "—"],
                  ] as [PipelineStage, string, string][]
                ).map(([id, label, val], idx) => (
                  <div key={id} className="rw-step-wrap">
                    {idx > 0 && <span className="rw-step-sep" aria-hidden="true">&rarr;</span>}
                    <button
                      type="button"
                      className={`rw-step-btn ${activeStage === id ? "is-active" : ""}`}
                      onClick={() => setActiveStage((cur) => (cur === id ? null : id))}
                    >
                      <span>{label}</span>
                      <strong>{val}</strong>
                    </button>
                  </div>
                ))}
              </div>

              {activeStage && (
                <div className="rw-peek">
                  <StandardFormula id={stageMeta[activeStage].formula} />
                  <dl className="rw-kv-list">
                    {stageMeta[activeStage].facts.map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 2: FORMULAS (PURE MATH + LIVE VALUES, ZERO PROSE WALLS) ==================== */}
        {tab === "formulas" && (
          <div className="rw-body rw-formula-list">
            {formulaRows.map((row) => (
              <div key={row.id} className="rw-formula-row">
                <div className="rw-formula-left">
                  <StandardFormula id={row.id} />
                </div>
                <div className="rw-formula-right">
                  <dl className="rw-kv-list">
                    {row.values.map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                  <details className="rw-why">
                    <summary>Why this choice?</summary>
                    <p>{row.why}</p>
                  </details>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ==================== TAB 3: POLICY SEARCH (35 RULES) ==================== */}
        {tab === "search" && (
          <div className="rw-body rw-stack">
            <div className="rw-bar-meta">
              <span>
                <strong>{rec?.search.n_feasible ?? 0} / {rec?.search.n_candidates ?? 35}</strong> feasible (&le; {formatPct(maxShortShare)} short) &middot; Search seed <code>{rec?.search.search_seed ?? seed}</code> &rarr; Fresh <code>{rec?.search.fresh_seed ?? seed + 1000003}</code> &middot; {rec ? `${(rec.search.runtime_seconds * 1000).toFixed(0)} ms` : "—"}
              </span>
              <details className="rw-why-inline">
                <summary>Why 5% saving at baseline?</summary>
                <p>
                  At &beta; = 0.97 and &lambda; = 0, the 5510 pension already covers ~{formatPct(effectivePensionPct)} of pay.{" "}
                  <button type="button" className="lp-link-btn" onClick={() => patchScore("beta", 0.99)}>
                    Try &beta; = 0.99
                  </button>
                </p>
              </details>
            </div>

            <div className="lp-table-wrap">
              <table className="rs-heatmap" aria-label="35-candidate policy search grid">
                <thead>
                  <tr>
                    <th>Save \ Glide</th>
                    {glideStarts.map((g) => (
                      <th key={g}>
                        {formatGlide(g)}
                        <small>{Math.min(100, Math.max(0, g - household.age))}% now</small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {savingRates.map((sr) => (
                    <tr key={sr}>
                      <th>{Math.round(sr * 100)}%</th>
                      {glideStarts.map((g) => {
                        const cell = gridMap.get(`${sr.toFixed(4)}_${g}`);
                        if (!cell) return <td key={g}>—</td>;
                        const norm =
                          ceRange.max > ceRange.min
                            ? (cell.certainty_equivalent - ceRange.min) / (ceRange.max - ceRange.min)
                            : 0.5;
                        const heatAlpha = cell.feasible ? 0.08 + norm * 0.28 : 0;
                        const isInspected =
                          activeCandidate?.saving_rate === cell.saving_rate &&
                          activeCandidate?.glide_start === cell.glide_start;
                        return (
                          <td key={g}>
                            <button
                              type="button"
                              className={`rs-cell ${cell.selected ? "is-winner" : ""} ${!cell.feasible ? "is-infeasible" : ""} ${isInspected ? "is-inspected" : ""}`}
                              style={
                                cell.feasible
                                  ? {
                                      backgroundColor: dark
                                        ? `rgba(52, 211, 153, ${heatAlpha.toFixed(2)})`
                                        : `rgba(5, 150, 105, ${heatAlpha.toFixed(2)})`,
                                    }
                                  : undefined
                              }
                              onClick={() =>
                                setInspectedKey(`${cell.saving_rate.toFixed(4)}_${cell.glide_start}`)
                              }
                            >
                              <span className="rs-cell-ce">
                                {cell.selected && <span aria-label="Selected winner">&#9733; </span>}
                                {formatYearlyMoney(cell.certainty_equivalent)}
                              </span>
                              <span className="rs-cell-short">
                                {formatPct(cell.share_paths_short)} short
                              </span>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {activeCandidate && (
              <div className="rs-candidate-bar">
                <span>
                  <strong>
                    {activeCandidate.selected ? "★ Winner: " : "Selected: "}
                    Save {Math.round(activeCandidate.saving_rate * 100)}%, {formatGlide(activeCandidate.glide_start)}
                  </strong>
                  {" "}&middot; CE {formatYearlyMoney(activeCandidate.certainty_equivalent)}/yr ({formatPerMonth(activeCandidate.certainty_equivalent)}/mo) &middot; Score <code>{activeCandidate.score.toFixed(3)}</code> &middot; Short {formatPct(activeCandidate.share_paths_short)}
                </span>
                <span className={`lp-tag ${activeCandidate.feasible ? "lp-tag-user" : "lp-tag-review"}`}>
                  {activeCandidate.feasible ? "Feasible" : "Cut"}
                </span>
              </div>
            )}

            {rec && (
              <div className="rw-subsec">
                <span className="rw-eyebrow">Winner vs. fixed baselines (unseen fresh futures)</span>
                <div className="lp-table-wrap">
                  <table className="lp-table rw-clean-table">
                    <thead>
                      <tr>
                        <th>Rule</th>
                        <th>Median at {household.retire_age}</th>
                        <th>Worst 5%</th>
                        <th>Shortfall (95% CI)</th>
                        <th>CRRA CE / yr</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(["recommended", "steady", "age", "cautious"] as const).map((id) => {
                        const row = rec.comparison[id];
                        const s = row.summary;
                        return (
                          <tr key={id} className={id === "recommended" ? "is-active" : undefined}>
                            <td><strong>{id === "recommended" ? `★ ${row.name}` : row.name}</strong></td>
                            <td>{formatMoney(s.median_wealth_at_retirement)}</td>
                            <td>{formatMoney(s.p5_wealth_at_retirement)}</td>
                            <td>{formatPct(s.share_paths_short)} <span className="lp-muted-cell">({formatPct(s.share_paths_short_low)}–{formatPct(s.share_paths_short_high)})</span></td>
                            <td>{s.draft_ce !== undefined ? formatYearlyMoney(s.draft_ce) : "—"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: THEORY & SOURCES (SCANNABLE, EXPAND ON CLICK) ==================== */}
        {tab === "sources" && (
          <div className="rw-body rw-stack">
            <div className="rw-subsec">
              <span className="rw-eyebrow">Theoretical lineage</span>
              <div className="rw-lineage">
                <div className="rw-lin-row">
                  <strong>Merton (1969)</strong>
                  <span>Two-asset CRRA benchmark &rarr; constant risky share <i className="rs-inline-math">w* = (&mu; &minus; r)/(&gamma;&sigma;&sup2;)</i>.</span>
                </div>
                <div className="rw-lin-row">
                  <strong>Cocco, Gomes &amp; Maenhout (2005)</strong>
                  <span>Adds labor income (bond-like human capital) + pension &rarr; age-declining equity glide path.</span>
                </div>
                <div className="rw-lin-row">
                  <strong>Our model</strong>
                  <span>Bounded search over 35 glide-path rules via Monte Carlo + fresh-path check (instead of continuous Bellman DP).</span>
                </div>
              </div>
            </div>

            <div className="rw-subsec">
              <div className="rw-bar-meta">
                <span className="rw-eyebrow">Rules &amp; parameters &mdash; click any row for rationale &amp; limits</span>
                <div className="lp-mini-toggle" role="group" aria-label="Filter sources">
                  {(["all", "published", "design", "review"] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={sourceFilter === k}
                      onClick={() => setSourceFilter(k)}
                    >
                      {k === "all" ? "All" : SOURCE_BADGE_LABELS[k]}
                    </button>
                  ))}
                </div>
              </div>

              <div className="lp-table-wrap">
                <table className="lp-table rw-source-table">
                  <thead>
                    <tr>
                      <th>Rule / Parameter</th>
                      <th>Value</th>
                      <th>Origin</th>
                      <th>Basis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGovernance.map((row) => {
                      const open = expandedSourceItem === row.item;
                      return (
                        <tr
                          key={row.item}
                          className={open ? "is-active" : undefined}
                          onClick={() => setExpandedSourceItem(open ? null : row.item)}
                        >
                          <td>
                            <strong>{row.item}</strong>
                            {open && (
                              <div className="rw-row-detail">
                                <div><strong>Rationale:</strong> {row.rationale}</div>
                                <div><strong>Limit:</strong> {row.limitation}</div>
                                {row.links && (
                                  <div className="rs-links">
                                    {row.links.map((l) => (
                                      <a
                                        key={l.href}
                                        href={l.href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        {l.label} &#8599;
                                      </a>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="rs-mono-cell">{row.value}</td>
                          <td>
                            <span className={`lp-tag lp-tag-${row.source}`}>
                              {SOURCE_BADGE_LABELS[row.source]}
                            </span>
                          </td>
                          <td className="lp-muted-cell">{row.whoDecided}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 5: AUDIT LEDGER (1-LINE ARITHMETIC PROOF) ==================== */}
        {tab === "audit" && (
          <div className="rw-body rw-stack">
            <div className="rw-bar-meta">
              {inspectedLedgerRow ? (
                <div className="rw-proof-line">
                  <strong>Age {inspectedLedgerRow.age}:</strong>{" "}
                  <code>
                    ({formatYearlyMoney(inspectedLedgerRow.wealth_start)} + {formatYearlyMoney(inspectedLedgerRow.income)} &minus; {formatYearlyMoney(inspectedLedgerRow.consumption)}) &times; (1 + {(inspectedLedgerRow.portfolio_return * 100).toFixed(2)}%) = <strong>{formatYearlyMoney(inspectedLedgerRow.wealth_end)}</strong>
                  </code>
                </div>
              ) : (
                <span className="rw-eyebrow">Deterministic expected-return path</span>
              )}
              <div className="lp-mini-toggle" role="group" aria-label="Ledger rows">
                <button type="button" aria-pressed={!showAllLedger} onClick={() => setShowAllLedger(false)}>
                  Milestones
                </button>
                <button type="button" aria-pressed={showAllLedger} onClick={() => setShowAllLedger(true)}>
                  All {rec?.deterministic_trace?.length ?? ""} yrs
                </button>
              </div>
            </div>

            <div className="lp-table-wrap">
              <table className="lp-table">
                <thead>
                  <tr>
                    <th>Age</th>
                    <th>{payActive.path === "teacher" ? "Grade / Title" : "Phase"}</th>
                    <th>Open W<sub>t</sub></th>
                    <th>Income Y<sub>t</sub></th>
                    <th>Need N<sub>t</sub></th>
                    <th>Spend C<sub>t</sub></th>
                    <th>Invested</th>
                    <th>Stock w<sub>t</sub></th>
                    <th>Return</th>
                    <th>Close W<sub>t+1</sub></th>
                  </tr>
                </thead>
                <tbody>
                  {ledgerRows.map((row) => (
                    <tr
                      key={row.age}
                      className={`${inspectedLedgerRow?.age === row.age ? "is-active" : ""} ${row.age === household.retire_age ? "rs-retire-row" : ""} ${row.shortfall ? "rs-short-row" : ""}`}
                      onClick={() => setSelectedLedgerAge(row.age)}
                    >
                      <td><strong>{row.age}</strong></td>
                      <td className="lp-muted-cell">
                        {row.working
                          ? row.grade
                            ? `${row.grade}/${row.step} ${row.title === "Specialist teacher" ? "Specialist" : row.title === "Head teacher" ? "Head" : row.title ?? ""}`
                            : "Working"
                          : "Retired"}
                      </td>
                      <td>{formatYearlyMoney(row.wealth_start)}</td>
                      <td>{formatYearlyMoney(row.income)}</td>
                      <td className="lp-muted-cell">{formatYearlyMoney(row.need)}</td>
                      <td>{formatYearlyMoney(row.consumption)}</td>
                      <td>{formatYearlyMoney(row.invested)}</td>
                      <td>{Math.round(row.equity_weight * 100)}%</td>
                      <td>{(row.portfolio_return * 100).toFixed(2)}%</td>
                      <td><strong>{formatYearlyMoney(row.wealth_end)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
