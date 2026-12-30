import { useEffect, useMemo, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { PlotlyChart } from "../components/PlotlyChart";
import { formatGlide, formatMoney, formatYearlyMoney } from "../format";
import { describeSavingScheduleLive, savingKindLabel } from "../lib/wizardProfile";
import {
  Household,
  MarketParams,
  MonteCarloResponse,
  RecommendResponse,
} from "../types";

interface PathDetailDrawerProps {
  open: boolean;
  dark: boolean;
  household: Household;
  market: MarketParams;
  nPaths: number;
  rec: RecommendResponse | null;
  mc: MonteCarloResponse | null;
  mcLoading: boolean;
  requestedPath?: number | null;
  focusedAge: number | null;
  onChangeFocusedAge: (age: number) => void;
  onSelectPath: (pathIdx: number) => void;
  onClose: () => void;
}

export function PathDetailDrawer({
  open,
  dark,
  household,
  market,
  nPaths,
  rec,
  mc,
  mcLoading,
  requestedPath,
  focusedAge,
  onChangeFocusedAge,
  onSelectPath,
  onClose,
}: PathDetailDrawerProps) {
  const [pathInput, setPathInput] = useState("");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const sp = mc?.selected_path ?? null;
  const rows = sp?.rows ?? [];
  const highlights = mc?.sample_paths.highlights;
  const medianAtRetire = rec?.retirement.wealth_p50 ?? 0;

  const activeStrategyLabel = useMemo(() => {
    const win = mc?.top3?.[0];
    if (win) {
      const sched = describeSavingScheduleLive(
        win.saving_kind,
        win.saving_params,
        win.bands.saving_rate_by_age?.[0] ?? win.saving_rate,
        household
      );
      return `#1 Winner · ${savingKindLabel(win.saving_kind)} (${sched.headline}) · Stocks ${formatGlide(win.glide_start)}`;
    }
    if (rec?.rule) {
      const sched = describeSavingScheduleLive(
        rec.rule.saving_kind,
        rec.rule.saving_params,
        rec.rule.saving_rate,
        household
      );
      return `#1 Winner · ${savingKindLabel(rec.rule.saving_kind)} (${sched.headline}) · Stocks ${formatGlide(rec.rule.glide_start)}`;
    }
    return null;
  }, [mc, rec, household]);

  const pathBadge = useMemo(() => {
    if (!sp || !highlights) return "Simulated path";
    if (sp.path_idx === highlights.min_idx) return "Worst (Min) path";
    if (sp.path_idx === highlights.p5_idx) return "p5 Tough path";
    if (sp.path_idx === highlights.median_idx) return "Median path";
    if (sp.path_idx === highlights.p95_idx) return "p95 Strong path";
    if (sp.path_idx === highlights.max_idx) return "Best (Max) path";
    return "Individual future";
  }, [sp, highlights]);

  const stats = useMemo(() => {
    if (rows.length === 0) return null;
    const avgEq = rows.reduce((acc, r) => acc + r.stock_return, 0) / rows.length;
    let worstRow = rows[0];
    let bestRow = rows[0];
    for (const r of rows) {
      if (r.stock_return < worstRow.stock_return) worstRow = r;
      if (r.stock_return > bestRow.stock_return) bestRow = r;
    }
    const endWealth = rows[rows.length - 1].end;
    const retDelta = (sp?.wealth_at_retirement ?? 0) - medianAtRetire;
    return { avgEq, worstRow, bestRow, endWealth, retDelta };
  }, [rows, sp, medianAtRetire]);

  const activeRow = useMemo(() => {
    if (rows.length === 0) return null;
    if (focusedAge !== null) {
      const exact = rows.find((r) => r.age === focusedAge);
      if (exact) return exact;
    }
    const firstShort = rows.find((r) => r.shortfall);
    if (firstShort) return firstShort;
    return rows.find((r) => r.age === household.retire_age) ?? rows[0];
  }, [rows, focusedAge, household.retire_age]);

  const { wealthVsMedianChart, returnsChart } = useMemo(() => {
    if (rows.length === 0) return { wealthVsMedianChart: null, returnsChart: null };
    const ink = dark ? "#F1F5F9" : "#0F172A";
    const muted = dark ? "#94A3B8" : "#64748B";
    const grid = dark ? "#1E293B" : "#EDF0F5";
    const accent = dark ? "#34D399" : "#059669";
    const amber = dark ? "#FBBF24" : "#D97706";
    const red = dark ? "#F87171" : "#DC2626";
    const hoverBg = dark ? "#11151D" : "#FFFFFF";
    const hoverBorder = dark ? "#232B3A" : "#DCE2EC";
    const font = { family: "Inter, system-ui, sans-serif", color: ink, size: 11 };

    const ages = [rows[0].age, ...rows.map((r) => r.age + 1)];
    const pathWealth = [rows[0].start, ...rows.map((r) => r.end)].map((v) => v / 1000);
    const shortPts = rows.filter((r) => r.shortfall);

    const wTraces: PlotlyTrace[] = [];
    if (rec?.bands) {
      wTraces.push({
        type: "scatter",
        mode: "lines",
        name: "1,000-path median",
        x: rec.bands.ages,
        y: rec.bands.wealth_p50.map((v) => v / 1000),
        line: { color: accent, width: 1.8, dash: "dash" },
        hovertemplate: "Median: %{y:,.2f}M TL<extra></extra>",
      });
    }
    wTraces.push({
      type: "scatter",
      mode: "lines",
      name: `Path #${sp?.path_idx}`,
      x: ages,
      y: pathWealth,
      line: { color: amber, width: 2.8 },
      hovertemplate: `<b>Path #${sp?.path_idx}: %{y:,.2f}M TL</b><extra></extra>`,
    });
    if (shortPts.length > 0) {
      wTraces.push({
        type: "scatter",
        mode: "markers",
        name: "Shortfall year",
        x: shortPts.map((r) => r.age),
        y: shortPts.map((r) => r.start / 1000),
        marker: { color: red, size: 7 },
        hovertemplate: "Shortfall at age %{x}<extra></extra>",
      });
    }

    const retireShape =
      household.retire_age > ages[0] && household.retire_age < ages[ages.length - 1]
        ? [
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
          ]
        : [];

    const wLayout: PlotlyLayout = {
      height: 205,
      margin: { l: 48, r: 10, t: 28, b: 34 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font,
      hovermode: "x unified",
      hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 11 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: 1.04, xanchor: "left", yanchor: "bottom", font: { size: 10.5 } },
      xaxis: { gridcolor: "rgba(0,0,0,0)", tickfont: { color: muted, size: 10 } },
      yaxis: { ticksuffix: "M", rangemode: "tozero", gridcolor: grid, zerolinecolor: grid, tickfont: { color: muted, size: 10 } },
      shapes: retireShape,
    };

    const rAges = rows.map((r) => r.age);
    const rVals = rows.map((r) => Math.round(r.stock_return * 1000) / 10);
    const rColors = rows.map((r) => (r.stock_return >= 0 ? accent : red));

    const rTrace: PlotlyTrace = {
      type: "bar",
      name: "BIST 100 real return",
      x: rAges,
      y: rVals,
      marker: { color: rColors, opacity: 0.85 },
      hovertemplate: "Age %{x}: %{y:+.1f}% real BIST return<extra></extra>",
    };

    const rLayout: PlotlyLayout = {
      height: 165,
      margin: { l: 46, r: 10, t: 10, b: 32 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font,
      hovermode: "x",
      hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 11 } },
      showlegend: false,
      bargap: 0.14,
      xaxis: { title: { text: "Age", font: { size: 10.5, color: muted } }, gridcolor: "rgba(0,0,0,0)", tickfont: { color: muted, size: 10 } },
      yaxis: { ticksuffix: "%", gridcolor: grid, zerolinecolor: muted, tickfont: { color: muted, size: 10 } },
      shapes: retireShape,
    };

    return {
      wealthVsMedianChart: { data: wTraces, layout: wLayout },
      returnsChart: { data: [rTrace], layout: rLayout },
    };
  }, [rows, rec, sp, dark, household.retire_age]);

  if (!open || !mc || !sp) return null;

  function handleJumpSubmit(e: React.FormEvent) {
    e.preventDefault();
    const num = Number(pathInput);
    if (!Number.isFinite(num)) return;
    const clamped = Math.min(Math.max(0, Math.round(num)), Math.max(0, nPaths - 1));
    onSelectPath(clamped);
    setPathInput("");
  }

  return (
    <div
      className="ex-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Detailed inspection of simulated path ${sp.path_idx}`}
      onClick={onClose}
    >
      <aside className="ex-drawer pd-drawer" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <header className="ex-head">
          <div>
            <span className="ex-kicker">
              Simulated Future &middot; Fresh Seed {mc.fresh_seed}
            </span>
            <div className="pd-title-row">
              <h2>
                Path #{requestedPath !== null && requestedPath !== undefined && mcLoading ? requestedPath : sp.path_idx}
              </h2>
              <span className="adv-tag-accent">
                {requestedPath !== null && requestedPath !== undefined && requestedPath !== sp.path_idx && mcLoading
                  ? "Loading path…"
                  : pathBadge}
              </span>
              {sp.shortfall_years > 0 ? (
                <span className="pd-tag-bad">{sp.shortfall_years} shortfall yrs</span>
              ) : (
                <span className="pd-tag-ok">0 shortfalls</span>
              )}
            </div>
            {activeStrategyLabel && (
              <div className="pd-strategy-line">
                Strategy simulated: <strong>{activeStrategyLabel}</strong>
              </div>
            )}
          </div>
          <button
            type="button"
            className="ex-close"
            aria-label="Close path inspector"
            onClick={onClose}
          >
            &times;
          </button>
        </header>

        {/* Quick Path Switcher Bar */}
        <div className="pd-jumpbar">
          {highlights && (
            <div className="pd-jump-btns" role="group" aria-label="Jump to highlight paths">
              {(
                [
                  ["min_idx", "Min"],
                  ["p5_idx", "p5"],
                  ["median_idx", "Median"],
                  ["p95_idx", "p95"],
                  ["max_idx", "Max"],
                ] as const
              ).map(([k, label]) => {
                const idx = highlights[k];
                return (
                  <button
                    key={k}
                    type="button"
                    className={`rw-chip ${sp.path_idx === idx ? "is-active" : ""}`}
                    onClick={() => onSelectPath(idx)}
                  >
                    {label} <small>#{idx}</small>
                  </button>
                );
              })}
            </div>
          )}

          <form className="rw-path-form" onSubmit={handleJumpSubmit}>
            <input
              type="number"
              aria-label="Jump to path number"
              min={0}
              max={Math.max(0, nPaths - 1)}
              placeholder={`0–${nPaths - 1}`}
              value={pathInput}
              onChange={(e) => setPathInput(e.target.value)}
            />
            <button type="submit" className="rw-chip">
              Go
            </button>
          </form>
        </div>

        {/* Scrollable Detail Body */}
        <div className={`ex-body pd-body ${mcLoading ? "is-loading" : ""}`}>
          {/* 4 Diagnostic KPIs */}
          {stats && (
            <div className="pd-kpis">
              <div className="pd-kpi">
                <span>At age {household.retire_age}</span>
                <strong>{formatMoney(sp.wealth_at_retirement)}</strong>
                <em className={stats.retDelta >= 0 ? "rw-pos" : "rw-neg"}>
                  {stats.retDelta >= 0 ? "+" : "−"}
                  {formatMoney(Math.abs(stats.retDelta))} vs median
                </em>
              </div>
              <div className="pd-kpi">
                <span>End at age {market.end_age}</span>
                <strong>{formatMoney(stats.endWealth)}</strong>
                <em>Final savings</em>
              </div>
              <div className="pd-kpi">
                <span>Path avg BIST</span>
                <strong className={stats.avgEq >= market.equity_mean ? "rw-pos" : "rw-neg"}>
                  {stats.avgEq >= 0 ? "+" : ""}
                  {(stats.avgEq * 100).toFixed(1)}%/yr
                </strong>
                <em>Expected {(market.equity_mean * 100).toFixed(1)}%/yr</em>
              </div>
              <div className="pd-kpi">
                <span>Worst crash year</span>
                <strong className="rw-neg">
                  {(stats.worstRow.stock_return * 100).toFixed(1)}%
                </strong>
                <em>At age {stats.worstRow.age}</em>
              </div>
            </div>
          )}

          {/* Chart 1: Path Wealth vs 1,000-Path Median */}
          {wealthVsMedianChart && (
            <section className="pd-sec">
              <div className="pd-sec-head">
                <h3>Wealth Trajectory vs. 1,000-Path Median</h3>
                <span>Click any point to inspect that year below</span>
              </div>
              <PlotlyChart
                data={wealthVsMedianChart.data}
                layout={wealthVsMedianChart.layout}
                ariaLabel={`Path ${sp.path_idx} wealth versus median`}
                onPointClick={(pt) => {
                  const age = Number(pt.x);
                  if (Number.isFinite(age)) onChangeFocusedAge(Math.round(age));
                }}
              />
            </section>
          )}

          {/* Chart 2: Realized Annual BIST Returns (Sequence of Returns) */}
          {returnsChart && (
            <section className="pd-sec">
              <div className="pd-sec-head">
                <h3>Realized Annual BIST 100 Returns (%)</h3>
                <span>Shows sequence-of-returns luck on this path</span>
              </div>
              <PlotlyChart
                data={returnsChart.data}
                layout={returnsChart.layout}
                ariaLabel={`Path ${sp.path_idx} annual BIST returns`}
                onPointClick={(pt) => {
                  const age = Number(pt.x);
                  if (Number.isFinite(age)) onChangeFocusedAge(Math.round(age));
                }}
              />
            </section>
          )}

          {/* Live 1-Line Budget Equation Proof for Focused Year */}
          {activeRow && (
            <section className="pd-sec">
              <h3>Exact Budget Equation &middot; Age {activeRow.age}</h3>
              <div className="pd-proof-box">
                <code>
                  ({formatYearlyMoney(activeRow.start)} + {formatYearlyMoney(activeRow.income)}{" "}
                  &minus; {formatYearlyMoney(activeRow.spend)}) &times; [1 +{" "}
                  {Math.round(activeRow.stock_share * 100)}%&times;(
                  {activeRow.stock_return >= 0 ? "+" : ""}
                  {(activeRow.stock_return * 100).toFixed(1)}%) +{" "}
                  {100 - Math.round(activeRow.stock_share * 100)}%&times;(
                  {(activeRow.bond_return * 100).toFixed(1)}%)] ={" "}
                  <strong>{formatYearlyMoney(activeRow.end)}</strong>
                </code>
              </div>
            </section>
          )}

          {/* Full Year-by-Year Table for This Path */}
          <section className="pd-sec">
            <div className="pd-sec-head">
              <h3>Year-by-Year Ledger ({rows.length} years)</h3>
              <span>Click any row to highlight its formula above</span>
            </div>
            <div className="lp-table-wrap pd-table-scroll">
              <table className="lp-table pd-table">
                <thead>
                  <tr>
                    <th>Age</th>
                    <th>Open</th>
                    <th>Income</th>
                    <th>Spend</th>
                    <th>Save %</th>
                    <th>Mix</th>
                    <th>BIST</th>
                    <th>Close</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const eqPct = Math.round(row.stock_share * 100);
                    const sv =
                      row.saving_rate_used ??
                      (row.working && row.income > 0
                        ? Math.max(0, (row.income - row.spend) / row.income)
                        : 0);
                    return (
                      <tr
                        key={row.age}
                        className={`${activeRow?.age === row.age ? "is-active" : ""} ${row.age === household.retire_age ? "rs-retire-row" : ""} ${row.shortfall ? "rs-short-row" : ""}`}
                        onClick={() => onChangeFocusedAge(row.age)}
                      >
                        <td>
                          <strong>{row.age}</strong>
                          {!row.working && <span className="rw-phase-dot"> R</span>}
                        </td>
                        <td>{formatYearlyMoney(row.start)}</td>
                        <td>{formatYearlyMoney(row.income)}</td>
                        <td>{formatYearlyMoney(row.spend)}</td>
                        <td>{row.working ? `${Math.round(sv * 100)}%` : "—"}</td>
                        <td className="rs-mono-cell">
                          {eqPct}/{100 - eqPct}
                        </td>
                        <td className={row.stock_return < 0 ? "rw-neg" : "rw-pos"}>
                          {row.stock_return >= 0 ? "+" : ""}
                          {(row.stock_return * 100).toFixed(1)}%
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
          </section>
        </div>
      </aside>
    </div>
  );
}
