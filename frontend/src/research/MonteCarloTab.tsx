import { useMemo, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { FormulaId, StandardFormula } from "../components/MathFormula";
import { PlotlyChart } from "../components/PlotlyChart";
import { formatGlide, formatMoney, formatPct, formatYearlyMoney } from "../format";
import { formatSavingSchedule } from "../lib/wizardProfile";
import {
  HistogramData,
  Household,
  MarketParams,
  MonteCarloResponse,
  PayScenarioParams,
  RecommendResponse,
  ScoreConfigParams,
  StochasticPathRow,
} from "../types";

interface MonteCarloTabProps {
  dark: boolean;
  household: Household;
  presetName: string;
  market: MarketParams;
  payActive: PayScenarioParams;
  scoreCfg: ScoreConfigParams;
  seed: number;
  nPaths: number;
  maxShortShare: number;
  hasOverrides: boolean;
  rec: RecommendResponse | null;
  baselineRec: RecommendResponse | null;
  mc: MonteCarloResponse | null;
  mcLoading: boolean;
  selectedPath: number | null;
  onSelectPath: (pathIdx: number) => void;
}

type McChartMode = "spaghetti" | "fan" | "income";
type PipelineStage = "shocks" | "policy" | "crra" | "fresh";

function buildHistChart(
  hist: HistogramData,
  opts: {
    dark: boolean;
    color: string;
    xFormatter: (edge: number) => number;
    xSuffix: string;
    hoverUnit: string;
    refLines?: { value: number; label: string; color: string; dash?: "solid" | "dash" | "dot" }[];
  }
): { data: PlotlyTrace[]; layout: PlotlyLayout } {
  const { dark, color, xFormatter, xSuffix, hoverUnit, refLines = [] } = opts;
  const ink = dark ? "#F1F5F9" : "#0F172A";
  const muted = dark ? "#94A3B8" : "#64748B";
  const grid = dark ? "#1E293B" : "#EDF0F5";
  const hoverBg = dark ? "#11151D" : "#FFFFFF";
  const hoverBorder = dark ? "#232B3A" : "#DCE2EC";

  const centers = hist.counts.map((_, i) =>
    xFormatter((hist.edges[i] + hist.edges[i + 1]) / 2)
  );
  const shapes = refLines.map((rl) => ({
    type: "line",
    xref: "x",
    yref: "paper",
    x0: xFormatter(rl.value),
    x1: xFormatter(rl.value),
    y0: 0,
    y1: 1,
    line: { color: rl.color, width: 1.6, dash: rl.dash ?? "dash" },
  }));

  return {
    data: [
      {
        type: "bar",
        x: centers,
        y: hist.counts,
        marker: { color, opacity: 0.82 },
        hovertemplate: `%{x:.2f}${hoverUnit}: %{y} draws<extra></extra>`,
      },
    ],
    layout: {
      height: 185,
      margin: { l: 38, r: 10, t: 10, b: 32 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "Inter, system-ui, sans-serif", color: ink, size: 11 },
      hovermode: "x",
      hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 11 } },
      showlegend: false,
      bargap: 0.06,
      xaxis: {
        ticksuffix: xSuffix,
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted, size: 10 },
      },
      yaxis: {
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted, size: 10 },
      },
      shapes,
    },
  };
}

export function MonteCarloTab({
  dark,
  household,
  presetName,
  market,
  payActive,
  scoreCfg,
  seed,
  nPaths,
  maxShortShare,
  hasOverrides,
  rec,
  baselineRec,
  mc,
  mcLoading,
  selectedPath,
  onSelectPath,
}: MonteCarloTabProps) {
  const [chartMode, setChartMode] = useState<McChartMode>("spaghetti");
  const [activeStage, setActiveStage] = useState<PipelineStage | null>(null);
  const [ledgerSource, setLedgerSource] = useState<"stochastic" | "deterministic">("stochastic");
  const [showAllRows, setShowAllRows] = useState(false);
  const [selectedRowAge, setSelectedRowAge] = useState<number | null>(null);
  const [pathDraft, setPathDraft] = useState<string>("");

  const r = rec?.rule;
  const ret = rec?.retirement;
  const totalPay = household.income + household.partner_income;
  const effectivePathIdx =
    selectedPath ?? mc?.selected_path.path_idx ?? mc?.sample_paths.highlights.median_idx ?? 0;

  // Main Hero Chart: Spaghetti | Percentile Fan | Income & 5510
  const heroChart = useMemo(() => {
    const ink = dark ? "#F1F5F9" : "#0F172A";
    const muted = dark ? "#94A3B8" : "#64748B";
    const grid = dark ? "#1E293B" : "#EDF0F5";
    const accent = dark ? "#34D399" : "#059669";
    const outer = dark ? "rgba(52,211,153,0.11)" : "rgba(5,150,105,0.09)";
    const inner = dark ? "rgba(52,211,153,0.26)" : "rgba(5,150,105,0.21)";
    const blue = dark ? "#60A5FA" : "#2563EB";
    const blueFill = dark ? "rgba(96,165,250,0.16)" : "rgba(37,99,235,0.11)";
    const red = dark ? "#F87171" : "#DC2626";
    const amber = dark ? "#FBBF24" : "#D97706";
    const sampleStroke = dark ? "rgba(148,163,184,0.22)" : "rgba(100,116,139,0.20)";
    const hoverBg = dark ? "#11151D" : "#FFFFFF";
    const hoverBorder = dark ? "#232B3A" : "#DCE2EC";
    const font = { family: "Inter, system-ui, sans-serif", color: ink, size: 12 };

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
                line: { color: muted, width: 1.1, dash: "dot" },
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

    const baseLayout = (yTick: string): PlotlyLayout => ({
      height: 360,
      margin: { l: 58, r: 16, t: 18, b: 64 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font,
      hovermode: chartMode === "spaghetti" ? "closest" : "x unified",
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
        rangemode: "tozero",
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
      },
    });

    if (chartMode === "spaghetti" && mc?.sample_paths) {
      const ages = mc.sample_paths.ages;
      const toM = (arr: number[]) => arr.map((v) => v / 1000);
      const traces: PlotlyTrace[] = [];
      let shownSampleLegend = false;

      // Render thin sample trajectories first
      for (const sp of mc.sample_paths.paths) {
        if (sp.tag !== "sample") continue;
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Sample simulated paths",
          showlegend: !shownSampleLegend,
          x: ages,
          y: toM(sp.wealth),
          line: { color: sampleStroke, width: 1.1 },
          hovertemplate: `Path #${sp.path_idx} · Age %{x}: %{y:,.2f}M TL<extra></extra>`,
        });
        shownSampleLegend = true;
      }

      // Highlighted p5, median, p95 real paths on top
      const tagStyle: Record<"p5" | "median" | "p95", { name: string; color: string; width: number }> = {
        p5: { name: `p5 Tough Path (#${mc.sample_paths.highlights.p5_idx})`, color: red, width: 2.5 },
        median: { name: `Median Path (#${mc.sample_paths.highlights.median_idx})`, color: accent, width: 3 },
        p95: { name: `p95 Strong Path (#${mc.sample_paths.highlights.p95_idx})`, color: blue, width: 2.3 },
      };

      for (const tag of ["p95", "p5", "median"] as const) {
        const sp = mc.sample_paths.paths.find((p) => p.tag === tag);
        if (!sp) continue;
        const st = tagStyle[tag];
        traces.push({
          type: "scatter",
          mode: "lines",
          name: st.name,
          x: ages,
          y: toM(sp.wealth),
          line: { color: st.color, width: st.width },
          hovertemplate: `<b>${st.name}</b><br>Age %{x}: %{y:,.2f}M TL<extra></extra>`,
        });
      }

      // If the user inspects a custom stochastic path not among p5/median/p95, highlight it in amber!
      if (
        mc.selected_path.rows.length > 0 &&
        mc.selected_path.path_idx !== mc.sample_paths.highlights.p5_idx &&
        mc.selected_path.path_idx !== mc.sample_paths.highlights.median_idx &&
        mc.selected_path.path_idx !== mc.sample_paths.highlights.p95_idx
      ) {
        const customWealth = [
          mc.selected_path.rows[0].start,
          ...mc.selected_path.rows.map((row) => row.end),
        ];
        traces.push({
          type: "scatter",
          mode: "lines",
          name: `Inspected Path #${mc.selected_path.path_idx}`,
          x: ages.slice(0, customWealth.length),
          y: toM(customWealth),
          line: { color: amber, width: 2.6, dash: "dash" },
          hovertemplate: `<b>Path #${mc.selected_path.path_idx}</b><br>Age %{x}: %{y:,.2f}M TL<extra></extra>`,
        });
      }

      const mark = retireMarker(ages[0], ages[ages.length - 1], `Retire at ${household.retire_age}`);
      return { data: traces, layout: { ...baseLayout("M TL"), ...mark } };
    }

    const rb = rec?.bands;
    if (!rb) return null;

    if (chartMode === "fan") {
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
        { type: "scatter", mode: "lines", name: "Median pay / 5510", x: ages, y: rb.income_p50, line: { color: blue, width: 2.5 }, hovertemplate: "<b>Income: %{y:,.0f}k TL</b><extra></extra>" },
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

    return null;
  }, [mc, rec, baselineRec, chartMode, dark, hasOverrides, household.retire_age, payActive.path]);

  // 3 compact distribution histograms
  const histCharts = useMemo(() => {
    if (!mc?.histograms) return null;
    const accent = dark ? "#34D399" : "#059669";
    const blue = dark ? "#60A5FA" : "#2563EB";
    const violet = dark ? "#A78BFA" : "#7C3AED";
    const red = dark ? "#F87171" : "#DC2626";
    const muted = dark ? "#94A3B8" : "#64748B";

    const eq = mc.histograms.equity_returns;
    const sh = mc.histograms.income_shocks;
    const rw = mc.histograms.retirement_wealth;

    return {
      eqChart: buildHistChart(eq, {
        dark,
        color: blue,
        xFormatter: (e) => e * 100,
        xSuffix: "%",
        hoverUnit: "%",
        refLines: [
          { value: 0, label: "0%", color: muted, dash: "dot" },
          { value: eq.mean, label: `μ ${(eq.mean * 100).toFixed(1)}%`, color: accent },
        ],
      }),
      shChart: buildHistChart(sh, {
        dark,
        color: violet,
        xFormatter: (e) => e,
        xSuffix: "×",
        hoverUnit: "×",
        refLines: [{ value: 1.0, label: "1.0×", color: muted, dash: "dot" }],
      }),
      rwChart: buildHistChart(rw, {
        dark,
        color: accent,
        xFormatter: (e) => e / 1000,
        xSuffix: "M",
        hoverUnit: "M TL",
        refLines: [
          ...(rw.p5 !== undefined ? [{ value: rw.p5, label: `p5 ${formatMoney(rw.p5)}`, color: red }] : []),
          ...(rw.p50 !== undefined ? [{ value: rw.p50, label: `p50 ${formatMoney(rw.p50)}`, color: dark ? "#F1F5F9" : "#0F172A" }] : []),
        ],
      }),
    };
  }, [mc, dark]);

  // Unified row list for either Stochastic Path # or Deterministic Expected-Return Ledger
  const allPathRows: StochasticPathRow[] = useMemo(() => {
    if (ledgerSource === "stochastic" && mc?.selected_path.rows.length) {
      return mc.selected_path.rows;
    }
    return (rec?.deterministic_trace ?? []).map((row) => ({
      age: row.age,
      working: row.working,
      start: row.wealth_start,
      income: row.income,
      income_shock: 1.0,
      need: row.need,
      spend: row.consumption,
      saving_rate_used:
        row.working && row.income > 1e-6 ? Math.max(0, (row.income - row.consumption) / row.income) : 0,
      invested: row.invested,
      stock_share: row.equity_weight,
      bond_share: 1 - row.equity_weight,
      stock_return: market.equity_mean,
      bond_return: market.safe_return,
      portfolio_return: row.portfolio_return,
      end: row.wealth_end,
      shortfall: row.shortfall,
    }));
  }, [ledgerSource, mc, rec, market.equity_mean, market.safe_return]);

  const visibleRows = useMemo(() => {
    if (showAllRows || allPathRows.length <= 14) return allPathRows;
    const retIdx = allPathRows.findIndex((row) => !row.working);
    return allPathRows.filter((row, idx) => {
      if (idx < 5) return true;
      if (idx >= allPathRows.length - 2) return true;
      if (retIdx >= 0 && Math.abs(idx - retIdx) <= 2) return true;
      if (row.shortfall) return true;
      return false;
    });
  }, [allPathRows, showAllRows]);

  const inspectedRow = useMemo(() => {
    if (allPathRows.length === 0) return null;
    if (selectedRowAge !== null) {
      const hit = allPathRows.find((r) => r.age === selectedRowAge);
      if (hit) return hit;
    }
    return allPathRows.find((r) => r.age === household.retire_age) ?? allPathRows[0];
  }, [allPathRows, selectedRowAge, household.retire_age]);

  const stageMeta: Record<PipelineStage, { formula: FormulaId; facts: [string, string][] }> = {
    shocks: {
      formula: "returns",
      facts: [
        ["Simulated draws", `${nPaths.toLocaleString("en-US")} paths × ${allPathRows.length || 56} yrs`],
        ["BIST 100 (real)", `${formatPct(market.equity_mean)} mean · ${formatPct(market.equity_vol)} vol`],
        ["Pay shock σ_Y", `${(payActive.shock_vol * 100).toFixed(1)}% · DİBS ${formatPct(market.safe_return)}`],
      ],
    },
    policy: {
      formula: "policy",
      facts: [
        ["Candidates evaluated", `${rec?.search.n_candidates ?? 35} rules (CRN seed ${rec?.search.search_seed ?? seed})`],
        ["Winning rule", r ? `${formatSavingSchedule(r.saving_kind, r.saving_params, r.saving_rate)} · ${formatGlide(r.glide_start)}` : "—"],
        ["Pay Y₀", `${formatYearlyMoney(totalPay)}/yr`],
      ],
    },
    crra: {
      formula: "crra",
      facts: [
        ["Preferences", `γ=${scoreCfg.gamma.toFixed(1)}, β=${scoreCfg.beta.toFixed(2)}, λ=${scoreCfg.bequest_weight.toFixed(1)}`],
        ["Feasible rules", `${rec?.search.n_feasible ?? 0} / ${rec?.search.n_candidates ?? 35} (≤ ${formatPct(maxShortShare)} short)`],
        ["Fresh CRRA CE", rec?.comparison.recommended.summary.draft_ce ? `${formatYearlyMoney(rec.comparison.recommended.summary.draft_ce)}/yr` : "—"],
      ],
    },
    fresh: {
      formula: "grid",
      facts: [
        ["Search → Fresh seed", `${rec?.search.search_seed ?? seed} → ${rec?.search.fresh_seed ?? seed + 1000003}`],
        [`Median at ${household.retire_age}`, ret ? formatMoney(ret.wealth_p50) : "—"],
        ["Worst 5% tail", ret ? formatMoney(ret.wealth_p5) : "—"],
      ],
    },
  };

  function submitCustomPath(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(pathDraft);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(Math.max(0, Math.round(parsed)), Math.max(0, nPaths - 1));
    setLedgerSource("stochastic");
    onSelectPath(clamped);
    setPathDraft(String(clamped));
  }

  return (
    <div className="rw-body rw-stack">
      {/* ==================== 1. INTERACTIVE 4-STAGE MONTE CARLO PIPELINE ==================== */}
      <div className="rw-flow-section rw-flow-top">
        <div className="rw-flow-head">
          <span className="rw-eyebrow">Monte Carlo simulation pipeline &mdash; click any stage to inspect its equation</span>
          <div className="rw-mc-meta-right">
            {mc && (
              <span className={`rw-source-chip ${mc.source === "backend" ? "is-live" : ""}`}>
                {mc.source === "backend"
                  ? "Live Python /monte-carlo"
                  : "Python /explain + seeded MC preview"}
              </span>
            )}
            {activeStage && (
              <button type="button" className="lp-link-btn" onClick={() => setActiveStage(null)}>
                Close
              </button>
            )}
          </div>
        </div>

        <div className="rw-steps">
          {(
            [
              ["shocks", "1. Draw Shocks", `${nPaths.toLocaleString("en-US")} futures · seed ${seed}`],
              ["policy", "2. Test Rules", `${rec?.search.n_candidates ?? 35} candidate policies`],
              ["crra", "3. Filter & CRRA", `${rec?.search.n_feasible ?? 0} feasible · γ=${scoreCfg.gamma.toFixed(1)}`],
              ["fresh", "4. Fresh Check", `seed ${rec?.search.fresh_seed ?? seed + 1000003}`],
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

      {/* ==================== 2. SPAGHETTI PLOT / FAN / INCOME HERO CHART ==================== */}
      <div className="rw-chart-section">
        <div className="rw-chart-top">
          <div className="lp-mini-toggle" role="group" aria-label="Simulation chart focus">
            <button
              type="button"
              aria-pressed={chartMode === "spaghetti"}
              onClick={() => setChartMode("spaghetti")}
            >
              Individual Paths
            </button>
            <button
              type="button"
              aria-pressed={chartMode === "fan"}
              onClick={() => setChartMode("fan")}
            >
              Percentile Fan
            </button>
            <button
              type="button"
              aria-pressed={chartMode === "income"}
              onClick={() => setChartMode("income")}
            >
              Income &amp; 5510
            </button>
          </div>
          <span className="rw-chart-meta">
            {presetName} &middot;{" "}
            {chartMode === "spaghetti"
              ? `${mc?.sample_paths.paths.length ?? 25} real trajectories from ${nPaths.toLocaleString("en-US")} fresh futures`
              : hasOverrides
                ? "Dashed line = baseline defaults"
                : `${nPaths.toLocaleString("en-US")} unseen futures`}
          </span>
        </div>

        {heroChart ? (
          <PlotlyChart
            data={heroChart.data}
            layout={heroChart.layout}
            ariaLabel={`Monte Carlo ${chartMode} chart`}
          />
        ) : (
          <div className="lp-skeleton" />
        )}
      </div>

      {/* ==================== 3. THREE DISTRIBUTION HISTOGRAMS ==================== */}
      {histCharts && mc && (
        <div className="rw-subsec">
          <span className="rw-eyebrow">Simulated distributions (inputs &amp; age-{household.retire_age} wealth outcome)</span>
          <div className="rw-hist-grid">
            <div className="rw-hist-card">
              <div className="rw-hist-head">
                <strong>BIST 100 Real Annual Returns</strong>
                <span>
                  μ {(mc.histograms.equity_returns.mean * 100).toFixed(1)}% · σ{" "}
                  {((mc.histograms.equity_returns.std ?? market.equity_vol) * 100).toFixed(0)}%
                </span>
              </div>
              <PlotlyChart
                data={histCharts.eqChart.data}
                layout={histCharts.eqChart.layout}
                ariaLabel="BIST 100 return histogram"
              />
            </div>

            <div className="rw-hist-card">
              <div className="rw-hist-head">
                <strong>Pay Shock Multipliers</strong>
                <span>
                  σ<sub>Y</sub> = {(payActive.shock_vol * 100).toFixed(1)}%
                </span>
              </div>
              <PlotlyChart
                data={histCharts.shChart.data}
                layout={histCharts.shChart.layout}
                ariaLabel="Pay shock multiplier histogram"
              />
            </div>

            <div className="rw-hist-card">
              <div className="rw-hist-head">
                <strong>Wealth at Retirement (Age {household.retire_age})</strong>
                <span>
                  p5 {formatMoney(mc.histograms.retirement_wealth.p5 ?? 0)} · p50{" "}
                  {formatMoney(mc.histograms.retirement_wealth.p50 ?? 0)}
                </span>
              </div>
              <PlotlyChart
                data={histCharts.rwChart.data}
                layout={histCharts.rwChart.layout}
                ariaLabel="Retirement wealth histogram"
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== 4. SINGLE REAL STOCHASTIC FUTURE INSPECTOR ==================== */}
      <div className="rw-subsec">
        <div className="rw-path-toolbar">
          <div className="rw-path-picks">
            <span className="rw-eyebrow">Single future audit</span>
            {mc && (
              <div className="rw-highlight-btns" role="group" aria-label="Jump to key stochastic paths">
                {(
                  [
                    ["min_idx", "Min"],
                    ["p5_idx", "p5 Tough"],
                    ["median_idx", "Median"],
                    ["p95_idx", "p95 Strong"],
                    ["max_idx", "Max"],
                  ] as const
                ).map(([key, label]) => {
                  const idx = mc.sample_paths.highlights[key];
                  const isActive = ledgerSource === "stochastic" && effectivePathIdx === idx;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`rw-chip ${isActive ? "is-active" : ""}`}
                      onClick={() => {
                        setLedgerSource("stochastic");
                        onSelectPath(idx);
                      }}
                    >
                      {label} <small>#{idx}</small>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rw-path-controls">
            <form className="rw-path-form" onSubmit={submitCustomPath}>
              <label htmlFor="mc-path-input">Path #</label>
              <input
                id="mc-path-input"
                type="number"
                min={0}
                max={Math.max(0, nPaths - 1)}
                placeholder={String(effectivePathIdx)}
                value={pathDraft}
                onChange={(e) => setPathDraft(e.target.value)}
              />
              <button type="submit" className="rw-chip">
                Go
              </button>
            </form>

            <div className="lp-mini-toggle" role="group" aria-label="Ledger path type">
              <button
                type="button"
                aria-pressed={ledgerSource === "stochastic"}
                onClick={() => setLedgerSource("stochastic")}
              >
                Real Path #{effectivePathIdx}
              </button>
              <button
                type="button"
                aria-pressed={ledgerSource === "deterministic"}
                onClick={() => setLedgerSource("deterministic")}
              >
                Zero-Shock Mean
              </button>
            </div>
          </div>
        </div>

        {/* One-line exact arithmetic proof for clicked row */}
        <div className={`rw-bar-meta ${mcLoading ? "is-loading" : ""}`}>
          {inspectedRow ? (
            <div className="rw-proof-line">
              <strong>
                Age {inspectedRow.age}
                {ledgerSource === "stochastic" ? ` (Path #${effectivePathIdx})` : " (Expected mean)"}:
              </strong>{" "}
              <code>
                ({formatYearlyMoney(inspectedRow.start)} + {formatYearlyMoney(inspectedRow.income)}{" "}
                &minus; {formatYearlyMoney(inspectedRow.spend)}) &times; (1 +{" "}
                {(inspectedRow.portfolio_return * 100).toFixed(2)}%) ={" "}
                <strong>{formatYearlyMoney(inspectedRow.end)}</strong>
              </code>
            </div>
          ) : (
            <span className="rw-eyebrow">Click any row to check the budget equation</span>
          )}

          <div className="lp-mini-toggle" role="group" aria-label="Visible ledger rows">
            <button
              type="button"
              aria-pressed={!showAllRows}
              onClick={() => setShowAllRows(false)}
            >
              Milestones
            </button>
            <button
              type="button"
              aria-pressed={showAllRows}
              onClick={() => setShowAllRows(true)}
            >
              All {allPathRows.length} yrs
            </button>
          </div>
        </div>

        <div className="lp-table-wrap">
          <table className="lp-table">
            <thead>
              <tr>
                <th>Age</th>
                <th>Open W<sub>t</sub></th>
                <th>Income Y<sub>t</sub></th>
                <th>Need N<sub>t</sub></th>
                <th>Spend C<sub>t</sub></th>
                <th>Save %</th>
                <th>Stock / Bond</th>
                <th>BIST R<sub>eq</sub></th>
                <th>Port R<sub>p</sub></th>
                <th>Close W<sub>t+1</sub></th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const eqPct = Math.round(row.stock_share * 100);
                const savePct = row.saving_rate_used ?? (row.working && row.income > 0 ? Math.max(0, (row.income - row.spend) / row.income) : 0);
                return (
                  <tr
                    key={row.age}
                    className={`${inspectedRow?.age === row.age ? "is-active" : ""} ${row.age === household.retire_age ? "rs-retire-row" : ""} ${row.shortfall ? "rs-short-row" : ""}`}
                    onClick={() => setSelectedRowAge(row.age)}
                  >
                    <td>
                      <strong>{row.age}</strong>
                      {!row.working && <span className="rw-phase-dot"> R</span>}
                    </td>
                    <td>{formatYearlyMoney(row.start)}</td>
                    <td>
                      {formatYearlyMoney(row.income)}
                      {ledgerSource === "stochastic" && row.working && row.income_shock !== undefined && (
                        <small className="rw-shock-sub">
                          {" "}
                          ({row.income_shock >= 1 ? "+" : ""}
                          {((row.income_shock - 1) * 100).toFixed(1)}%)
                        </small>
                      )}
                    </td>
                    <td className="lp-muted-cell">{formatYearlyMoney(row.need)}</td>
                    <td>{formatYearlyMoney(row.spend)}</td>
                    <td>{row.working ? `${Math.round(savePct * 100)}%` : "—"}</td>
                    <td className="rs-mono-cell">
                      {eqPct}% / {100 - eqPct}%
                    </td>
                    <td className={row.stock_return < 0 ? "rw-neg" : "rw-pos"}>
                      {row.stock_return >= 0 ? "+" : ""}
                      {(row.stock_return * 100).toFixed(1)}%
                    </td>
                    <td>
                      {row.portfolio_return >= 0 ? "+" : ""}
                      {(row.portfolio_return * 100).toFixed(1)}%
                    </td>
                    <td>
                      <strong>{formatYearlyMoney(row.end)}</strong>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
