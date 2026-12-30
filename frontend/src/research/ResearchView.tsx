import { useEffect, useMemo, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { fetchSensitivity } from "../api";
import { FormulaId, StandardFormula } from "../components/MathFormula";
import { PlotlyChart } from "../components/PlotlyChart";
import {
  buildGovernanceRows,
  ResearchSectionId,
  SOURCE_BADGE_LABELS,
} from "../explainTopics";
import {
  formatGlide,
  formatMoney,
  formatPct,
  formatYearlyMoney,
  needToday,
  SourceKind,
} from "../format";
import {
  describeProfileBadge,
  formatSavingSchedule,
  isDefaultWizardProfile,
} from "../lib/wizardProfile";
import {
  BASE_RULE_META,
  DEFAULT_MARKET,
  DEFAULT_MAX_SHORT_SHARE,
  DEFAULT_SCORE_CONFIG,
  ExampleHousehold,
  Household,
  ModelOverrides,
  MonteCarloResponse,
  PayScenarioId,
  RecommendResponse,
  SensitivityRow,
  SimulateResponse,
  WizardProfile,
} from "../types";
import { MonteCarloTab } from "./MonteCarloTab";
import { PathDetailDrawer } from "./PathDetailDrawer";
import { SimulationStoryTab } from "./SimulationStoryTab";
import { TopPoliciesTab } from "./TopPoliciesTab";

interface ResearchViewProps {
  dark: boolean;
  examples: ExampleHousehold[];
  presetKey: string;
  household: Household;
  presetName: string;
  payScenario: PayScenarioId;
  wizardProfile: WizardProfile;
  seed: number;
  nPaths: number;
  maxShortShare: number;
  overrides: ModelOverrides;
  sim: SimulateResponse | null;
  rec: RecommendResponse | null;
  baselineRec: RecommendResponse | null;
  mc: MonteCarloResponse | null;
  mcLoading: boolean;
  selectedPath: number | null;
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
  onSelectPath: (pathIdx: number) => void;
  onResetOverrides: () => void;
  onSwitchToPlanner: () => void;
}

type ResearchTab = "story" | "mc" | "top3" | "theory";
type ControlGroup = "prefs" | "income" | "markets";
type TheorySubTab = "sensitivity" | "formulas" | "sources";

const QUICK_EXPERIMENTS: {
  id: string;
  label: string;
  overrides: ModelOverrides;
  maxShortShare: number;
}[] = [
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
  wizardProfile,
  seed,
  nPaths,
  maxShortShare,
  overrides,
  sim,
  rec,
  baselineRec,
  mc,
  mcLoading,
  selectedPath,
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
  onSelectPath,
  onResetOverrides,
  onSwitchToPlanner,
}: ResearchViewProps) {
  const [tab, setTab] = useState<ResearchTab>("story");
  const [controlGroup, setControlGroup] = useState<ControlGroup>("prefs");
  const [theorySub, setTheorySub] = useState<TheorySubTab>("sensitivity");
  const [sourceFilter, setSourceFilter] = useState<SourceKind | "all">("all");
  const [expandedSourceItem, setExpandedSourceItem] = useState<string | null>(null);
  const [showMcPopover, setShowMcPopover] = useState(false);

  // Unified slide-over Path Detail Drawer shared by both How It Works & Monte Carlo Lab
  const [pathDrawerOpen, setPathDrawerOpen] = useState(false);
  const [drawerAge, setDrawerAge] = useState<number | null>(null);

  const [sensitivityRows, setSensitivityRows] = useState<SensitivityRow[] | null>(null);
  const [sensLoading, setSensLoading] = useState(false);

  useEffect(() => {
    if (!targetSection) return;
    if (targetSection === "optimization") setTab("top3");
    else if (targetSection === "ledger") setTab("mc");
    else if (targetSection === "formulas" || targetSection === "theory") {
      setTab("theory");
      setTheorySub("formulas");
    } else if (targetSection === "rules-provenance") {
      setTab("theory");
      setTheorySub("sources");
    } else {
      setTab("story");
    }
    onClearTargetSection();
  }, [targetSection, onClearTargetSection]);

  useEffect(() => {
    if (tab !== "theory" || theorySub !== "sensitivity") return;
    const controller = new AbortController();
    setSensLoading(true);
    fetchSensitivity(
      {
        household,
        pay_scenario: payScenario,
        seed,
        n_paths: Math.min(nPaths, 1000),
      },
      controller.signal
    )
      .then((res) => {
        setSensitivityRows(res.rows);
        setSensLoading(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setSensLoading(false);
      });
    return () => controller.abort();
  }, [tab, theorySub, household, payScenario, seed, nPaths]);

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
    path:
      payScenario === "career"
        ? "teacher"
        : payScenario === "civil"
          ? "clerk"
          : payScenario === "public"
            ? "public"
            : null,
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

  const theoryChart = useMemo(() => {
    const rb = rec?.bands;
    if (!rb?.equity_weight || !sim) return null;
    const ink = dark ? "#F1F5F9" : "#0F172A";
    const muted = dark ? "#94A3B8" : "#64748B";
    const grid = dark ? "#1E293B" : "#EDF0F5";
    const accent = dark ? "#34D399" : "#059669";
    const blue = dark ? "#60A5FA" : "#2563EB";
    const amber = dark ? "#FBBF24" : "#D97706";
    const hoverBg = dark ? "#11151D" : "#FFFFFF";
    const hoverBorder = dark ? "#232B3A" : "#DCE2EC";

    const ages = sim.rules.age.ages.slice(0, sim.rules.age.need.length);
    const traces: PlotlyTrace[] = [
      {
        type: "scatter",
        mode: "lines",
        name: `Our rule ${formatGlide(rec!.rule.glide_start)}`,
        x: ages,
        y: rb.equity_weight.map((w) => w * 100),
        line: { color: accent, width: 3 },
        hovertemplate: "<b>Our rule: %{y:.0f}% stocks</b><extra></extra>",
      },
    ];
    if (rec?.theory_shares) {
      const th = rec.theory_shares;
      traces.push({
        type: "scatter",
        mode: "lines",
        name: `Merton (1969) w* (${Math.round(Math.min(1, Math.max(0, th.merton)) * 100)}%)`,
        x: th.ages,
        y: th.ages.map(() => Math.min(100, Math.max(0, th.merton * 100))),
        line: { color: muted, width: 1.7, dash: "dot" },
        hovertemplate: "Merton constant w*: %{y:.0f}%<extra></extra>",
      });
      traces.push({
        type: "scatter",
        mode: "lines",
        name: "Merton + human capital (CGM intuition)",
        x: th.ages,
        y: th.with_future_pay.map((w) => w * 100),
        line: { color: blue, width: 2.2, dash: "dashdot" },
        hovertemplate: "With human capital: %{y:.0f}%<extra></extra>",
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
    for (const id of ["steady", "cautious"] as const) {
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

    const layout: PlotlyLayout = {
      height: 300,
      margin: { l: 54, r: 16, t: 34, b: 46 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "Inter, system-ui, sans-serif", color: ink, size: 12 },
      hovermode: "x unified",
      hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: 1.03, xanchor: "left", yanchor: "bottom", font: { size: 11 } },
      xaxis: {
        title: { text: "Age", font: { size: 11.5, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
      },
      yaxis: {
        ticksuffix: "%",
        range: [0, 105],
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
      },
    };
    return { data: traces, layout };
  }, [rec, baselineRec, sim, dark, hasOverrides]);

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
  function handleOpenPathInspector(pathIdx: number, age?: number | null) {
    onSelectPath(pathIdx);
    setDrawerAge(age ?? household.retire_age);
    setPathDrawerOpen(true);
  }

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

  const formulaRows: { id: FormulaId; values: [string, string][]; why: string }[] = [
    {
      id: "budget",
      values: rec?.deterministic_trace?.[0]
        ? [
            ["W₀ + Y₀ − C₀", formatYearlyMoney(rec.deterministic_trace[0].invested)],
            ["Blended R_p", `${(rec.deterministic_trace[0].portfolio_return * 100).toFixed(2)}%`],
            ["Closing W₁", formatYearlyMoney(rec.deterministic_trace[0].wealth_end)],
          ]
        : [["W₀", formatYearlyMoney(household.wealth)]],
      why: "Annual self-financing budget equation. Borrowing (C_t > W_t + Y_t) and short selling (w_t < 0 or > 1) are strictly prohibited.",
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
              ["Profile / growth", payActive.path === "public" ? "Aktuğ (2017/2021)" : `${(payActive.real_growth * 100).toFixed(1)}%/yr`],
              ["Shock vol σ_Y", `${(payActive.shock_vol * 100).toFixed(1)}%`],
            ],
      why: "Models Turkish Law 657 grade/step progression + Uzman/Başöğretmen titles (or Aktuğ public-sector graduate age profile).",
    },
    {
      id: "returns",
      values: [
        ["BIST 100 mean / vol", `${formatPct(market.equity_mean)} / ${formatPct(market.equity_vol)}`],
        ["Log-drift μ", `${(logMu * 100).toFixed(2)}%`],
        ["DİBS safe real", formatPct(market.safe_return)],
      ],
      why: "BIST volatility (24%) is annualized from Taşkıran (2026) monthly s.d. 6.84% × √12. DİBS 2% is a cautious real rate.",
    },
    {
      id: "pension",
      values: [
        ["Service years", `${serviceYears} yrs (${household.service_start_age}→${household.retire_age})`],
        ["Career avg", rec?.pension_info ? `${formatYearlyMoney(rec.pension_info.average_pay)}/yr` : "—"],
        ["Est. 5510 pension", rec?.pension_info ? `${formatYearlyMoney(rec.pension_info.pension)}/yr (${formatPct(effectivePensionPct)})` : formatPct(effectivePensionPct)],
      ],
      why: "Law 5510 grants 2% per service year up to 90%, applied to 70% pensionable share of career-average net pay.",
    },
    {
      id: "policy",
      values: [
        ["Saving schedule", r ? formatSavingSchedule(r.saving_kind, r.saving_params, r.saving_rate) : "—"],
        ["Need guard N₀", `${formatYearlyMoney(totalNeed)}/yr`],
        ["Allocation glide", r ? `${formatGlide(r.glide_start)} → ${Math.round(r.equity_at_retirement * 100)}% at ${household.retire_age}` : "—"],
      ],
      why: "Compares flat, career-ramp, and buffer-stock surplus saving families paired with age-declining stock glide paths.",
    },
    {
      id: "crra",
      values: [
        ["Preferences", `γ=${scoreCfg.gamma.toFixed(1)}, β=${scoreCfg.beta.toFixed(2)}, λ=${scoreCfg.bequest_weight.toFixed(1)}`],
        ["Fresh CRRA CE", recSum?.draft_ce ? `${formatYearlyMoney(recSum.draft_ce)}/yr` : "—"],
        ["Raw score U", recSum?.draft_score !== undefined ? recSum.draft_score.toFixed(3) : "—"],
      ],
      why: "CRRA penalizes downside spending drops sharply; Certainty Equivalent (CE) translates utility into readable annual TL.",
    },
    {
      id: "grid",
      values: [
        ["Candidate pool", `${rec?.search.n_candidates ?? 80} rules · ${rec?.search.n_feasible ?? 0} feasible`],
        ["Shortfall cap p_max", formatPct(maxShortShare)],
        ["Search → Fresh seed", `${rec?.search.search_seed ?? seed} → ${rec?.search.fresh_seed ?? seed + 1000003}`],
      ],
      why: "All candidates face identical shocks (common random numbers); the selected winner is re-evaluated on unseen fresh futures.",
    },
  ];

  return (
    <main className="rw-shell">
      {/* ==================== LIVE LEFT CONTROL RAIL ==================== */}
      <aside className="rw-rail" aria-label="Model controls">
        <div className="rw-rail-sec">
          <div className="rw-rail-row">
            <span className="rw-eyebrow">Household</span>
            <button type="button" className="lp-link-btn" onClick={onSwitchToPlanner}>
              Open Wizard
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
            Age {household.age}&rarr;{household.retire_age} &middot; {formatYearlyMoney(totalPay)}/yr
            &middot; {formatYearlyMoney(household.wealth)} saved
          </div>
          {!isDefaultWizardProfile(wizardProfile) && (
            <div className="rw-wizard-sync">
              Wizard sync: <strong>{describeProfileBadge(wizardProfile)}</strong>
            </div>
          )}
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
                <input type="range" min={0} max={5} step={0.5} value={scoreCfg.bequest_weight} onChange={(e) => patchScore("bequest_weight", Number(e.target.value))} />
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

      {/* ==================== RIGHT ACADEMIC WORKSPACE ==================== */}
      <section className="rw-main">
        {/* Live 4-KPI Output Strip */}
        <div className={`rw-kpi-bar ${recLoading || loading ? "is-loading" : ""}`}>
          <div className="rw-kpi-item">
            <span className="rw-kpi-lbl">Save this year</span>
            <div className="rw-kpi-row">
              <strong>{p ? formatYearlyMoney(Math.abs(p.save)) : "—"}</strong>
              <span className="rw-kpi-unit">{p ? formatPct(Math.abs(p.saving_rate_used)) : ""}</span>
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

        {/* Clean 4-Tab Workbench Navigation */}
        <nav className="rw-tabs" role="tablist" aria-label="Research workbench views">
          {(
            [
              ["story", "How It Works"],
              ["mc", "Monte Carlo Lab"],
              ["top3", "Top 3 & Policy Search"],
              ["theory", "Theory & Calibration"],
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

        {/* TAB 1: HOW IT WORKS (4-STEP INTERACTIVE SIMULATION STORY) */}
        {tab === "story" && (
          <SimulationStoryTab
            dark={dark}
            household={household}
            market={market}
            payActive={payActive}
            scoreCfg={scoreCfg}
            seed={seed}
            nPaths={nPaths}
            maxShortShare={maxShortShare}
            titlesEnabled={titlesEnabled}
            rec={rec}
            mc={mc}
            onChangeSeed={onChangeSeed}
            onInspectPath={handleOpenPathInspector}
            onJumpToTab={setTab}
          />
        )}

        {/* TAB 2: MONTE CARLO LAB (SPAGHETTI + HISTOGRAMS + PATH INSPECTOR) */}
        {tab === "mc" && (
          <MonteCarloTab
            dark={dark}
            household={household}
            presetName={presetName}
            market={market}
            payActive={payActive}
            nPaths={nPaths}
            hasOverrides={hasOverrides}
            rec={rec}
            baselineRec={baselineRec}
            mc={mc}
            onInspectPath={handleOpenPathInspector}
          />
        )}

        {/* TAB 3: TOP 3 & POLICY SEARCH */}
        {tab === "top3" && (
          <TopPoliciesTab
            dark={dark}
            household={household}
            seed={seed}
            maxShortShare={maxShortShare}
            effectivePensionPct={effectivePensionPct}
            rec={rec}
            mc={mc}
            onTryBeta99={() => patchScore("beta", 0.99)}
          />
        )}

        {/* TAB 4: THEORY & CALIBRATION (CLEAN 3-WAY SWITCH — ZERO WALLS!) */}
        {tab === "theory" && (
          <div className="rw-body rw-stack">
            <div className="rs-chart-controls">
              <div className="lp-mini-toggle" role="tablist" aria-label="Academic reference focus">
                <button
                  type="button"
                  role="tab"
                  aria-selected={theorySub === "sensitivity"}
                  aria-pressed={theorySub === "sensitivity"}
                  onClick={() => setTheorySub("sensitivity")}
                >
                  Sensitivity Stress Tests
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={theorySub === "formulas"}
                  aria-pressed={theorySub === "formulas"}
                  onClick={() => setTheorySub("formulas")}
                >
                  Equations (1–7) &amp; Merton / CGM
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={theorySub === "sources"}
                  aria-pressed={theorySub === "sources"}
                  onClick={() => setTheorySub("sources")}
                >
                  Calibration &amp; Sources
                </button>
              </div>
            </div>

            {theorySub === "sensitivity" && (
              <div className="rw-stack">
                <span className="rw-chart-meta">
                  One-at-a-time perturbations around baseline defaults (γ=2, β=0.97) · live Python /sensitivity
                  {sensLoading ? " · Computing…" : ""}
                </span>
                {sensitivityRows ? (
                  <div className="lp-table-wrap">
                    <table className="lp-table rw-clean-table">
                      <thead>
                        <tr>
                          <th>Assumption Changed</th>
                          <th>Recommended Rule</th>
                          <th>Stock Now</th>
                          <th>Save / yr</th>
                          <th>Median @ {household.retire_age}</th>
                          <th>Shortfall</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sensitivityRows.map((row, idx) => (
                          <tr key={`${row.group}-${idx}`} className={row.group === "base" ? "is-active" : undefined}>
                            <td>
                              <strong>{row.label}</strong>
                              {row.change && <div className="rw-sens-sub">{row.change}</div>}
                            </td>
                            <td>
                              {formatSavingSchedule(row.saving_kind, row.saving_params, row.saving_rate)},{" "}
                              {formatGlide(row.glide_start)}
                            </td>
                            <td>{Math.round(row.stock_share * 100)}%</td>
                            <td>{formatYearlyMoney(Math.abs(row.save))}</td>
                            <td>{formatMoney(row.wealth_at_retirement)}</td>
                            <td>{formatPct(row.share_short)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="lp-skeleton" />
                )}
              </div>
            )}

            {theorySub === "formulas" && (
              <div className="rw-stack">
                <div className="rw-subsec">
                  <div className="rw-bar-meta">
                    <span className="rw-eyebrow">
                      Theoretical equity benchmark: Merton (1969) vs. Human Capital (CGM 2005) vs. Our Rule
                    </span>
                    {rec?.theory_shares && (
                      <span className="rw-chart-meta">
                        Merton w* = {Math.round(Math.min(1, Math.max(0, rec.theory_shares.merton)) * 100)}% at γ = {scoreCfg.gamma.toFixed(1)}
                      </span>
                    )}
                  </div>
                  {theoryChart ? (
                    <PlotlyChart data={theoryChart.data} layout={theoryChart.layout} ariaLabel="Merton vs CGM stock share" />
                  ) : (
                    <div className="lp-skeleton" />
                  )}
                </div>

                <div className="rw-formula-list">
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
                          <summary>Why this specification?</summary>
                          <p>{row.why}</p>
                        </details>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {theorySub === "sources" && (
              <div className="rw-stack">
                <div className="rw-bar-meta">
                  <span className="rw-eyebrow">Report calibration &amp; provenance &mdash; click any row for rationale &amp; official links</span>
                  <div className="lp-mini-toggle" role="group" aria-label="Filter sources">
                    {(["all", "published", "design", "review"] as const).map((k) => (
                      <button key={k} type="button" aria-pressed={sourceFilter === k} onClick={() => setSourceFilter(k)}>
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
                          <tr key={row.item} className={open ? "is-active" : undefined} onClick={() => setExpandedSourceItem(open ? null : row.item)}>
                            <td>
                              <strong>{row.item}</strong>
                              {open && (
                                <div className="rw-row-detail">
                                  <div><strong>Rationale:</strong> {row.rationale}</div>
                                  <div><strong>Limit:</strong> {row.limitation}</div>
                                  {row.links && (
                                    <div className="rs-links">
                                      {row.links.map((l) => (
                                        <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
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
            )}
          </div>
        )}
      </section>

      {/* Slide-Over Single-Path Inspector shared by How It Works & Monte Carlo Lab */}
      <PathDetailDrawer
        open={pathDrawerOpen}
        dark={dark}
        household={household}
        market={market}
        nPaths={nPaths}
        rec={rec}
        mc={mc}
        mcLoading={mcLoading}
        requestedPath={selectedPath}
        focusedAge={drawerAge}
        onChangeFocusedAge={setDrawerAge}
        onSelectPath={onSelectPath}
        onClose={() => setPathDrawerOpen(false)}
      />
    </main>
  );
}
