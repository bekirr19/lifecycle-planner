import { useMemo, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { PlotlyChart } from "../components/PlotlyChart";
import { formatGlide, formatMoney, formatPct, formatPerMonth, formatYearlyMoney } from "../format";
import {
  deriveSavingRateByAge,
  describeSavingScheduleLive,
  savingKindLabel,
} from "../lib/wizardProfile";
import {
  GridCandidateItem,
  Household,
  MonteCarloResponse,
  RecommendResponse,
  SavingKind,
} from "../types";

interface TopPoliciesTabProps {
  dark: boolean;
  household: Household;
  seed: number;
  maxShortShare: number;
  effectivePensionPct: number;
  rec: RecommendResponse | null;
  mc: MonteCarloResponse | null;
  onTryBeta99: () => void;
}

type TopMetric = "wealth" | "allocation" | "saving" | "spending" | "shortfall";
type FamilyFilter = "all" | SavingKind;

const RANK_COLORS_LIGHT = ["#059669", "#2563EB", "#7C3AED"];
const RANK_COLORS_DARK = ["#34D399", "#60A5FA", "#A78BFA"];

export function TopPoliciesTab({
  dark,
  household,
  seed,
  maxShortShare,
  effectivePensionPct,
  rec,
  mc,
  onTryBeta99,
}: TopPoliciesTabProps) {
  const [metric, setMetric] = useState<TopMetric>("wealth");
  const [familyFilter, setFamilyFilter] = useState<FamilyFilter>("all");
  const [inspectedKey, setInspectedKey] = useState<string | null>(null);

  const top3 = mc?.top3 ?? [];
  const colors = dark ? RANK_COLORS_DARK : RANK_COLORS_LIGHT;

  // Detect whether backend returned multiple saving families (flat + ramp + surplus)
  const candidates = rec?.search.candidates ?? [];
  const availableFamilies = useMemo(() => {
    const set = new Set<SavingKind>();
    for (const c of candidates) set.add(c.saving_kind ?? "flat");
    return Array.from(set);
  }, [candidates]);
  const hasMultipleFamilies = availableFamilies.length > 1;

  // Top 3 trajectory comparison chart
  const top3Chart = useMemo(() => {
    if (top3.length === 0) return null;
    const ink = dark ? "#F1F5F9" : "#0F172A";
    const muted = dark ? "#94A3B8" : "#64748B";
    const grid = dark ? "#1E293B" : "#EDF0F5";
    const emeraldFill = dark ? "rgba(52,211,153,0.34)" : "rgba(5,150,105,0.25)";
    const bondFill = dark ? "rgba(96,165,250,0.22)" : "rgba(59,130,246,0.16)";
    const bondStroke = dark ? "#60A5FA" : "#3B82F6";
    const hoverBg = dark ? "#11151D" : "#FFFFFF";
    const hoverBorder = dark ? "#232B3A" : "#DCE2EC";
    const font = { family: "Inter, system-ui, sans-serif", color: ink, size: 12 };

    const first = top3[0].bands;
    const stepAges = first.ages.slice(0, first.need.length);
    const minAge = first.ages[0];
    const maxAge = first.ages[first.ages.length - 1];

    const retireMark =
      household.retire_age > minAge && household.retire_age < maxAge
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

    const baseLayout = (yTick: string, yRange?: number[]): PlotlyLayout => ({
      height: 360,
      margin: { l: 58, r: 16, t: 18, b: 68 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font,
      hovermode: "x unified",
      hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: -0.22, xanchor: "left", yanchor: "top", font: { size: 11 } },
      xaxis: {
        title: { text: "Age", font: { size: 11.5, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
        ticks: "outside",
        ticklen: 5,
        tickcolor: "rgba(0,0,0,0)",
      },
      yaxis: {
        ticksuffix: yTick,
        automargin: true,
        ...(yRange ? { range: yRange } : { rangemode: "tozero" }),
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
        ticks: "outside",
        ticklen: 5,
        tickcolor: "rgba(0,0,0,0)",
      },
      ...retireMark,
    });

    const traces: PlotlyTrace[] = [];

    if (metric === "wealth") {
      top3.forEach((item, idx) => {
        const c = colors[idx] ?? colors[0];
        const sched = describeSavingScheduleLive(
          item.saving_kind,
          item.saving_params,
          item.bands.saving_rate_by_age?.[0] ?? item.saving_rate,
          household
        );
        const shortLabel = `#${item.rank} ${sched.compact} · ${formatGlide(item.glide_start)}`;
        traces.push({
          type: "scatter",
          mode: "lines",
          name: `${shortLabel} (median)`,
          x: item.bands.ages,
          y: item.bands.wealth_p50.map((v) => v / 1000),
          line: { color: c, width: idx === 0 ? 3 : 2.1 },
          hovertemplate: `<b>#${item.rank} Median: %{y:,.2f}M TL</b><extra></extra>`,
        });
        traces.push({
          type: "scatter",
          mode: "lines",
          name: `#${item.rank} Worst 5%`,
          x: item.bands.ages,
          y: item.bands.wealth_p5.map((v) => v / 1000),
          line: { color: c, width: 1.4, dash: "dot" },
          hovertemplate: `#${item.rank} p5: %{y:,.2f}M TL<extra></extra>`,
        });
      });
      return { data: traces, layout: baseLayout("M TL") };
    }

    if (metric === "allocation") {
      // 100% stacked Stocks % + Bonds % for #1 Winner + overlay #2 and #3 Stocks % lines
      const w1 = top3[0].bands.equity_weight ?? [];
      const stocks1 = w1.map((w) => Math.round(w * 1000) / 10);
      const bonds1 = stocks1.map((s) => Math.round((100 - s) * 10) / 10);
      traces.push({
        type: "scatter",
        mode: "lines",
        name: `#1 Stocks % (${formatGlide(top3[0].glide_start)})`,
        x: stepAges,
        y: stocks1,
        stackgroup: "alloc1",
        line: { color: colors[0], width: 2.2 },
        fillcolor: emeraldFill,
        hovertemplate: "<b>#1 Stocks: %{y:.0f}%</b><extra></extra>",
      });
      traces.push({
        type: "scatter",
        mode: "lines",
        name: "#1 Government Bonds %",
        x: stepAges,
        y: bonds1,
        stackgroup: "alloc1",
        line: { color: bondStroke, width: 1.5 },
        fillcolor: bondFill,
        hovertemplate: "#1 Bonds: %{y:.0f}%<extra></extra>",
      });
      top3.slice(1).forEach((item, i) => {
        const w = item.bands.equity_weight ?? [];
        traces.push({
          type: "scatter",
          mode: "lines",
          name: `#${item.rank} Stocks % (${formatGlide(item.glide_start)})`,
          x: stepAges,
          y: w.map((v) => Math.round(v * 1000) / 10),
          line: { color: colors[i + 1] ?? colors[1], width: 2, dash: i === 0 ? "dash" : "dot" },
          hovertemplate: `#${item.rank} Stocks: %{y:.0f}%<extra></extra>`,
        });
      });
      return { data: traces, layout: baseLayout("%", [0, 100]) };
    }

    if (metric === "saving") {
      const workAges = stepAges.filter((a) => a < household.retire_age);
      let maxS = 35;
      top3.forEach((item, idx) => {
        const rates = deriveSavingRateByAge(
          item.bands,
          household.retire_age,
          item.saving_rate ?? 0
        )
          .slice(0, workAges.length)
          .map((v) => Math.round(v * 1000) / 10);
        maxS = Math.max(maxS, ...rates);
        const sched = describeSavingScheduleLive(
          item.saving_kind,
          item.saving_params,
          item.bands.saving_rate_by_age?.[0] ?? item.saving_rate,
          household
        );
        traces.push({
          type: "scatter",
          mode: "lines",
          name: `#${item.rank} ${savingKindLabel(item.saving_kind)} ${sched.compact} · ${formatGlide(item.glide_start)}`,
          x: workAges,
          y: rates,
          line: {
            color: colors[idx] ?? colors[0],
            width: idx === 0 ? 4 : 2.3,
            dash: idx === 0 ? "solid" : idx === 1 ? "dash" : "dot",
          },
          hovertemplate: `<b>#${item.rank} (${formatGlide(item.glide_start)})</b>: save %{y:.1f}%<extra></extra>`,
        });
      });
      return {
        data: traces,
        layout: baseLayout("%", [0, Math.min(100, Math.ceil(maxS / 10) * 10 + 5)]),
      };
    }

    if (metric === "spending") {
      traces.push({
        type: "scatter",
        mode: "lines",
        name: "Essential need",
        x: stepAges,
        y: first.need,
        line: { color: ink, width: 1.6, dash: "dash" },
        hovertemplate: "Need: %{y:,.0f}k TL<extra></extra>",
      });
      top3.forEach((item, idx) => {
        traces.push({
          type: "scatter",
          mode: "lines",
          name: `#${item.rank} Median spending`,
          x: stepAges,
          y: item.bands.consumption_median,
          line: { color: colors[idx] ?? colors[0], width: idx === 0 ? 2.8 : 2 },
          hovertemplate: `#${item.rank} Spending: %{y:,.0f}k TL<extra></extra>`,
        });
      });
      return { data: traces, layout: baseLayout("k TL") };
    }

    // Shortfall risk by age
    let maxSh = 8;
    top3.forEach((item, idx) => {
      const ys = item.bands.share_short_by_age.map((v) => Math.round(v * 1000) / 10);
      maxSh = Math.max(maxSh, ...ys);
      traces.push({
        type: "scatter",
        mode: "lines",
        name: `#${item.rank} (${formatPct(item.bands.summary.share_paths_short)} any-yr)`,
        x: stepAges,
        y: ys,
        line: { color: colors[idx] ?? colors[0], width: idx === 0 ? 2.8 : 2 },
        hovertemplate: `#${item.rank} Age %{x}: %{y:.1f}% short<extra></extra>`,
      });
    });
    return {
      data: traces,
      layout: baseLayout("%", [0, Math.min(100, Math.ceil(maxSh / 5) * 5 + 5)]),
    };
  }, [top3, metric, dark, colors, household.retire_age]);

  // Flat-family heatmap helper
  const { savingRates, glideStarts, gridMap, ceRange } = useMemo(() => {
    const flatCands = candidates.filter((c) => (c.saving_kind ?? "flat") === "flat");
    const sRates = rec?.search.saving_rates ?? [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3];
    const gStarts = rec?.search.glide_starts ?? [80, 90, 100, 110, 120];
    const map = new Map<string, GridCandidateItem>();
    const feasibleCes: number[] = [];
    for (const c of flatCands) {
      map.set(`${c.saving_rate.toFixed(4)}_${c.glide_start}`, c);
      if (c.feasible && Number.isFinite(c.certainty_equivalent)) {
        feasibleCes.push(c.certainty_equivalent);
      }
    }
    return {
      savingRates: sRates,
      glideStarts: gStarts,
      gridMap: map,
      ceRange: {
        min: feasibleCes.length ? Math.min(...feasibleCes) : 0,
        max: feasibleCes.length ? Math.max(...feasibleCes) : 1,
      },
    };
  }, [candidates, rec]);

  const filteredCandidates = useMemo(() => {
    const list =
      familyFilter === "all"
        ? candidates
        : candidates.filter((c) => (c.saving_kind ?? "flat") === familyFilter);
    return [...list].sort((a, b) => {
      if (a.feasible !== b.feasible) return a.feasible ? -1 : 1;
      return b.score - a.score;
    });
  }, [candidates, familyFilter]);

  const activeCandidate =
    (inspectedKey
      ? candidates.find(
          (c) => (c.id ?? `${c.saving_rate.toFixed(4)}_${c.glide_start}`) === inspectedKey
        )
      : undefined) ??
    candidates.find((c) => c.selected) ??
    null;

  const showHeatmap = !hasMultipleFamilies || familyFilter === "flat";

  return (
    <div className="rw-body rw-stack">
      {/* ==================== 1. TOP 3 WINNING POLICY TRAJECTORIES ==================== */}
      {top3.length > 0 && (
        <div className="rw-subsec">
          <div className="rw-bar-meta">
            <span className="rw-eyebrow">Top 3 winning policies (evaluated on unseen fresh futures)</span>
            <div className="lp-mini-toggle" role="group" aria-label="Top 3 trajectory metric">
              {(
                [
                  ["wealth", "Wealth (p50 & p5)"],
                  ["allocation", "Allocation %"],
                  ["saving", "Saving Rate %"],
                  ["spending", "Spending"],
                  ["shortfall", "Shortfall %"],
                ] as [TopMetric, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={metric === id}
                  onClick={() => setMetric(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 3 Compact Top-Policy Comparison Cards */}
          <div className="rw-top3-cards">
            {top3.map((item, idx) => {
              const s = item.bands.summary;
              const stockNow = Math.round(
                Math.min(1, Math.max(0, (item.glide_start - household.age) / 100)) * 100
              );
              return (
                <div
                  key={item.id}
                  className={`rw-top3-card ${idx === 0 ? "is-rank1" : ""}`}
                  style={{ borderTopColor: colors[idx] ?? colors[0] }}
                >
                  <div className="rw-top3-head">
                    <span className="rw-rank-badge" style={{ color: colors[idx] }}>
                      #{item.rank} {idx === 0 ? "Winner" : idx === 1 ? "Runner-up" : "3rd Best"}
                    </span>
                    <span className="adv-tag-soft">{savingKindLabel(item.saving_kind)}</span>
                  </div>
                  <div className="rw-top3-title">
                    {
                      describeSavingScheduleLive(
                        item.saving_kind,
                        item.saving_params,
                        item.bands.saving_rate_by_age?.[0] ?? item.saving_rate,
                        household
                      ).headline
                    }{" "}
                    &middot; {formatGlide(item.glide_start)}
                  </div>
                  <div className="rw-sched-sub">
                    {
                      describeSavingScheduleLive(
                        item.saving_kind,
                        item.saving_params,
                        item.bands.saving_rate_by_age?.[0] ?? item.saving_rate,
                        household
                      ).detail
                    }
                  </div>
                  <div className="rw-top3-stats">
                    <div>
                      <span>Now mix</span>
                      <b>
                        {stockNow}% / {100 - stockNow}%
                      </b>
                    </div>
                    <div>
                      <span>Med @ {household.retire_age}</span>
                      <b>{formatMoney(s.median_wealth_at_retirement)}</b>
                    </div>
                    <div>
                      <span>Worst 5%</span>
                      <b>{formatMoney(s.p5_wealth_at_retirement)}</b>
                    </div>
                    <div>
                      <span>Shortfall</span>
                      <b>{formatPct(s.share_paths_short)}</b>
                    </div>
                    <div>
                      <span>CRRA CE</span>
                      <b>{s.draft_ce !== undefined ? formatYearlyMoney(s.draft_ce) : "—"}</b>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {top3Chart ? (
            <PlotlyChart
              data={top3Chart.data}
              layout={top3Chart.layout}
              ariaLabel={`Top 3 policies ${metric} trajectories`}
            />
          ) : (
            <div className="lp-skeleton" />
          )}
        </div>
      )}

      {/* ==================== 2. ALL CANDIDATE POLICIES (HEATMAP / TIME-VARYING MATRIX) ==================== */}
      <div className="rw-subsec">
        <div className="rw-bar-meta">
          <span>
            <strong>
              {rec?.search.n_feasible ?? 0} / {rec?.search.n_candidates ?? 35}
            </strong>{" "}
            feasible (&le; {formatPct(maxShortShare)} short) &middot; Search seed{" "}
            <code>{rec?.search.search_seed ?? seed}</code> &rarr; Fresh{" "}
            <code>{rec?.search.fresh_seed ?? seed + 1000003}</code> &middot;{" "}
            {rec ? `${(rec.search.runtime_seconds * 1000).toFixed(0)} ms` : "—"}
          </span>

          <div className="rw-search-right">
            {hasMultipleFamilies && (
              <div className="lp-mini-toggle" role="group" aria-label="Filter saving family">
                {(["all", "flat", "ramp", "surplus"] as FamilyFilter[]).map((fam) => (
                  <button
                    key={fam}
                    type="button"
                    aria-pressed={familyFilter === fam}
                    onClick={() => setFamilyFilter(fam)}
                  >
                    {fam === "all" ? "All" : savingKindLabel(fam)}
                  </button>
                ))}
              </div>
            )}

            <details className="rw-why-inline">
              <summary>Why low saving at &beta;=0.97?</summary>
              <p>
                The 5510 pension already covers ~{formatPct(effectivePensionPct)} of career-avg pay.{" "}
                <button type="button" className="lp-link-btn" onClick={onTryBeta99}>
                  Try &beta; = 0.99
                </button>
              </p>
            </details>
          </div>
        </div>

        {showHeatmap ? (
          <div className="lp-table-wrap">
            <table className="rs-heatmap" aria-label="Candidate policy search heatmap">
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
                      const cellKey = cell.id ?? `${cell.saving_rate.toFixed(4)}_${cell.glide_start}`;
                      const isInspected =
                        activeCandidate &&
                        (activeCandidate.id ??
                          `${activeCandidate.saving_rate.toFixed(4)}_${activeCandidate.glide_start}`) ===
                          cellKey;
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
                            onClick={() => setInspectedKey(cellKey)}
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
        ) : (
          <div className="lp-table-wrap">
            <table className="lp-table rw-clean-table">
              <thead>
                <tr>
                  <th>Family</th>
                  <th>Saving Schedule</th>
                  <th>Stock Glide</th>
                  <th>CRRA CE / yr</th>
                  <th>Score U</th>
                  <th>Shortfall</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredCandidates.slice(0, 24).map((c) => {
                  const key = c.id ?? `${c.saving_rate.toFixed(4)}_${c.glide_start}`;
                  return (
                    <tr
                      key={key}
                      className={c.selected ? "is-active" : undefined}
                      onClick={() => setInspectedKey(key)}
                    >
                      <td>
                        <span className="adv-tag-soft">{savingKindLabel(c.saving_kind)}</span>
                      </td>
                      <td>
                        <strong>
                          {c.selected ? "★ " : ""}
                          {
                            describeSavingScheduleLive(
                              c.saving_kind,
                              c.saving_params,
                              c.saving_rate,
                              household
                            ).headline
                          }
                        </strong>
                        <div className="rw-sched-sub">
                          {
                            describeSavingScheduleLive(
                              c.saving_kind,
                              c.saving_params,
                              c.saving_rate,
                              household
                            ).detail
                          }
                        </div>
                      </td>
                      <td>{formatGlide(c.glide_start)}</td>
                      <td>{formatYearlyMoney(c.certainty_equivalent)}</td>
                      <td className="rs-mono-cell">{c.score.toFixed(3)}</td>
                      <td>{formatPct(c.share_paths_short)}</td>
                      <td>
                        <span className={`lp-tag ${c.feasible ? "lp-tag-user" : "lp-tag-review"}`}>
                          {c.feasible ? "Feasible" : "Cut"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {activeCandidate && (
          <div className="rs-candidate-bar">
            <span>
              <strong>
                {activeCandidate.selected ? "★ Winner: " : "Selected: "}
                {savingKindLabel(activeCandidate.saving_kind)}{" "}
                {
                  describeSavingScheduleLive(
                    activeCandidate.saving_kind,
                    activeCandidate.saving_params,
                    activeCandidate.saving_rate,
                    household
                  ).headline
                }
                , {formatGlide(activeCandidate.glide_start)}
              </strong>{" "}
              &middot; CE {formatYearlyMoney(activeCandidate.certainty_equivalent)}/yr (
              {formatPerMonth(activeCandidate.certainty_equivalent)}/mo) &middot; Score{" "}
              <code>{activeCandidate.score.toFixed(3)}</code> &middot; Short{" "}
              {formatPct(activeCandidate.share_paths_short)}
            </span>
            <span className={`lp-tag ${activeCandidate.feasible ? "lp-tag-user" : "lp-tag-review"}`}>
              {activeCandidate.feasible ? "Feasible" : "Cut"}
            </span>
          </div>
        )}
      </div>

      {/* ==================== 3. WINNER VS FIXED BASELINES ==================== */}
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
                      <td>
                        <strong>{id === "recommended" ? `★ ${row.name}` : row.name}</strong>
                      </td>
                      <td>{formatMoney(s.median_wealth_at_retirement)}</td>
                      <td>{formatMoney(s.p5_wealth_at_retirement)}</td>
                      <td>
                        {formatPct(s.share_paths_short)}{" "}
                        <span className="lp-muted-cell">
                          ({formatPct(s.share_paths_short_low)}–{formatPct(s.share_paths_short_high)})
                        </span>
                      </td>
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
  );
}
