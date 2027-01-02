import { useMemo, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { PlotlyChart } from "../components/PlotlyChart";
import { ExplainTopicId, ResearchSectionId } from "../explainTopics";
import {
  formatMoney,
  formatPct,
  formatPerMonth,
  formatYearlyMoney,
} from "../format";
import {
  deriveSavingRateByAge,
  describeProfileBadge,
  describeRulePlain,
  formatSavingSchedule,
  RISK_MAP,
  savingKindLabel,
} from "../lib/wizardProfile";
import {
  Household,
  PAY_SCENARIO_LABELS,
  PayScenarioId,
  RecommendResponse,
  RiskProfile,
  SimulateResponse,
  WizardProfile,
} from "../types";
import { WizardStep } from "./AdvisorWizard";

interface AdvisorPlanViewProps {
  dark: boolean;
  household: Household;
  payScenario: PayScenarioId;
  wizardProfile: WizardProfile;
  rec: RecommendResponse | null;
  sim: SimulateResponse | null;
  recLoading: boolean;
  error: string | null;
  onEditStep: (step: WizardStep) => void;
  onChangeHousehold: (next: Household) => void;
  onChangeProfile: (next: WizardProfile) => void;
  onInspect: (topic: ExplainTopicId) => void;
  onOpenResearch: (section?: ResearchSectionId) => void;
}

/** Crisp SVG ring showing Stocks % vs Government Bonds % today. */
function AllocationRing({ stockPct }: { stockPct: number }) {
  const clamped = Math.min(100, Math.max(0, stockPct));
  const r = 54;
  const circ = 2 * Math.PI * r;
  const stockLen = (clamped / 100) * circ;
  return (
    <div className="adv-ring-wrap" aria-label={`${clamped}% stocks, ${100 - clamped}% government bonds`}>
      <svg viewBox="0 0 140 140" className="adv-ring-svg">
        <circle cx="70" cy="70" r={r} className="adv-ring-bonds" strokeWidth="16" fill="none" />
        <circle
          cx="70"
          cy="70"
          r={r}
          className="adv-ring-stocks"
          strokeWidth="16"
          fill="none"
          strokeDasharray={`${stockLen} ${circ}`}
          strokeLinecap="butt"
          transform="rotate(-90 70 70)"
        />
      </svg>
      <div className="adv-ring-center">
        <strong>{clamped}%</strong>
        <span>Stocks</span>
      </div>
    </div>
  );
}

export function AdvisorPlanView({
  dark,
  household,
  payScenario,
  wizardProfile,
  rec,
  sim,
  recLoading,
  error,
  onEditStep,
  onChangeHousehold,
  onChangeProfile,
  onInspect,
  onOpenResearch,
}: AdvisorPlanViewProps) {
  const [journeyTab, setJourneyTab] = useState<"wealth" | "saving">("wealth");
  const [showWhatIf, setShowWhatIf] = useState(false);

  const p = rec?.this_year;
  const rule = rec?.rule;
  const ret = rec?.retirement;
  const sum = rec?.comparison.recommended.summary;
  const bands = rec?.bands;

  const stockPctNow = p ? Math.round(p.equity_weight * 100) : 0;
  const bondPctNow = 100 - stockPctNow;
  const protectedCount = sum ? Math.round((1 - sum.share_paths_short) * 100) : 99;

  const payBelowNeed = Boolean(p && p.working && p.income < p.need - 1e-6);
  const noSafeRule = rec?.search.n_feasible === 0;

  const savingRateByAge = useMemo(() => {
    if (!bands || !rule) return [];
    return deriveSavingRateByAge(bands, household.retire_age, rule.saving_rate);
  }, [bands, rule, household.retire_age]);

  // Key allocation percentage milestones across life
  const allocMilestones = useMemo(() => {
    if (!bands?.equity_weight) return [];
    const ages = bands.ages.slice(0, bands.equity_weight.length);
    const targets = [
      { label: `Today (${household.age})`, age: household.age },
      { label: "Age 50", age: 50 },
      { label: `Retire (${household.retire_age})`, age: household.retire_age },
      { label: "Age 80", age: 80 },
    ];
    const seen = new Set<number>();
    return targets
      .filter((t) => t.age >= ages[0] && t.age <= ages[ages.length - 1] && !seen.has(t.age))
      .map((t) => {
        seen.add(t.age);
        const idx = ages.indexOf(t.age);
        const eq = idx >= 0 ? Math.round(bands.equity_weight![idx] * 100) : 0;
        return { label: t.label, stocks: eq, bonds: 100 - eq };
      });
  }, [bands, household.age, household.retire_age]);

  // Estimated monthly retirement budget
  const retirementBudget = useMemo(() => {
    if (!rec) return null;
    const pensionYearly = rec.pension_info?.pension ?? 0;
    const drawYearly = rec.retirement.wealth_p50 * rec.rule.withdrawal_rate;
    const retIdx = Math.min(
      rec.bands.need.length - 1,
      Math.max(0, household.retire_age - household.age)
    );
    const retNeedYearly = rec.bands.need[retIdx] ?? 0;
    return {
      pensionYearly,
      drawYearly,
      totalYearly: pensionYearly + drawYearly,
      needYearly: retNeedYearly,
    };
  }, [rec, household.age, household.retire_age]);

  const { allocChart, wealthChart, savingChart, comfortChart } = useMemo(() => {
    const ink = dark ? "#F1F5F9" : "#0F172A";
    const muted = dark ? "#94A3B8" : "#64748B";
    const grid = dark ? "#1E293B" : "#EDF0F5";
    const emerald = dark ? "#34D399" : "#059669";
    const emeraldFill = dark ? "rgba(52,211,153,0.42)" : "rgba(5,150,105,0.34)";
    const outerBand = dark ? "rgba(52,211,153,0.13)" : "rgba(5,150,105,0.10)";
    const innerBand = dark ? "rgba(52,211,153,0.28)" : "rgba(5,150,105,0.23)";
    const bondBlue = dark ? "#60A5FA" : "#3B82F6";
    const bondFill = dark ? "rgba(96,165,250,0.28)" : "rgba(59,130,246,0.20)";
    const hoverBg = dark ? "#11151D" : "#FFFFFF";
    const hoverBorder = dark ? "#232B3A" : "#DCE2EC";
    const font = { family: "Inter, system-ui, sans-serif", color: ink, size: 12 };

    const retireMarker = (minA: number, maxA: number) =>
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
                line: { color: ink, width: 1.2, dash: "dot" },
              },
            ],
            annotations: [
              {
                x: household.retire_age,
                y: 0.98,
                xref: "x",
                yref: "paper",
                text: `Retire at ${household.retire_age}`,
                showarrow: false,
                xanchor: "left",
                yanchor: "top",
                xshift: 6,
                font: { size: 11, color: muted },
              },
            ],
          }
        : { shapes: [], annotations: [] };

    const baseLayout = (height: number, ySuffix: string, yRange?: number[]): PlotlyLayout => ({
      height,
      margin: { l: 56, r: 16, t: 40, b: 48 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font,
      hovermode: "x unified",
      hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: 1.03, xanchor: "left", yanchor: "bottom", font: { size: 11.5 } },
      xaxis: {
        title: { text: "Age", font: { size: 11.5, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
        ticks: "outside",
        ticklen: 5,
        tickcolor: "rgba(0,0,0,0)",
      },
      yaxis: {
        ticksuffix: ySuffix,
        ...(yRange ? { range: yRange } : { rangemode: "tozero" }),
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
        ticks: "outside",
        ticklen: 5,
        tickcolor: "rgba(0,0,0,0)",
      },
    });

    if (!bands) {
      return { allocChart: null, wealthChart: null, savingChart: null, comfortChart: null };
    }

    const stepAges = bands.ages.slice(0, bands.need.length);
    const rMarkStep = retireMarker(stepAges[0], stepAges[stepAges.length - 1]);
    const rMarkWealth = retireMarker(bands.ages[0], bands.ages[bands.ages.length - 1]);

    // 1. 100% Stacked Area Allocation Chart (Stocks % + Bonds % = 100%)
    let aChart: { data: PlotlyTrace[]; layout: PlotlyLayout } | null = null;
    if (bands.equity_weight) {
      const stocks = bands.equity_weight.map((w) => Math.round(w * 1000) / 10);
      const bonds = stocks.map((s) => Math.round((100 - s) * 10) / 10);
      aChart = {
        data: [
          {
            type: "scatter",
            mode: "lines",
            name: "Turkish Stocks (BIST 100) %",
            x: stepAges,
            y: stocks,
            stackgroup: "alloc",
            line: { color: emerald, width: 2 },
            fillcolor: emeraldFill,
            hovertemplate: "<b>Stocks: %{y:.0f}%</b><extra></extra>",
          },
          {
            type: "scatter",
            mode: "lines",
            name: "Government Bonds (DİBS) %",
            x: stepAges,
            y: bonds,
            stackgroup: "alloc",
            line: { color: bondBlue, width: 1.8 },
            fillcolor: bondFill,
            hovertemplate: "Bonds: %{y:.0f}%<extra></extra>",
          },
        ],
        layout: {
          ...baseLayout(300, "%", [0, 100]),
          ...rMarkStep,
        },
      };
    }

    // 2. Projected Wealth Journey
    const toM = (arr: number[]) => arr.map((v) => v / 1000);
    const wChart: { data: PlotlyTrace[]; layout: PlotlyLayout } = {
      data: [
        {
          type: "scatter",
          mode: "lines",
          name: "Tough 1-in-20",
          x: bands.ages,
          y: toM(bands.wealth_p5),
          line: { width: 0 },
          showlegend: false,
          hovertemplate: "Tough future (5%): %{y:,.2f}M TL<extra></extra>",
        },
        {
          type: "scatter",
          mode: "lines",
          name: "Wide range (90% of futures)",
          x: bands.ages,
          y: toM(bands.wealth_p95),
          fill: "tonexty",
          fillcolor: outerBand,
          line: { width: 0 },
          hovertemplate: "Strong future (95%): %{y:,.2f}M TL<extra></extra>",
        },
        {
          type: "scatter",
          mode: "lines",
          name: "Lower typical",
          x: bands.ages,
          y: toM(bands.wealth_p25),
          line: { width: 0 },
          showlegend: false,
          hovertemplate: "25th pct: %{y:,.2f}M TL<extra></extra>",
        },
        {
          type: "scatter",
          mode: "lines",
          name: "Likely middle range",
          x: bands.ages,
          y: toM(bands.wealth_p75),
          fill: "tonexty",
          fillcolor: innerBand,
          line: { width: 0 },
          hovertemplate: "75th pct: %{y:,.2f}M TL<extra></extra>",
        },
        {
          type: "scatter",
          mode: "lines",
          name: "Typical future",
          x: bands.ages,
          y: toM(bands.wealth_p50),
          line: { color: emerald, width: 2.8 },
          hovertemplate: "<b>Typical savings: %{y:,.2f}M TL</b><extra></extra>",
        },
      ],
      layout: {
        ...baseLayout(310, "M TL"),
        ...rMarkWealth,
      },
    };

    // 3. Saving Rate Over Career (%)
    const workAges = stepAges.filter((a) => a < household.retire_age);
    const workRates = savingRateByAge.slice(0, workAges.length).map((r) => Math.round(r * 1000) / 10);
    const maxRate = Math.max(25, ...workRates, 35);
    const sChart: { data: PlotlyTrace[]; layout: PlotlyLayout } = {
      data: [
        {
          type: "scatter",
          mode: "lines",
          name: "Share of income saved",
          x: workAges,
          y: workRates,
          fill: "tozeroy",
          fillcolor: outerBand,
          line: { color: emerald, width: 2.6 },
          hovertemplate: "<b>Age %{x}: save %{y:.1f}% of pay</b><extra></extra>",
        },
      ],
      layout: {
        ...baseLayout(310, "%", [0, Math.min(100, Math.ceil(maxRate / 10) * 10 + 5)]),
      },
    };

    // 4. Monthly Spending vs Essential Bills
    const cChart: { data: PlotlyTrace[]; layout: PlotlyLayout } = {
      data: [
        {
          type: "scatter",
          mode: "lines",
          name: "Essential monthly bills",
          x: stepAges,
          y: bands.need.map((v) => v / 12),
          line: { color: ink, width: 1.7, dash: "dash" },
          hovertemplate: "Essentials: %{y:,.1f}k TL/mo<extra></extra>",
        },
        {
          type: "scatter",
          mode: "lines",
          name: "Typical monthly spending",
          x: stepAges,
          y: bands.consumption_median.map((v) => v / 12),
          line: { color: emerald, width: 2.6 },
          hovertemplate: "<b>Typical spending: %{y:,.1f}k TL/mo</b><extra></extra>",
        },
      ],
      layout: {
        ...baseLayout(290, "k TL"),
        ...rMarkStep,
      },
    };

    return { allocChart: aChart, wealthChart: wChart, savingChart: sChart, comfortChart: cChart };
  }, [bands, savingRateByAge, dark, household.retire_age]);

  // Income split percentages for this year's visual bar
  const incomeSplit = useMemo(() => {
    if (!p || p.income <= 0) return null;
    const saved = Math.max(0, p.save);
    const essentials = Math.min(p.spend, p.need);
    const flexible = Math.max(0, p.spend - essentials);
    const total = Math.max(1e-6, essentials + flexible + saved);
    return {
      essentialsPct: Math.round((essentials / total) * 100),
      flexiblePct: Math.round((flexible / total) * 100),
      savedPct: Math.max(0, 100 - Math.round((essentials / total) * 100) - Math.round((flexible / total) * 100)),
      essentials,
      flexible,
      saved,
    };
  }, [p]);

  return (
    <main className={`adv-plan-shell ${recLoading ? "is-updating" : ""}`}>
      <div className="adv-plan-container">
        {/* Top Interactive Profile Context Strip */}
        <header className="adv-context-bar">
          <div className="adv-context-pills">
            <button type="button" className="adv-ctx-pill" onClick={() => onEditStep(1)}>
              <span className="adv-ctx-lbl">Career</span>
              <strong>
                {PAY_SCENARIO_LABELS[payScenario].short} &middot; Age {household.age}&rarr;
                {household.retire_age}
              </strong>
            </button>
            <button type="button" className="adv-ctx-pill" onClick={() => onEditStep(3)}>
              <span className="adv-ctx-lbl">Income</span>
              <strong>
                {formatPerMonth(household.income + household.partner_income)}/mo &middot;{" "}
                {formatMoney(household.wealth)} saved
              </strong>
            </button>
            <button type="button" className="adv-ctx-pill" onClick={() => onEditStep(4)}>
              <span className="adv-ctx-lbl">Home</span>
              <strong>
                {household.children} {household.children === 1 ? "child" : "children"} &middot;{" "}
                {household.housing === "rent"
                  ? "Renting"
                  : household.housing === "mortgage"
                    ? "Home loan"
                    : "Own home"}
              </strong>
            </button>
            <button type="button" className="adv-ctx-pill" onClick={() => onEditStep(5)}>
              <span className="adv-ctx-lbl">Style</span>
              <strong>{describeProfileBadge(wizardProfile)}</strong>
            </button>
          </div>

          <div className="adv-context-actions">
            <button type="button" className="lp-btn lp-btn-outline" onClick={() => onEditStep(1)}>
              Edit Wizard
            </button>
            <button
              type="button"
              className="lp-btn lp-btn-ghost adv-prof-bridge"
              onClick={() => onOpenResearch()}
            >
              Inspect in Research Workbench &rarr;
            </button>
          </div>
        </header>

        {error && (
          <div className="adv-alert-error" role="alert">
            {error}
          </div>
        )}

        {payBelowNeed && p && (
          <div className="adv-alert-error" role="alert">
            Your monthly pay ({formatPerMonth(p.income)}) is below your essential bills (
            {formatPerMonth(p.need)}), so there is no room to save this year. The plan does not count
            on using your savings while you work. Please check your bills in the Home step.
          </div>
        )}
        {noSafeRule && !payBelowNeed && (
          <div className="adv-alert-error" role="alert">
            None of the tested plans reaches the safety level you chose. This is the one that comes
            closest; {p && !p.working ? "" : "retiring later or "}lowering monthly bills would help.
          </div>
        )}

        {/* ==================== HERO STAGE: THIS YEAR'S ACTION + TODAY'S ALLOCATION % ==================== */}
        <section className="adv-hero-grid">
          {/* Left: This Year's Action Plan */}
          <div className="adv-surface adv-hero-main">
            <div className="adv-surface-top">
              <div className="adv-badge-row">
                <span className="adv-tag-accent">Your Personal Plan</span>
                {rule && (
                  <span className="adv-tag-soft">
                    {savingKindLabel(rule.saving_kind)} saving &middot;{" "}
                    {formatSavingSchedule(rule.saving_kind, rule.saving_params, rule.saving_rate)}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="lp-inspect-chip"
                onClick={() => onInspect("this_year_save")}
              >
                <span className="lp-inspect-icon" aria-hidden="true">
                  i
                </span>
                How?
              </button>
            </div>

            <h1 className="adv-hero-title">
              {p
                ? p.working
                  ? `Set aside ${formatPerMonth(Math.max(0, p.save))} each month this year`
                  : `Draw ${formatPerMonth(Math.abs(p.save))} a month from savings`
                : "Building your personal lifecycle plan…"}
            </h1>

            {rule && (
              <p className="adv-hero-narrative">
                {describeRulePlain(rule, household.age, household.retire_age)}
              </p>
            )}

            {/* Big Monthly Action KPIs */}
            {p && (
              <div className="adv-hero-kpis">
                <div className="adv-kpi">
                  <span className="adv-kpi-label">{p.working ? "Save / month" : "Withdraw / month"}</span>
                  <strong>{formatPerMonth(Math.abs(p.save))}</strong>
                  <span className="adv-kpi-sub">
                    {formatYearlyMoney(Math.abs(p.save))} / yr ({formatPct(Math.abs(p.saving_rate_used))} of pay)
                  </span>
                </div>
                <div className="adv-kpi">
                  <span className="adv-kpi-label">Spend / month</span>
                  <strong>{formatPerMonth(p.spend)}</strong>
                  <span className="adv-kpi-sub">
                    {formatYearlyMoney(p.spend)} / yr &middot; Essentials {formatPerMonth(p.need)}
                  </span>
                </div>
                <div className="adv-kpi">
                  <span className="adv-kpi-label">Typical savings at {household.retire_age}</span>
                  <strong>{ret ? formatMoney(ret.wealth_p50) : "—"}</strong>
                  <span className="adv-kpi-sub">
                    {ret ? `Tough 1-in-20: ${formatMoney(ret.wealth_p5)}` : ""}
                  </span>
                </div>
              </div>
            )}

            {/* Visual Income Split Bar */}
            {incomeSplit && (
              <div className="adv-split-wrap">
                <div className="adv-split-bar" role="img" aria-label="Monthly income breakdown">
                  <div
                    className="adv-split-seg adv-seg-need"
                    style={{ width: `${incomeSplit.essentialsPct}%` }}
                  />
                  {incomeSplit.flexiblePct > 0 && (
                    <div
                      className="adv-split-seg adv-seg-flex"
                      style={{ width: `${incomeSplit.flexiblePct}%` }}
                    />
                  )}
                  {incomeSplit.savedPct > 0 && (
                    <div
                      className="adv-split-seg adv-seg-save"
                      style={{ width: `${incomeSplit.savedPct}%` }}
                    />
                  )}
                </div>
                <div className="adv-split-legend">
                  <span>
                    <i className="adv-dot adv-dot-need" /> Essentials {incomeSplit.essentialsPct}%
                  </span>
                  <span>
                    <i className="adv-dot adv-dot-flex" /> Lifestyle {incomeSplit.flexiblePct}%
                  </span>
                  <span>
                    <i className="adv-dot adv-dot-save" /> Saved {incomeSplit.savedPct}%
                  </span>
                </div>
              </div>
            )}

            {/* Instant Personality Switcher */}
            <div className="adv-personality-strip">
              <div className="adv-pers-info">
                <span>Tailored to your style:</span>
                <div className="adv-mini-pills" role="group" aria-label="Quick risk personality">
                  {(["cautious", "balanced", "growth"] as RiskProfile[]).map((rk) => (
                    <button
                      key={rk}
                      type="button"
                      className={wizardProfile.risk === rk ? "is-active" : ""}
                      onClick={() => onChangeProfile({ ...wizardProfile, risk: rk })}
                    >
                      {RISK_MAP[rk].short}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Today's Portfolio Allocation (% Focus) */}
          <div className="adv-surface adv-alloc-hero">
            <div className="adv-surface-top">
              <div>
                <span className="adv-eyebrow">Today&apos;s Portfolio Mix</span>
                <h2>Allocation (%)</h2>
              </div>
              <button
                type="button"
                className="lp-inspect-chip"
                onClick={() => onInspect("asset_split")}
              >
                <span className="lp-inspect-icon" aria-hidden="true">
                  i
                </span>
                Why?
              </button>
            </div>

            <div className="adv-ring-stage">
              <AllocationRing stockPct={stockPctNow} />
            </div>

            <div className="adv-alloc-rows">
              <div className="adv-alloc-row">
                <div className="adv-alloc-left">
                  <i className="adv-dot adv-dot-stocks" />
                  <div>
                    <strong>Turkish Stocks (BIST 100)</strong>
                    <span>Higher long-term growth, larger swings</span>
                  </div>
                </div>
                <div className="adv-alloc-right">
                  <strong>{stockPctNow}%</strong>
                  <span>{p ? formatYearlyMoney(p.equity) : "—"}</span>
                </div>
              </div>

              <div className="adv-alloc-row">
                <div className="adv-alloc-left">
                  <i className="adv-dot adv-dot-bonds" />
                  <div>
                    <strong>Government Bonds (DİBS)</strong>
                    <span>Steady real cushion for safety</span>
                  </div>
                </div>
                <div className="adv-alloc-right">
                  <strong>{bondPctNow}%</strong>
                  <span>{p ? formatYearlyMoney(p.bonds) : "—"}</span>
                </div>
              </div>
            </div>

            <p className="adv-alloc-foot">
              Total invested after this year&apos;s saving:{" "}
              <strong>{p ? formatYearlyMoney(p.savings_after) : "—"}</strong>. Shifts 1% per year
              from stocks into bonds toward retirement.
            </p>
          </div>
        </section>

        {/* ==================== MODULE 1: LIFETIME PORTFOLIO ALLOCATION (100% STACKED %) ==================== */}
        <section className="adv-surface">
          <div className="adv-sec-head">
            <div>
              <span className="adv-eyebrow">Automatic Age-Based De-Risking</span>
              <h2>How your portfolio mix (%) changes over your lifetime</h2>
            </div>
            <div className="adv-milestone-row">
              {allocMilestones.map((m) => (
                <div key={m.label} className="adv-milestone-pill">
                  <span>{m.label}</span>
                  <strong>
                    {m.stocks}% / {m.bonds}%
                  </strong>
                </div>
              ))}
            </div>
          </div>

          {allocChart ? (
            <PlotlyChart
              data={allocChart.data}
              layout={allocChart.layout}
              ariaLabel="100% stacked portfolio allocation by age"
            />
          ) : (
            <div className="lp-skeleton" />
          )}
        </section>

        {/* ==================== MODULE 2: SAVINGS & SAVING RATE JOURNEY ==================== */}
        <section className="adv-surface">
          <div className="adv-sec-head">
            <div>
              <span className="adv-eyebrow">Your Wealth &amp; Saving Path</span>
              <h2>
                {journeyTab === "wealth"
                  ? "Projected savings across 1,000 simulated futures"
                  : "Share of income saved each working year (%)"}
              </h2>
            </div>

            <div className="lp-mini-toggle" role="tablist" aria-label="Journey chart focus">
              <button
                type="button"
                role="tab"
                aria-selected={journeyTab === "wealth"}
                aria-pressed={journeyTab === "wealth"}
                onClick={() => setJourneyTab("wealth")}
              >
                Projected Savings
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={journeyTab === "saving"}
                aria-pressed={journeyTab === "saving"}
                onClick={() => setJourneyTab("saving")}
              >
                Saving Rate (%)
              </button>
            </div>
          </div>

          {journeyTab === "wealth" && ret && (
            <div className="adv-ret-strip">
              <div>
                <span>Tough future (worst 5%) at {ret.age}</span>
                <strong>{formatMoney(ret.wealth_p5)}</strong>
              </div>
              <div className="is-highlight">
                <span>Typical future (median) at {ret.age}</span>
                <strong>{formatMoney(ret.wealth_p50)}</strong>
              </div>
              <div>
                <span>Strong future (top 5%) at {ret.age}</span>
                <strong>{formatMoney(ret.wealth_p95)}</strong>
              </div>
            </div>
          )}

          {journeyTab === "wealth" ? (
            wealthChart ? (
              <PlotlyChart
                data={wealthChart.data}
                layout={wealthChart.layout}
                ariaLabel="Projected savings fan chart"
              />
            ) : (
              <div className="lp-skeleton" />
            )
          ) : savingChart ? (
            <PlotlyChart
              data={savingChart.data}
              layout={savingChart.layout}
              ariaLabel="Saving rate percentage over working years"
            />
          ) : (
            <div className="lp-skeleton" />
          )}
        </section>

        {/* ==================== MODULE 3: RETIREMENT COMFORT & SAFETY CHECK ==================== */}
        <section className="adv-comfort-grid">
          <div className="adv-surface adv-safety-card">
            <div className="adv-surface-top">
              <div>
                <span className="adv-eyebrow">Household Protection</span>
                <h2>Retirement comfort &amp; safety</h2>
              </div>
              <button
                type="button"
                className="lp-inspect-chip"
                onClick={() => onInspect("shortfall_risk")}
              >
                <span className="lp-inspect-icon" aria-hidden="true">
                  i
                </span>
                Details
              </button>
            </div>

            <div className="adv-safety-hero">
              <div className={`adv-safety-score ${protectedCount >= 95 ? "is-good" : "is-warn"}`}>
                <strong>{protectedCount}</strong>
                <span>/ 100</span>
              </div>
              <p>
                In <strong>{protectedCount} out of 100</strong> simulated futures, your household
                covers every essential bill from today through age 90 without falling short.
              </p>
            </div>

            {retirementBudget && (
              <div className="adv-ret-budget">
                <div className="adv-budget-row">
                  <span>Estimated SGK 5510 pension</span>
                  <strong>{formatPerMonth(retirementBudget.pensionYearly)} / mo</strong>
                </div>
                <div className="adv-budget-row">
                  <span>4% safe draw from typical savings</span>
                  <strong>+ {formatPerMonth(retirementBudget.drawYearly)} / mo</strong>
                </div>
                <div className="adv-budget-row is-total">
                  <span>Estimated monthly retirement income</span>
                  <strong>{formatPerMonth(retirementBudget.totalYearly)} / mo</strong>
                </div>
                <div className="adv-budget-row is-muted">
                  <span>Estimated retirement essentials (age {household.retire_age})</span>
                  <span>{formatPerMonth(retirementBudget.needYearly)} / mo</span>
                </div>
              </div>
            )}
          </div>

          <div className="adv-surface">
            <div className="adv-sec-head">
              <div>
                <span className="adv-eyebrow">Monthly Budget Path</span>
                <h2>Typical monthly spending vs. essential bills</h2>
              </div>
            </div>
            {comfortChart ? (
              <PlotlyChart
                data={comfortChart.data}
                layout={comfortChart.layout}
                ariaLabel="Monthly spending versus essential household bills"
              />
            ) : (
              <div className="lp-skeleton" />
            )}
          </div>
        </section>

        {/* ==================== OPTIONAL COLLAPSIBLE "WHAT IF?" EXPLORER ==================== */}
        <section className="adv-surface adv-whatif">
          <div className="adv-whatif-head">
            <div>
              <span className="adv-eyebrow">Quick Exploration</span>
              <h3>What if I retire earlier, or follow a fixed rule instead?</h3>
            </div>
            <button
              type="button"
              className="lp-btn lp-btn-outline"
              onClick={() => setShowWhatIf((v) => !v)}
            >
              {showWhatIf ? "Hide sandbox" : "Explore What-Ifs"}
            </button>
          </div>

          {showWhatIf && (
            <div className="adv-whatif-body">
              <div className="adv-whatif-slider">
                <label>
                  <span>
                    Target retirement age: <strong>Age {household.retire_age}</strong>
                  </span>
                  <input
                    type="range"
                    min={Math.max(household.age, Math.min(50, household.retire_age))}
                    max={Math.max(72, household.retire_age)}
                    step={1}
                    value={household.retire_age}
                    onChange={(e) =>
                      onChangeHousehold({ ...household, retire_age: Number(e.target.value) })
                    }
                  />
                </label>
              </div>

              {rec && sim && (
                <div className="adv-compare-cards">
                  {(
                    [
                      ["recommended", "Your Personalized Plan", rec.comparison.recommended.summary],
                      ["steady", "Fixed 60% Stocks", rec.comparison.steady.summary],
                      ["age", "Simple (100 − age)%", rec.comparison.age.summary],
                      ["cautious", "Fixed 20% Stocks", rec.comparison.cautious.summary],
                    ] as const
                  ).map(([key, label, s]) => (
                    <div
                      key={key}
                      className={`adv-cmp-card ${key === "recommended" ? "is-winner" : ""}`}
                    >
                      <strong>{label}</strong>
                      <div className="adv-cmp-stat">
                        <span>Typical at {household.retire_age}</span>
                        <b>{formatMoney(s.median_wealth_at_retirement)}</b>
                      </div>
                      <div className="adv-cmp-stat">
                        <span>Tough 1-in-20</span>
                        <b>{formatMoney(s.p5_wealth_at_retirement)}</b>
                      </div>
                      <div className="adv-cmp-stat">
                        <span>Futures protected</span>
                        <b>{Math.round((1 - s.share_paths_short) * 100)} / 100</b>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
