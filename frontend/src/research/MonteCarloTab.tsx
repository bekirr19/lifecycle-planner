import { useMemo, useState } from "react";
import { PlotlyClickPoint, PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { PlotlyChart } from "../components/PlotlyChart";
import { formatMoney, formatYearlyMoney } from "../format";
import {
  HistogramData,
  Household,
  MarketParams,
  MonteCarloResponse,
  PayScenarioParams,
  RecommendResponse,
} from "../types";

interface MonteCarloTabProps {
  dark: boolean;
  household: Household;
  presetName: string;
  market: MarketParams;
  payActive: PayScenarioParams;
  nPaths: number;
  hasOverrides: boolean;
  rec: RecommendResponse | null;
  baselineRec: RecommendResponse | null;
  mc: MonteCarloResponse | null;
  onInspectPath: (pathIdx: number, age?: number | null) => void;
}

type McChartMode = "spaghetti" | "fan" | "income";

function buildHistChart(
  hist: HistogramData,
  opts: {
    dark: boolean;
    color: string;
    xFormatter: (edge: number) => number;
    xSuffix: string;
    hoverUnit: string;
    refLines?: { value: number; color: string; dash?: "solid" | "dash" | "dot" }[];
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
      shapes: refLines.map((rl) => ({
        type: "line",
        xref: "x",
        yref: "paper",
        x0: xFormatter(rl.value),
        x1: xFormatter(rl.value),
        y0: 0,
        y1: 1,
        line: { color: rl.color, width: 1.6, dash: rl.dash ?? "dash" },
      })),
    },
  };
}

export function MonteCarloTab({
  dark,
  household,
  presetName,
  market,
  payActive,
  nPaths,
  hasOverrides,
  rec,
  baselineRec,
  mc,
  onInspectPath,
}: MonteCarloTabProps) {
  const [chartMode, setChartMode] = useState<McChartMode>("spaghetti");
  const [pathDraft, setPathDraft] = useState("");
  const [showDetLedger, setShowDetLedger] = useState(false);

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
    const sampleStroke = dark ? "rgba(148,163,184,0.24)" : "rgba(100,116,139,0.22)";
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
      margin: { l: 58, r: 16, t: 36, b: 48 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font,
      hovermode: chartMode === "spaghetti" ? "closest" : "x unified",
      ...(chartMode === "spaghetti" ? { hoverdistance: 28 } : {}),
      hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: 1.03, xanchor: "left", yanchor: "bottom", font: { size: 11.5 } },
      xaxis: {
        title: { text: "Age", font: { size: 11.5, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
      },
      yaxis: {
        ticksuffix: yTick,
        automargin: true,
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

      for (const sp of mc.sample_paths.paths) {
        if (sp.tag !== "sample") continue;
        traces.push({
          type: "scatter",
          mode: "lines",
          name: "Sample real paths",
          meta: { pathIdx: sp.path_idx },
          showlegend: !shownSampleLegend,
          x: ages,
          y: toM(sp.wealth),
          line: { color: sampleStroke, width: 1.25 },
          hovertemplate: `Path #${sp.path_idx} · Age %{x}: %{y:,.2f}M TL<br><i>Click to inspect</i><extra></extra>`,
        });
        shownSampleLegend = true;
      }

      const tagStyle: Record<"p5" | "median" | "p95", { name: string; color: string; width: number }> = {
        p5: { name: `p5 Tough (#${mc.sample_paths.highlights.p5_idx})`, color: red, width: 2.5 },
        median: { name: `Median (#${mc.sample_paths.highlights.median_idx})`, color: accent, width: 3 },
        p95: { name: `p95 Strong (#${mc.sample_paths.highlights.p95_idx})`, color: blue, width: 2.3 },
      };

      for (const tag of ["p95", "p5", "median"] as const) {
        const sp = mc.sample_paths.paths.find((p) => p.tag === tag);
        if (!sp) continue;
        const st = tagStyle[tag];
        traces.push({
          type: "scatter",
          mode: "lines",
          name: st.name,
          meta: { pathIdx: sp.path_idx },
          x: ages,
          y: toM(sp.wealth),
          line: { color: st.color, width: st.width },
          hovertemplate: `<b>${st.name}</b><br>Age %{x}: %{y:,.2f}M TL<br><i>Click to inspect</i><extra></extra>`,
        });
      }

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
          name: `Inspected (#${mc.selected_path.path_idx})`,
          meta: { pathIdx: mc.selected_path.path_idx },
          x: ages.slice(0, customWealth.length),
          y: toM(customWealth),
          line: { color: amber, width: 2.6, dash: "dash" },
          hovertemplate: `<b>Path #${mc.selected_path.path_idx}</b><br>Age %{x}: %{y:,.2f}M TL<br><i>Click to inspect</i><extra></extra>`,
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
      const mark = retireMarker(ages[0], ages[ages.length - 1], `5510 Pension (${household.retire_age})`);
      return { data: traces, layout: { ...baseLayout("k TL"), ...mark } };
    }

    return null;
  }, [mc, rec, baselineRec, chartMode, dark, hasOverrides, household.retire_age]);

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
          { value: 0, color: muted, dash: "dot" },
          { value: eq.mean, color: accent },
        ],
      }),
      shChart: buildHistChart(sh, {
        dark,
        color: violet,
        xFormatter: (e) => e,
        xSuffix: "×",
        hoverUnit: "×",
        refLines: [{ value: 1.0, color: muted, dash: "dot" }],
      }),
      rwChart: buildHistChart(rw, {
        dark,
        color: accent,
        xFormatter: (e) => e / 1000,
        xSuffix: "M",
        hoverUnit: "M TL",
        refLines: [
          ...(rw.p5 !== undefined ? [{ value: rw.p5, color: red }] : []),
          ...(rw.p50 !== undefined ? [{ value: rw.p50, color: dark ? "#F1F5F9" : "#0F172A" }] : []),
        ],
      }),
    };
  }, [mc, dark]);

  function handleSpaghettiClick(pt: PlotlyClickPoint) {
    const meta = pt.data?.meta as { pathIdx?: number } | undefined;
    if (meta && typeof meta.pathIdx === "number") {
      const clickedAge = Number(pt.x);
      onInspectPath(meta.pathIdx, Number.isFinite(clickedAge) ? Math.round(clickedAge) : null);
    }
  }

  function submitCustomPath(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(pathDraft);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(Math.max(0, Math.round(parsed)), Math.max(0, nPaths - 1));
    setPathDraft("");
    onInspectPath(clamped, household.retire_age);
  }

  return (
    <div className="rw-body rw-stack">
      {/* 1. Hero Spaghetti / Fan / Income Chart */}
      <div className="rw-chart-section">
        <div className="rw-chart-top">
          <div className="lp-mini-toggle" role="group" aria-label="Simulation chart focus">
            <button type="button" aria-pressed={chartMode === "spaghetti"} onClick={() => setChartMode("spaghetti")}>
              Individual Paths
            </button>
            <button type="button" aria-pressed={chartMode === "fan"} onClick={() => setChartMode("fan")}>
              Percentile Fan
            </button>
            <button type="button" aria-pressed={chartMode === "income"} onClick={() => setChartMode("income")}>
              Income &amp; 5510
            </button>
          </div>
          <div className="rw-mc-meta-right">
            {chartMode === "spaghetti" ? (
              <span className="rw-click-hint">Click any path line to open detailed inspector</span>
            ) : (
              <span className="rw-chart-meta">
                {presetName} &middot; {nPaths.toLocaleString("en-US")} unseen futures
              </span>
            )}
            {mc && (
              <span className={`rw-source-chip ${mc.source === "backend" ? "is-live" : ""}`}>
                {mc.source === "backend" ? "Live Python /monte-carlo" : "Seeded MC preview"}
              </span>
            )}
          </div>
        </div>

        {heroChart ? (
          <PlotlyChart
            data={heroChart.data}
            layout={heroChart.layout}
            ariaLabel={`Monte Carlo ${chartMode} chart`}
            onPointClick={chartMode === "spaghetti" ? handleSpaghettiClick : undefined}
          />
        ) : (
          <div className="lp-skeleton" />
        )}
      </div>

      {/* 2. Quick Single-Path Launcher Bar (Opens Slide-Over Path Detail Drawer) */}
      {mc && (
        <div className="rs-path-launch-bar">
          <div className="rw-path-picks">
            <span className="rw-eyebrow">Inspect a single future</span>
            <div className="rw-highlight-btns" role="group" aria-label="Inspect highlight paths">
              {(
                [
                  ["min_idx", "Worst"],
                  ["p5_idx", "p5 Tough"],
                  ["median_idx", "Median"],
                  ["p95_idx", "p95 Strong"],
                  ["max_idx", "Best"],
                ] as const
              ).map(([key, label]) => {
                const idx = mc.sample_paths.highlights[key];
                return (
                  <button
                    key={key}
                    type="button"
                    className="rw-chip"
                    onClick={() => onInspectPath(idx, household.retire_age)}
                  >
                    {label} <small>#{idx}</small>
                  </button>
                );
              })}
            </div>
          </div>

          <form className="rw-path-form" onSubmit={submitCustomPath}>
            <label htmlFor="mc-path-input">Path #</label>
            <input
              id="mc-path-input"
              type="number"
              min={0}
              max={Math.max(0, nPaths - 1)}
              placeholder={String(mc.selected_path.path_idx)}
              value={pathDraft}
              onChange={(e) => setPathDraft(e.target.value)}
            />
            <button type="submit" className="rw-inspect-path-btn">
              Inspect &rarr;
            </button>
          </form>
        </div>
      )}

      {/* 3. Three Clean Distribution Histograms */}
      {histCharts && mc && (
        <div className="rw-subsec">
          <span className="rw-eyebrow">
            Simulated distributions (random inputs &amp; age-{household.retire_age} wealth outcome)
          </span>
          <div className="rw-hist-grid">
            <div className="rw-hist-card">
              <div className="rw-hist-head">
                <strong>BIST 100 Real Annual Returns</strong>
                <span>
                  μ {(mc.histograms.equity_returns.mean * 100).toFixed(1)}% · σ{" "}
                  {((mc.histograms.equity_returns.std ?? market.equity_vol) * 100).toFixed(0)}%
                </span>
              </div>
              <PlotlyChart data={histCharts.eqChart.data} layout={histCharts.eqChart.layout} ariaLabel="BIST 100 return histogram" />
            </div>

            <div className="rw-hist-card">
              <div className="rw-hist-head">
                <strong>Pay Shock Multipliers</strong>
                <span>
                  σ<sub>Y</sub> = {(payActive.shock_vol * 100).toFixed(1)}%
                </span>
              </div>
              <PlotlyChart data={histCharts.shChart.data} layout={histCharts.shChart.layout} ariaLabel="Pay shock multiplier histogram" />
            </div>

            <div className="rw-hist-card">
              <div className="rw-hist-head">
                <strong>Wealth at Retirement (Age {household.retire_age})</strong>
                <span>
                  p5 {formatMoney(mc.histograms.retirement_wealth.p5 ?? 0)} · p50{" "}
                  {formatMoney(mc.histograms.retirement_wealth.p50 ?? 0)}
                </span>
              </div>
              <PlotlyChart data={histCharts.rwChart.data} layout={histCharts.rwChart.layout} ariaLabel="Retirement wealth histogram" />
            </div>
          </div>
        </div>
      )}

      {/* 4. On-Demand Zero-Shock Deterministic Audit (Collapsed by Default!) */}
      {rec?.deterministic_trace && (
        <div className="rs-detail-bar">
          <button
            type="button"
            className={`rw-chip ${showDetLedger ? "is-active" : ""}`}
            onClick={() => setShowDetLedger((v) => !v)}
          >
            {showDetLedger ? "Hide zero-shock expected-return ledger" : "Show zero-shock deterministic audit table"}
          </button>
        </div>
      )}

      {showDetLedger && rec?.deterministic_trace && (
        <div className="lp-table-wrap rs-inline-table">
          <table className="lp-table">
            <thead>
              <tr>
                <th>Age</th>
                <th>Open W<sub>t</sub></th>
                <th>Income</th>
                <th>Need</th>
                <th>Spend</th>
                <th>Stock %</th>
                <th>Return</th>
                <th>Close W<sub>t+1</sub></th>
              </tr>
            </thead>
            <tbody>
              {rec.deterministic_trace
                .filter((row, idx, arr) => idx < 5 || idx >= arr.length - 2 || Math.abs(row.age - household.retire_age) <= 2)
                .map((row) => (
                  <tr key={row.age} className={row.age === household.retire_age ? "rs-retire-row" : undefined}>
                    <td><strong>{row.age}</strong></td>
                    <td>{formatYearlyMoney(row.wealth_start)}</td>
                    <td>{formatYearlyMoney(row.income)}</td>
                    <td className="lp-muted-cell">{formatYearlyMoney(row.need)}</td>
                    <td>{formatYearlyMoney(row.consumption)}</td>
                    <td>{Math.round(row.equity_weight * 100)}%</td>
                    <td>{(row.portfolio_return * 100).toFixed(2)}%</td>
                    <td><strong>{formatYearlyMoney(row.wealth_end)}</strong></td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
