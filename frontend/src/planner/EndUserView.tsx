import { useMemo, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { PlotlyChart } from "../components/PlotlyChart";
import { ExplainTopicId, ResearchSectionId } from "../explainTopics";
import { needToday,
  formatGlide,
  formatMoney,
  formatPct,
  formatPerMonth,
  formatYearlyMoney,
  householdsMatch,
  monthlyToYearly,
  yearlyToMonthly,
} from "../format";
import {
  BASE_RULE_META,
  CustomRuleParams,
  DEFAULT_MARKET,
  ExampleHousehold,
  Household,
  PayScenarioId,
  RecommendResponse,
  RULE_ORDER,
  RuleId,
  SimulateResponse,
} from "../types";

interface EndUserViewProps {
  dark: boolean;
  examples: ExampleHousehold[];
  presetKey: string;
  household: Household;
  selectedRule: RuleId;
  customRule: CustomRuleParams;
  payScenario: PayScenarioId;
  sim: SimulateResponse | null;
  rec: RecommendResponse | null;
  loading: boolean;
  recLoading: boolean;
  error: string | null;
  recError: string | null;
  hasOverrides: boolean;
  onSelectPreset: (ex: ExampleHousehold) => void;
  onChangeHousehold: (next: Household) => void;
  onChangeRule: (id: RuleId) => void;
  onChangeCustomRule: (next: CustomRuleParams) => void;
  onChangePayScenario: (id: PayScenarioId) => void;
  onInspect: (topic: ExplainTopicId) => void;
  onOpenResearch: (section?: ResearchSectionId) => void;
}

type ChartTab = "savings" | "spending" | "compare";
type CompareMetric = "wealth" | "spending" | "shortfall" | "allocation";

const pctRound = (x: number) => `${Math.round(x * 1000) / 10}%`;

interface NumFieldProps {
  label: string;
  value: number;
  onChange: (raw: string) => void;
  suffix?: string;
  step?: number;
  min?: number;
  max?: number;
}

function NumField({ label, value, onChange, suffix, step = 1, min = 0, max }: NumFieldProps) {
  return (
    <label className="lp-field">
      <span className="lp-label">{label}</span>
      <span className="lp-input-wrap">
        <input
          className="lp-input"
          type="number"
          inputMode="decimal"
          value={value}
          step={step}
          min={min}
          max={max}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <span className="lp-suffix">{suffix}</span>}
      </span>
    </label>
  );
}

function InspectChip({
  label = "How?",
  ariaLabel,
  onClick,
}: {
  label?: string;
  ariaLabel: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="lp-inspect-chip"
      aria-label={ariaLabel}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
    >
      <span className="lp-inspect-icon" aria-hidden="true">
        i
      </span>
      {label}
    </button>
  );
}

export function EndUserView({
  dark,
  examples,
  presetKey,
  household,
  selectedRule,
  customRule,
  payScenario,
  sim,
  rec,
  loading,
  recLoading,
  error,
  recError,
  hasOverrides,
  onSelectPreset,
  onChangeHousehold,
  onChangeRule,
  onChangeCustomRule,
  onChangePayScenario,
  onInspect,
  onOpenResearch,
}: EndUserViewProps) {
  const [chartTab, setChartTab] = useState<ChartTab>("savings");
  const [chartSource, setChartSource] = useState<"recommended" | "selected">("recommended");
  const [compareMetric, setCompareMetric] = useState<CompareMetric>("wealth");

  const activePreset = examples.find((e) => e.key === presetKey) ?? null;
  const presetMatched = activePreset !== null && householdsMatch(household, activePreset.household);
  const market = rec?.market ?? sim?.market ?? DEFAULT_MARKET;

  function setField<K extends keyof Household>(key: K, raw: string) {
    const n = Number(raw);
    const v = Number.isFinite(n) ? n : 0;
    const cleaned =
      key === "age" || key === "service_start_age" || key === "retire_age" || key === "children" || key === "mortgage_years"
        ? Math.round(v)
        : v;
    onChangeHousehold({ ...household, [key]: cleaned });
  }

  function setMonthlyPay(key: "income" | "partner_income" | "rent" | "mortgage_payment", raw: string) {
    const n = Number(raw);
    onChangeHousehold({
      ...household,
      [key]: monthlyToYearly(Number.isFinite(n) ? n : 0),
    });
  }

  function showRule(id: RuleId | "recommended") {
    if (id === "recommended") {
      setChartSource("recommended");
    } else {
      onChangeRule(id);
      setChartSource("selected");
    }
  }

  function setCustom<K extends keyof CustomRuleParams>(key: K, pct: number) {
    onChangeCustomRule({ ...customRule, [key]: pct / 100 });
    showRule("custom");
  }

  const activeBands =
    chartSource === "recommended" && rec ? rec.bands : sim?.rules[selectedRule] ?? null;

  const serviceYears = Math.max(0, household.retire_age - household.service_start_age);
  const pensionReplacement =
    Math.min(market.accrual_cap, market.accrual * serviceYears) * market.pensionable_share;

  const estimatedPensionAtRetire = useMemo(() => {
    if (rec?.pension_info) return rec.pension_info.pension;
    const trace = rec?.deterministic_trace;
    if (trace) {
      const firstRet = trace.find((row) => !row.working);
      if (firstRet) return firstRet.income;
    }
    return pensionReplacement * (household.income + household.partner_income);
  }, [rec, pensionReplacement, household.income, household.partner_income]);

  const { savingsChart, spendingChart, shortfallChart, compareChart } = useMemo(() => {
    const ink = dark ? "#FAFAFA" : "#09090B";
    const muted = dark ? "#A1A1AA" : "#71717A";
    const grid = dark ? "#27272A" : "#EBEBEF";
    const accent = dark ? "#34D399" : "#059669";
    const outer = dark ? "rgba(52,211,153,0.14)" : "rgba(5,150,105,0.11)";
    const inner = dark ? "rgba(52,211,153,0.32)" : "rgba(5,150,105,0.25)";
    const bad = dark ? "#F87171" : "#DC2626";
    const hoverBg = dark ? "#18181B" : "#FFFFFF";
    const hoverBorder = dark ? "#3F3F46" : "#E4E4E7";
    const baseFont = { family: "Inter, system-ui, sans-serif", color: ink, size: 12 };

    const retireLine = (minAge: number, maxAge: number) => {
      if (household.retire_age <= minAge || household.retire_age >= maxAge) {
        return { shapes: [], annotations: [] };
      }
      return {
        shapes: [
          {
            type: "line",
            xref: "x",
            yref: "paper",
            x0: household.retire_age,
            x1: household.retire_age,
            y0: 0,
            y1: 1,
            line: { color: muted, width: 1.2, dash: "dot" },
          },
        ],
        annotations: [
          {
            x: household.retire_age,
            y: 1,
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
      };
    };

    let sChart: { data: PlotlyTrace[]; layout: PlotlyLayout } | null = null;
    let spChart: { data: PlotlyTrace[]; layout: PlotlyLayout } | null = null;
    let shChart: { data: PlotlyTrace[]; layout: PlotlyLayout } | null = null;

    if (activeBands) {
      const xs = activeBands.ages;
      const xc = xs.slice(0, activeBands.need.length);
      const toM = (arr: number[]) => arr.map((v) => v / 1000);
      const rMark = retireLine(xs[0], xs[xs.length - 1]);

      sChart = {
        data: [
          {
            type: "scatter",
            mode: "lines",
            name: "5th pct",
            x: xs,
            y: toM(activeBands.wealth_p5),
            line: { width: 0 },
            showlegend: false,
            hovertemplate: "Worst 5%: %{y:,.2f}M TL<extra></extra>",
          },
          {
            type: "scatter",
            mode: "lines",
            name: "90% of futures (p5–p95)",
            x: xs,
            y: toM(activeBands.wealth_p95),
            fill: "tonexty",
            fillcolor: outer,
            line: { width: 0 },
            hovertemplate: "Best 5%: %{y:,.2f}M TL<extra></extra>",
          },
          {
            type: "scatter",
            mode: "lines",
            name: "25th pct",
            x: xs,
            y: toM(activeBands.wealth_p25),
            line: { width: 0 },
            showlegend: false,
            hovertemplate: "25th pct: %{y:,.2f}M TL<extra></extra>",
          },
          {
            type: "scatter",
            mode: "lines",
            name: "Likely range (p25–p75)",
            x: xs,
            y: toM(activeBands.wealth_p75),
            fill: "tonexty",
            fillcolor: inner,
            line: { width: 0 },
            hovertemplate: "75th pct: %{y:,.2f}M TL<extra></extra>",
          },
          {
            type: "scatter",
            mode: "lines",
            name: "Median future",
            x: xs,
            y: toM(activeBands.wealth_p50),
            line: { color: accent, width: 2.8 },
            hovertemplate: "<b>Median: %{y:,.2f}M TL</b><extra></extra>",
          },
        ],
        layout: {
          height: 340,
          margin: { l: 64, r: 14, t: 32, b: 40 },
          paper_bgcolor: "rgba(0,0,0,0)",
          plot_bgcolor: "rgba(0,0,0,0)",
          font: baseFont,
          hovermode: "x unified",
          hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
          showlegend: true,
          legend: { orientation: "h", x: 0, y: 1.12, xanchor: "left", yanchor: "bottom" },
          xaxis: {
            title: { text: "Age", font: { size: 12, color: muted } },
            gridcolor: "rgba(0,0,0,0)",
            tickfont: { color: muted },
            range: [xs[0], xs[xs.length - 1]],
          },
          yaxis: {
            ticksuffix: "M TL",
            rangemode: "tozero",
            gridcolor: grid,
            zerolinecolor: grid,
            tickfont: { color: muted },
          },
          shapes: rMark.shapes,
          annotations: rMark.annotations,
        },
      };

      const stepMark = retireLine(xc[0], xc[xc.length - 1]);
      spChart = {
        data: [
          {
            type: "scatter",
            mode: "lines",
            name: "Spending need",
            x: xc,
            y: activeBands.need,
            line: { color: ink, width: 1.8, dash: "dash" },
            hovertemplate: "Need: %{y:,.0f}k TL<extra></extra>",
          },
          {
            type: "scatter",
            mode: "lines",
            name: "Median spending",
            x: xc,
            y: activeBands.consumption_median,
            line: { color: accent, width: 2.5 },
            hovertemplate: "<b>Median spending: %{y:,.0f}k TL</b><extra></extra>",
          },
        ],
        layout: {
          height: 260,
          margin: { l: 66, r: 12, t: 32, b: 40 },
          paper_bgcolor: "rgba(0,0,0,0)",
          plot_bgcolor: "rgba(0,0,0,0)",
          font: baseFont,
          hovermode: "x unified",
          hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
          showlegend: true,
          legend: { orientation: "h", x: 0, y: 1.16, xanchor: "left", yanchor: "bottom" },
          xaxis: {
            title: { text: "Age", font: { size: 12, color: muted } },
            gridcolor: "rgba(0,0,0,0)",
            tickfont: { color: muted },
          },
          yaxis: {
            ticksuffix: "k TL",
            rangemode: "tozero",
            gridcolor: grid,
            zerolinecolor: grid,
            tickfont: { color: muted },
          },
          shapes: stepMark.shapes,
          annotations: stepMark.annotations,
        },
      };

      const maxShort = Math.max(10, ...activeBands.share_short_by_age.map((v) => v * 100));
      shChart = {
        data: [
          {
            type: "bar",
            name: "Futures below need",
            x: xc,
            y: activeBands.share_short_by_age.map((v) => v * 100),
            marker: { color: bad, opacity: 0.85 },
            hovertemplate: "Age %{x}: %{y:.1f}% falling short<extra></extra>",
          },
        ],
        layout: {
          height: 260,
          margin: { l: 48, r: 12, t: 32, b: 40 },
          paper_bgcolor: "rgba(0,0,0,0)",
          plot_bgcolor: "rgba(0,0,0,0)",
          font: baseFont,
          hovermode: "x",
          hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
          showlegend: false,
          xaxis: {
            title: { text: "Age", font: { size: 12, color: muted } },
            gridcolor: "rgba(0,0,0,0)",
            tickfont: { color: muted },
          },
          yaxis: {
            ticksuffix: "%",
            range: [0, Math.min(105, Math.ceil(maxShort / 10) * 10 + 5)],
            gridcolor: grid,
            zerolinecolor: grid,
            tickfont: { color: muted },
          },
          shapes: stepMark.shapes,
          annotations: stepMark.annotations,
        },
      };
    }

    let cChart: { data: PlotlyTrace[]; layout: PlotlyLayout } | null = null;
    if (sim) {
      const first = sim.rules.steady;
      const stepAges = first.ages.slice(0, first.need.length);
      const traces: PlotlyTrace[] = [];

      if (compareMetric === "spending") {
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Spending need",
          x: stepAges,
          y: first.need,
          line: { color: ink, width: 1.6, dash: "dash" },
          hovertemplate: "Need: %{y:,.0f}k TL<extra></extra>",
        });
      }

      if (rec) {
        const rb = rec.bands;
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Recommended",
          x: compareMetric === "wealth" ? rb.ages : stepAges,
          y:
            compareMetric === "wealth"
              ? rb.wealth_p50.map((v) => v / 1000)
              : compareMetric === "spending"
                ? rb.consumption_median
                : compareMetric === "shortfall"
                  ? rb.share_short_by_age.map((v) => v * 100)
                  : (rb.equity_weight ?? []).map((w) => w * 100),
          line: { color: accent, width: 3.2 },
          hovertemplate:
            compareMetric === "wealth"
              ? "<b>Recommended: %{y:,.2f}M TL</b><extra></extra>"
              : compareMetric === "spending"
                ? "<b>Recommended: %{y:,.0f}k TL</b><extra></extra>"
                : "<b>Recommended: %{y:.1f}%</b><extra></extra>",
        });
      }

      for (const id of RULE_ORDER) {
        const r = sim.rules[id];
        const meta = BASE_RULE_META[id];
        traces.push({
          type: "scatter",
          mode: "lines",
          name: r.name,
          x: compareMetric === "wealth" ? r.ages : stepAges,
          y:
            compareMetric === "wealth"
              ? r.wealth_p50.map((v) => v / 1000)
              : compareMetric === "spending"
                ? r.consumption_median
                : compareMetric === "shortfall"
                  ? r.share_short_by_age.map((v) => v * 100)
                  : (r.equity_weight ?? []).map((w) => w * 100),
          line: { color: meta.color, width: id === selectedRule ? 2.4 : 1.6, dash: id === "custom" ? "dot" : undefined },
          hovertemplate:
            compareMetric === "wealth"
              ? `${r.name}: %{y:,.2f}M TL<extra></extra>`
              : compareMetric === "spending"
                ? `${r.name}: %{y:,.0f}k TL<extra></extra>`
                : `${r.name}: %{y:.1f}%<extra></extra>`,
        });
      }

      const maxAge = compareMetric === "wealth" ? first.ages[first.ages.length - 1] : stepAges[stepAges.length - 1];
      const rMark = retireLine(first.ages[0], maxAge);

      cChart = {
        data: traces,
        layout: {
          height: 340,
          margin: { l: 64, r: 14, t: 38, b: 40 },
          paper_bgcolor: "rgba(0,0,0,0)",
          plot_bgcolor: "rgba(0,0,0,0)",
          font: baseFont,
          hovermode: "x unified",
          hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
          showlegend: true,
          legend: { orientation: "h", x: 0, y: 1.14, xanchor: "left", yanchor: "bottom" },
          xaxis: {
            title: { text: "Age", font: { size: 12, color: muted } },
            gridcolor: "rgba(0,0,0,0)",
            tickfont: { color: muted },
          },
          yaxis:
            compareMetric === "wealth"
              ? { ticksuffix: "M TL", rangemode: "tozero", gridcolor: grid, zerolinecolor: grid, tickfont: { color: muted } }
              : compareMetric === "spending"
                ? { ticksuffix: "k TL", rangemode: "tozero", gridcolor: grid, zerolinecolor: grid, tickfont: { color: muted } }
                : { ticksuffix: "%", range: [0, 105], gridcolor: grid, zerolinecolor: grid, tickfont: { color: muted } },
          shapes: rMark.shapes,
          annotations: rMark.annotations,
        },
      };
    }

    return { savingsChart: sChart, spendingChart: spChart, shortfallChart: shChart, compareChart: cChart };
  }, [activeBands, sim, rec, selectedRule, compareMetric, dark, household.retire_age]);

  const comparisonRows = useMemo(() => {
    if (!sim) return [];
    const rows: {
      id: "recommended" | RuleId;
      name: string;
      color: string;
      savingLabel: string;
      stockLabel: string;
      summary: SimulateResponse["rules"]["steady"]["summary"];
    }[] = [];

    if (rec) {
      rows.push({
        id: "recommended",
        name: "Recommended plan",
        color: dark ? "#34D399" : "#059669",
        savingLabel: pctRound(rec.rule.saving_rate),
        stockLabel: formatGlide(rec.rule.glide_start),
        summary: rec.comparison.recommended.summary,
      });
    }

    const fixedStock: Record<RuleId, string> = {
      steady: "60% fixed",
      age: "(100 − age)%",
      cautious: "20% fixed",
      custom: `${Math.round(customRule.equity_share * 100)}% fixed`,
    };

    for (const id of RULE_ORDER) {
      const r = sim.rules[id];
      rows.push({
        id,
        name: r.name,
        color: BASE_RULE_META[id].color,
        savingLabel: id === "custom" ? pctRound(customRule.saving_rate) : "10%",
        stockLabel: fixedStock[id],
        summary: r.summary,
      });
    }
    return rows;
  }, [sim, rec, customRule, dark]);

  const bestInTable = useMemo(() => {
    if (comparisonRows.length === 0) return null;
    return {
      med: Math.max(...comparisonRows.map((r) => r.summary.median_wealth_at_retirement)),
      p5: Math.max(...comparisonRows.map((r) => r.summary.p5_wealth_at_retirement)),
      short: Math.min(...comparisonRows.map((r) => r.summary.share_paths_short)),
      ce: Math.max(...comparisonRows.map((r) => r.summary.draft_ce ?? -Infinity)),
    };
  }, [comparisonRows]);

  const p = rec?.this_year;
  const shownRule = chartSource === "recommended" ? "recommended" : selectedRule;
  const ruleChoices: { id: RuleId | "recommended"; name: string; text: string; color: string }[] = [
    {
      id: "recommended",
      name: "Recommended (our plan)",
      text: rec ? `Save ${pctRound(rec.rule.saving_rate)}, ${formatGlide(rec.rule.glide_start)} stocks` : "Computing…",
      color: dark ? "#34D399" : "#059669",
    },
    ...RULE_ORDER.map((id) => ({
      id,
      name: BASE_RULE_META[id].name,
      text: {
        steady: "Save 10%, 60% stocks",
        age: "Save 10%, (100 − age)% stocks",
        cautious: "Save 10%, 20% stocks",
        custom: `Save ${pctRound(customRule.saving_rate)}, ${pctRound(customRule.equity_share)} stocks, withdraw ${(customRule.withdrawal_rate * 100).toFixed(1)}%`,
      }[id],
      color: BASE_RULE_META[id].color,
    })),
  ];
  const needNow = needToday(household, p?.need_parts);
  const r = rec?.rule;
  const ret = rec?.retirement;
  const recSum = rec?.comparison.recommended.summary;
  const equityPct = p ? Math.round(p.equity_weight * 100) : 0;

  return (
    <main className="lp-grid">
      {/* ---------- Left: household inputs ---------- */}
      <aside className="lp-card lp-form" aria-label="Household inputs">
        <div className="lp-card-head lp-row-between">
          <div>
            <h2>Your household</h2>
            <p>Start from a Turkish example, then edit any figure.</p>
          </div>
          {!presetMatched && activePreset && (
            <button
              type="button"
              className="lp-link-btn"
              onClick={() => onSelectPreset(activePreset)}
            >
              Reset
            </button>
          )}
        </div>

        <div className="lp-tabs" role="group" aria-label="Example households">
          {examples.map((ex) => (
            <button
              key={ex.key}
              type="button"
              className="lp-tab"
              aria-pressed={presetKey === ex.key && presetMatched}
              onClick={() => onSelectPreset(ex)}
              title={ex.description}
            >
              {ex.name}
            </button>
          ))}
        </div>

        <fieldset className="lp-section">
          <legend>Career &amp; timeline</legend>
          <div className="lp-row3">
            <NumField label="Age" value={household.age} onChange={(v) => setField("age", v)} min={18} max={70} />
            <NumField
              label="Started work"
              value={household.service_start_age}
              onChange={(v) => setField("service_start_age", v)}
              min={16}
              max={70}
            />
            <NumField
              label="Retire at"
              value={household.retire_age}
              onChange={(v) => setField("retire_age", v)}
              min={40}
              max={80}
            />
          </div>
        </fieldset>

        <fieldset className="lp-section">
          <legend>Income &amp; savings (real TL)</legend>
          <div className="lp-row2">
            <NumField
              label="Your net pay"
              value={yearlyToMonthly(household.income)}
              onChange={(v) => setMonthlyPay("income", v)}
              suffix="k/mo"
            />
            <NumField
              label="Partner's net pay"
              value={yearlyToMonthly(household.partner_income)}
              onChange={(v) => setMonthlyPay("partner_income", v)}
              suffix="k/mo"
            />
          </div>
          <div className="lp-row2">
            <NumField
              label="Savings today"
              value={household.wealth}
              onChange={(v) => setField("wealth", v)}
              step={25}
              suffix="k TL"
            />
            <NumField
              label="Basics (no rent)"
              value={household.spending_need}
              onChange={(v) => setField("spending_need", v)}
              step={25}
              suffix="k/yr"
            />
          </div>
        </fieldset>

        <fieldset className="lp-section">
          <div className="lp-legend-row">
            <legend>Home &amp; car</legend>
            <InspectChip
              label="Formula"
              ariaLabel="Inspect how the spending need is calculated"
              onClick={() => onInspect("this_year_spend")}
            />
          </div>
          <span className="lp-label" id="lp-home-q">Do you rent or own your home?</span>
          <div className="lp-seg" role="group" aria-labelledby="lp-home-q">
            {(
              [
                ["rent", "I rent"],
                ["own", "I own it"],
                ["mortgage", "Home loan"],
              ] as [Household["housing"], string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={household.housing === id}
                onClick={() => onChangeHousehold({ ...household, housing: id })}
              >
                {label}
              </button>
            ))}
          </div>
          {household.housing === "rent" && (
            <NumField
              label="Monthly rent"
              value={yearlyToMonthly(household.rent)}
              onChange={(v) => setMonthlyPay("rent", v)}
              suffix="k/mo"
            />
          )}
          {household.housing === "mortgage" && (
            <div className="lp-row2">
              <NumField
                label="Loan payment"
                value={yearlyToMonthly(household.mortgage_payment)}
                onChange={(v) => setMonthlyPay("mortgage_payment", v)}
                suffix="k/mo"
              />
              <NumField
                label="Years left"
                value={household.mortgage_years}
                onChange={(v) => setField("mortgage_years", v)}
                max={40}
                suffix="yrs"
              />
            </div>
          )}
          {household.housing === "mortgage" &&
            (household.mortgage_payment <= 0 || household.mortgage_years <= 0) && (
              <p className="lp-need-sum">Fill in both boxes. Until then the loan is not counted.</p>
            )}
          <span className="lp-label" id="lp-car-q">Do you have a car?</span>
          <div className="lp-seg" role="group" aria-labelledby="lp-car-q">
            {([[true, "Yes"], [false, "No"]] as [boolean, string][]).map(([id, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={household.car === id}
                onClick={() => onChangeHousehold({ ...household, car: id })}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="lp-need-sum">
            Need this year: <b>{formatYearlyMoney(needNow.total)}</b>
            <br />
            {needNow.text}
          </p>
        </fieldset>

        <fieldset className="lp-section">
          <legend>Children</legend>
          <div className="lp-row2">
            <NumField
              label="Children"
              value={household.children}
              onChange={(v) => setField("children", v)}
              max={8}
            />
            <NumField
              label="Extra need / child"
              value={household.need_per_child}
              onChange={(v) => setField("need_per_child", v)}
              step={10}
              suffix="k/yr"
            />
          </div>
        </fieldset>

        <fieldset className="lp-section">
          <div className="lp-legend-row">
            <legend>Pay outlook until retirement</legend>
            <InspectChip
              label="Formula"
              ariaLabel="Inspect income and pension formulas"
              onClick={() => onInspect("income_pension")}
            />
          </div>
          <div className="lp-seg-grid" role="group" aria-label="Pay outlook">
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
        </fieldset>
      </aside>

      {/* ---------- Right: personalised plan & transparent results ---------- */}
      <section className="lp-results" aria-live="polite">
        {(error || recError) && <div className="lp-alert">{error ?? recError}</div>}

        {hasOverrides && (
          <div className="lp-override-banner">
            <span>
              <strong>Research Lab overrides active:</strong> results below reflect your custom model
              assumptions instead of baseline defaults.
            </span>
            <button type="button" className="lp-link-btn" onClick={() => onOpenResearch("sensitivity")}>
              Review overrides &rarr;
            </button>
          </div>
        )}

        {/* --- Hero Recommendation Card --- */}
        <div className={`lp-card lp-hero ${recLoading ? "is-loading" : ""}`}>
          <div className="lp-hero-top">
            <div>
              <span className="lp-kicker">
                Personalised plan · Age {household.age}
                {recLoading && " · updating…"}
              </span>
              {p && r ? (
                p.working ? (
                  <h1 className="lp-hero-title">
                    Save <em>{formatYearlyMoney(p.save)}</em> this year ({formatPerMonth(p.save)}/mo)
                    and spend {formatYearlyMoney(p.spend)}.
                  </h1>
                ) : (
                  <h1 className="lp-hero-title">
                    Withdraw <em>{formatYearlyMoney(-p.save)}</em> from savings and spend{" "}
                    {formatYearlyMoney(p.spend)} ({formatPerMonth(p.spend)}/mo).
                  </h1>
                )
              ) : (
                <h1 className="lp-hero-title">Computing personalised policy…</h1>
              )}
            </div>
            <InspectChip
              label="How was this chosen?"
              ariaLabel="Inspect how the recommended policy was chosen"
              onClick={() => onInspect("grid_search")}
            />
          </div>

          <p className="lp-hero-hint">
            Click any tile or metric below to inspect the exact equation, live numbers, source, and
            economic theory behind it.
          </p>

          {p && r && (
            <>
              <div className="lp-action-tiles">
                <button
                  type="button"
                  className="lp-tile lp-tile-btn"
                  onClick={() => onInspect("this_year_save")}
                >
                  <div className="lp-tile-top">
                    <span>{p.working ? "Save this year" : "Withdraw this year"}</span>
                    <span className="lp-tile-cue">Formula &rarr;</span>
                  </div>
                  <strong>{formatYearlyMoney(Math.abs(p.save))}</strong>
                  <small>
                    {p.working
                      ? `${formatPct(p.saving_rate_used)} of net pay · ${formatPerMonth(p.save)}/mo`
                      : `${pctRound(r.withdrawal_rate)} of savings + pension`}
                  </small>
                </button>

                <button
                  type="button"
                  className="lp-tile lp-tile-btn"
                  onClick={() => onInspect("this_year_spend")}
                >
                  <div className="lp-tile-top">
                    <span>Spend this year</span>
                    <span className="lp-tile-cue">Formula &rarr;</span>
                  </div>
                  <strong>{formatYearlyMoney(p.spend)}</strong>
                  <small>Need benchmark: {formatYearlyMoney(p.need)}/yr</small>
                </button>

                <button
                  type="button"
                  className="lp-tile lp-tile-btn lp-tile-risky"
                  onClick={() => onInspect("asset_split")}
                >
                  <div className="lp-tile-top">
                    <span>Stock fund (BIST 100)</span>
                    <span className="lp-tile-cue">Formula &rarr;</span>
                  </div>
                  <strong>{formatYearlyMoney(p.equity)}</strong>
                  <small>{equityPct}% of {formatYearlyMoney(p.savings_after)} investable</small>
                </button>

                <button
                  type="button"
                  className="lp-tile lp-tile-btn lp-tile-safe"
                  onClick={() => onInspect("asset_split")}
                >
                  <div className="lp-tile-top">
                    <span>Gov. bonds (DİBS)</span>
                    <span className="lp-tile-cue">Formula &rarr;</span>
                  </div>
                  <strong>{formatYearlyMoney(p.bonds)}</strong>
                  <small>{100 - equityPct}% risk-free real anchor</small>
                </button>
              </div>

              <div className="lp-alloc-bar-wrap">
                <div className="lp-alloc-bar" aria-label="Stocks versus government bonds split">
                  <div className="lp-alloc-eq" style={{ width: `${equityPct}%` }} />
                </div>
                <div className="lp-alloc-foot">
                  <span>
                    Glide path: <strong>{formatGlide(r.glide_start)}</strong> ({equityPct}% stocks
                    now &rarr; {Math.round(r.equity_at_retirement * 100)}% at age {household.retire_age})
                    {p.need_guard_binding && (
                      <span className="lp-inline-warn"> · Need protection guard active</span>
                    )}
                  </span>
                  <button
                    type="button"
                    className="lp-link-btn"
                    onClick={() => onInspect("asset_split")}
                  >
                    Why does stock share decline with age?
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* --- 4 Clickable Outcome KPIs --- */}
        <div className="lp-kpis">
          <button
            type="button"
            className="lp-card lp-kpi lp-kpi-btn"
            onClick={() => onInspect("wealth_projection")}
          >
            <div className="lp-tile-top">
              <span className="lp-kpi-label">Savings at {household.retire_age} (median)</span>
              <span className="lp-tile-cue">i</span>
            </div>
            <span className="lp-kpi-value">{ret ? formatMoney(ret.wealth_p50) : "—"}</span>
            <span className="lp-kpi-foot">
              Worst 5% future: {ret ? formatMoney(ret.wealth_p5) : "—"}
            </span>
          </button>

          <button
            type="button"
            className="lp-card lp-kpi lp-kpi-btn"
            onClick={() => onInspect("shortfall_risk")}
          >
            <div className="lp-tile-top">
              <span className="lp-kpi-label">Chance of falling short</span>
              <span className="lp-tile-cue">i</span>
            </div>
            <span className="lp-kpi-value">
              {recSum ? formatPct(recSum.share_paths_short) : "—"}
            </span>
            <span className="lp-kpi-foot">
              {recSum
                ? `95% CI: ${formatPct(recSum.share_paths_short_low)}–${formatPct(recSum.share_paths_short_high)}`
                : "Futures dipping below need"}
            </span>
          </button>

          <button
            type="button"
            className="lp-card lp-kpi lp-kpi-btn"
            onClick={() => onInspect("crra_score")}
          >
            <div className="lp-tile-top">
              <span className="lp-kpi-label">CRRA steady equivalent</span>
              <span className="lp-tile-cue">i</span>
            </div>
            <span className="lp-kpi-value">
              {recSum?.draft_ce !== undefined ? `${formatPerMonth(recSum.draft_ce)}/mo` : "—"}
            </span>
            <span className="lp-kpi-foot">
              Risk-adjusted lifetime utility ({recSum?.draft_ce ? formatYearlyMoney(recSum.draft_ce) : "—"}/yr)
            </span>
          </button>

          <button
            type="button"
            className="lp-card lp-kpi lp-kpi-btn"
            onClick={() => onInspect("income_pension")}
          >
            <div className="lp-tile-top">
              <span className="lp-kpi-label">Est. 5510 pension</span>
              <span className="lp-tile-cue">i</span>
            </div>
            <span className="lp-kpi-value">{formatPerMonth(estimatedPensionAtRetire)}/mo</span>
            <span className="lp-kpi-foot">
              {formatPct(pensionReplacement)} of career-avg pay ({serviceYears} service yrs)
            </span>
          </button>
        </div>

        {/* --- Interactive Chart Card --- */}
        <div className="lp-card lp-chart-card">
          <div className="lp-compare">
            <div>
              <h2>Compare with another rule</h2>
              <p>
                Pick a rule to see it on the chart below. The plan at the top of the page does not
                change.
              </p>
            </div>
            <div className="lp-rules lp-rules-row" role="group" aria-label="Rule shown on the chart">
              {ruleChoices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="lp-rule"
                  aria-pressed={c.id === shownRule}
                  onClick={() => showRule(c.id)}
                >
                  <span className="lp-dot" style={{ background: c.color }} />
                  <span>
                    <strong>{c.name}</strong>
                    <small>{c.text}</small>
                  </span>
                </button>
              ))}
            </div>
            {chartSource === "selected" && selectedRule === "custom" && (
              <div className="lp-sliders">
                {(
                  [
                    ["saving_rate", "Save of income", 0, 40, 1],
                    ["equity_share", "Stocks in savings", 0, 100, 5],
                    ["withdrawal_rate", "Withdraw after retiring", 2, 8, 0.5],
                  ] as [keyof CustomRuleParams, string, number, number, number][]
                ).map(([key, label, min, max, step]) => (
                  <label key={key} className="lp-slider">
                    <span>
                      {label}
                      <b>{(customRule[key] * 100).toFixed(step < 1 ? 1 : 0)}%</b>
                    </span>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={customRule[key] * 100}
                      onChange={(e) => setCustom(key, Number(e.target.value))}
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="lp-chart-toolbar">
            <div className="lp-pill-tabs" role="tablist" aria-label="Chart view">
              {(
                [
                  ["savings", "Savings bands"],
                  ["spending", "Spending & shortfall"],
                  ["compare", "Compare all rules"],
                ] as [ChartTab, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={chartTab === id}
                  className={chartTab === id ? "is-active" : ""}
                  onClick={() => setChartTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="lp-chart-actions">
              {chartTab === "compare" && (
                <div className="lp-mini-toggle" role="group" aria-label="Comparison metric">
                  {(
                    [
                      ["wealth", "Savings"],
                      ["spending", "Spending"],
                      ["shortfall", "Shortfall"],
                      ["allocation", "Stock %"],
                    ] as [CompareMetric, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={compareMetric === id}
                      onClick={() => setCompareMetric(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <InspectChip
                label="Formula"
                ariaLabel="Inspect chart calculation"
                onClick={() =>
                  onInspect(chartTab === "spending" ? "shortfall_risk" : "wealth_projection")
                }
              />
            </div>
          </div>

          {chartTab === "savings" && (
            <>
              <p className="lp-chart-sub">
                Simulated wealth from age {household.age} to {market.end_age} under{" "}
                <strong>{activeBands?.name ?? "…"}</strong> ({(sim?.n_paths ?? 1000).toLocaleString("en-US")}{" "}
                common random paths). Shaded bands show the middle 50% and 90% of futures.
                {loading && " Updating…"}
              </p>
              {savingsChart ? (
                <PlotlyChart
                  data={savingsChart.data}
                  layout={savingsChart.layout}
                  ariaLabel="Projected savings percentile bands by age"
                />
              ) : (
                <div className="lp-skeleton" />
              )}
            </>
          )}

          {chartTab === "spending" && (
            <>
              <p className="lp-chart-sub">
                Left: median yearly spending vs. household need (higher during child-rearing years).
                Right: share of simulated futures falling below need at each age.
              </p>
              {spendingChart && shortfallChart ? (
                <div className="lp-dual-charts">
                  <PlotlyChart
                    data={spendingChart.data}
                    layout={spendingChart.layout}
                    ariaLabel="Median spending versus need"
                  />
                  <PlotlyChart
                    data={shortfallChart.data}
                    layout={shortfallChart.layout}
                    ariaLabel="Shortfall share by age"
                  />
                </div>
              ) : (
                <div className="lp-skeleton" />
              )}
            </>
          )}

          {chartTab === "compare" && (
            <>
              <p className="lp-chart-sub">
                Every rule runs on the exact same random market &amp; pay scenarios (common random
                numbers) so differences come purely from the saving &amp; allocation strategy.
              </p>
              {compareChart ? (
                <PlotlyChart
                  data={compareChart.data}
                  layout={compareChart.layout}
                  ariaLabel="Comparison across all saving rules"
                />
              ) : (
                <div className="lp-skeleton" />
              )}
            </>
          )}
        </div>

        {/* --- Strategy Comparison Table --- */}
        <div className="lp-card lp-table-card">
          <div className="lp-card-head lp-row-between">
            <div>
              <h2>Recommended vs. fixed benchmark rules</h2>
              <p>Click a benchmark row to inspect it on the charts above. Green marks the best column value.</p>
            </div>
            <InspectChip
              label="Why CRRA?"
              ariaLabel="Inspect CRRA certainty-equivalent metric"
              onClick={() => onInspect("crra_score")}
            />
          </div>
          <div className="lp-table-wrap">
            <table className="lp-table">
              <thead>
                <tr>
                  <th>Strategy</th>
                  <th>Saves</th>
                  <th>Stocks</th>
                  <th>Median at {household.retire_age}</th>
                  <th>Worst 5%</th>
                  <th>Falls short</th>
                  <th>CRRA equiv./yr</th>
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row) => {
                  const isRec = row.id === "recommended";
                  const isActive =
                    (isRec && chartSource === "recommended") ||
                    (!isRec && chartSource === "selected" && selectedRule === row.id);
                  const sum = row.summary;
                  return (
                    <tr
                      key={row.id}
                      className={isActive ? "is-active" : undefined}
                      onClick={() => {
                        if (isRec) {
                          setChartSource("recommended");
                        } else {
                          onChangeRule(row.id as RuleId);
                          setChartSource("selected");
                        }
                      }}
                    >
                      <td>
                        <span className="lp-dot" style={{ background: row.color }} />
                        {row.name}
                      </td>
                      <td>{row.savingLabel}</td>
                      <td className="lp-muted-cell">{row.stockLabel}</td>
                      <td className={bestInTable && Math.abs(sum.median_wealth_at_retirement - bestInTable.med) < 1e-6 ? "is-best" : ""}>
                        {formatMoney(sum.median_wealth_at_retirement)}
                      </td>
                      <td className={bestInTable && Math.abs(sum.p5_wealth_at_retirement - bestInTable.p5) < 1e-6 ? "is-best" : ""}>
                        {formatMoney(sum.p5_wealth_at_retirement)}
                      </td>
                      <td className={bestInTable && Math.abs(sum.share_paths_short - bestInTable.short) < 1e-6 ? "is-best" : ""}>
                        {formatPct(sum.share_paths_short)}
                      </td>
                      <td className={bestInTable && sum.draft_ce !== undefined && Math.abs(sum.draft_ce - bestInTable.ce) < 1e-6 ? "is-best" : ""}>
                        {sum.draft_ce !== undefined ? formatYearlyMoney(sum.draft_ce) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* --- Bridge to Research Lab --- */}
        <div className="lp-research-cta">
          <div>
            <strong>Want to audit every formula, source, and assumption under the hood?</strong>
            <p>
              Open the Research &amp; Model Lab for the Merton (1969) &amp; CGM (2005) theoretical
              mapping, live equations, 35-rule policy search heatmap, sensitivity sliders, and a
              hand-verifiable year-by-year ledger.
            </p>
          </div>
          <button
            type="button"
            className="lp-primary-btn"
            onClick={() => onOpenResearch("theory")}
          >
            Open Research &amp; Model Lab &rarr;
          </button>
        </div>

        <p className="lp-footnote">
          Educational simulation model (real Nov 2026 TL), not personal financial advice. Synthetic
          households with sourced pay &amp; TÜİK benchmarks; all assumptions are documented in the
          Research &amp; Model Lab.
        </p>
      </section>
    </main>
  );
}
