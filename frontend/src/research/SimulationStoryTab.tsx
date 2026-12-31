import { useMemo, useState } from "react";
import { PlotlyClickPoint, PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { StandardFormula } from "../components/MathFormula";
import { PlotlyChart } from "../components/PlotlyChart";
import { formatGlide, formatPct, formatPerMonth, formatYearlyMoney } from "../format";
import {
  deriveSavingRateByAge,
  describeSavingScheduleLive,
  savingKindLabel,
} from "../lib/wizardProfile";
import {
  HistogramData,
  Household,
  MarketParams,
  MonteCarloResponse,
  PayScenarioParams,
  RecommendResponse,
  ScoreConfigParams,
} from "../types";

interface SimulationStoryTabProps {
  dark: boolean;
  household: Household;
  market: MarketParams;
  payActive: PayScenarioParams;
  scoreCfg: ScoreConfigParams;
  seed: number;
  nPaths: number;
  maxShortShare: number;
  titlesEnabled: boolean;
  rec: RecommendResponse | null;
  mc: MonteCarloResponse | null;
  onChangeSeed: (seed: number) => void;
  onInspectPath: (pathIdx: number, age?: number | null) => void;
  onJumpToTab: (tab: "mc" | "top3" | "theory") => void;
}

type StoryStage = 1 | 2 | 3 | 4;

const STAGES: { id: StoryStage; label: string }[] = [
  { id: 1, label: "1. Income & Bills" },
  { id: 2, label: "2. 1,000 Shocks" },
  { id: 3, label: "3. 80 Rules & Top 3" },
  { id: 4, label: "4. Simulated Paths" },
];

const RANK_COLORS_LIGHT = ["#059669", "#2563EB", "#7C3AED"];
const RANK_COLORS_DARK = ["#34D399", "#60A5FA", "#A78BFA"];

function buildStoryHist(
  hist: HistogramData,
  opts: {
    dark: boolean;
    color: string;
    xFormatter: (e: number) => number;
    xSuffix: string;
    xTitle: string;
    hoverUnit: string;
    refLines?: { value: number; color: string; dash?: "solid" | "dash" | "dot" }[];
  }
): { data: PlotlyTrace[]; layout: PlotlyLayout } {
  const { dark, color, xFormatter, xSuffix, xTitle, hoverUnit, refLines = [] } = opts;
  const ink = dark ? "#F1F5F9" : "#0F172A";
  const muted = dark ? "#94A3B8" : "#64748B";
  const grid = dark ? "#1E293B" : "#EDF0F5";
  const hoverBg = dark ? "#11151D" : "#FFFFFF";
  const hoverBorder = dark ? "#232B3A" : "#DCE2EC";

  const centers = hist.counts.map((_, i) => xFormatter((hist.edges[i] + hist.edges[i + 1]) / 2));
  return {
    data: [
      {
        type: "bar",
        x: centers,
        y: hist.counts,
        marker: { color, opacity: 0.84 },
        hovertemplate: `%{x:.2f}${hoverUnit}: %{y} draws<extra></extra>`,
      },
    ],
    layout: {
      height: 310,
      margin: { l: 50, r: 14, t: 14, b: 44 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "Inter, system-ui, sans-serif", color: ink, size: 12 },
      hovermode: "x",
      hoverlabel: { bgcolor: hoverBg, bordercolor: hoverBorder, font: { color: ink, size: 12 } },
      showlegend: false,
      bargap: 0.06,
      xaxis: {
        title: { text: xTitle, font: { size: 11.5, color: muted } },
        ticksuffix: xSuffix,
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
      },
      yaxis: {
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
      },
      shapes: refLines.map((rl) => ({
        type: "line",
        xref: "x",
        yref: "paper",
        x0: xFormatter(rl.value),
        x1: xFormatter(rl.value),
        y0: 0,
        y1: 1,
        line: { color: rl.color, width: 1.7, dash: rl.dash ?? "dash" },
      })),
    },
  };
}

export function SimulationStoryTab({
  dark,
  household,
  market,
  payActive,
  scoreCfg,
  seed,
  nPaths,
  maxShortShare,
  titlesEnabled,
  rec,
  mc,
  onChangeSeed,
  onInspectPath,
  onJumpToTab,
}: SimulationStoryTabProps) {
  const [stage, setStage] = useState<StoryStage>(1);
  const [showFormula, setShowFormula] = useState(false);
  const [shockKind, setShockKind] = useState<"bist" | "pay">("bist");
  const [topView, setTopView] = useState<"wealth" | "saving" | "allocation">("saving");

  const ink = dark ? "#F1F5F9" : "#0F172A";
  const muted = dark ? "#94A3B8" : "#64748B";
  const grid = dark ? "#1E293B" : "#EDF0F5";
  const accent = dark ? "#34D399" : "#059669";
  const blue = dark ? "#60A5FA" : "#2563EB";
  const violet = dark ? "#A78BFA" : "#7C3AED";
  const red = dark ? "#F87171" : "#DC2626";
  const hoverBg = dark ? "#11151D" : "#FFFFFF";
  const hoverBorder = dark ? "#232B3A" : "#DCE2EC";
  const colors = dark ? RANK_COLORS_DARK : RANK_COLORS_LIGHT;

  const totalPay = household.income + household.partner_income;
  const serviceYears = Math.max(0, household.retire_age - household.service_start_age);
  const effectivePensionPct = Math.min(market.accrual_cap, market.accrual * serviceYears) * market.pensionable_share;
  const peakPay =
    rec?.career_path && rec.career_path.length > 0
      ? rec.career_path[rec.career_path.length - 1].pay
      : totalPay;
  const logMu = Math.log(1 + market.equity_mean) - (market.equity_vol ** 2) / 2;
  const top3 = mc?.top3 ?? [];

  function baseLineLayout(ySuffix: string, yRange?: number[]): PlotlyLayout {
    return {
      height: 330,
      margin: { l: 56, r: 16, t: 34, b: 46 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "Inter, system-ui, sans-serif", color: ink, size: 12 },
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
        automargin: true,
        ...(yRange ? { range: yRange } : { rangemode: "tozero" }),
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
        ticks: "outside",
        ticklen: 5,
        tickcolor: "rgba(0,0,0,0)",
      },
    };
  }

  function retireMark(minA: number, maxA: number, text: string) {
    if (household.retire_age <= minA || household.retire_age >= maxA) return {};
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
          line: { color: muted, width: 1.1, dash: "dot" },
        },
      ],
      annotations: [
        {
          x: household.retire_age,
          y: 0.98,
          xref: "x",
          yref: "paper",
          text,
          showarrow: false,
          xanchor: "left",
          yanchor: "top",
          xshift: 6,
          font: { size: 11, color: muted },
        },
      ],
    };
  }

  const stage1Chart = useMemo(() => {
    const rb = rec?.bands;
    if (!rb?.income_p50 || !rb.income_p5 || !rb.income_p95) return null;
    const ages = rb.ages.slice(0, rb.income_p50.length);
    const blueFill = dark ? "rgba(96,165,250,0.16)" : "rgba(37,99,235,0.10)";
    const traces: PlotlyTrace[] = [
      { type: "scatter", mode: "lines", name: "5th", x: ages, y: rb.income_p5, line: { width: 0 }, showlegend: false, hovertemplate: "5th pct: %{y:,.0f}k<extra></extra>" },
      { type: "scatter", mode: "lines", name: "Income 90% band", x: ages, y: rb.income_p95, fill: "tonexty", fillcolor: blueFill, line: { width: 0 }, hovertemplate: "95th pct: %{y:,.0f}k<extra></extra>" },
      { type: "scatter", mode: "lines", name: "Career pay & 5510 pension", x: ages, y: rb.income_p50, line: { color: blue, width: 2.6 }, hovertemplate: "<b>Income: %{y:,.0f}k TL</b><extra></extra>" },
      { type: "scatter", mode: "lines", name: "Essential bills (TÜİK + home)", x: ages, y: rb.need, line: { color: ink, width: 1.7, dash: "dash" }, hovertemplate: "Bills: %{y:,.0f}k TL<extra></extra>" },
    ];
    if (payActive.path && rec?.career_path?.length) {
      traces.push({
        type: "scatter",
        mode: "lines",
        name: "Old +1%/yr assumption",
        x: rec.career_path.map((pt) => pt.age),
        y: rec.career_path.map((pt) => pt.pay_grow_1pct),
        line: { color: muted, width: 1.3, dash: "dot" },
        hovertemplate: "Old +1%/yr: %{y:,.0f}k TL<extra></extra>",
      });
    }
    return {
      data: traces,
      layout: { ...baseLineLayout("k TL"), ...retireMark(ages[0], ages[ages.length - 1], `5510 Pension (${household.retire_age})`) },
    };
  }, [rec, dark, household.retire_age, payActive.path]);

  const stage2Chart = useMemo(() => {
    if (!mc?.histograms) return null;
    if (shockKind === "bist") {
      const eq = mc.histograms.equity_returns;
      return buildStoryHist(eq, {
        dark,
        color: blue,
        xFormatter: (e) => e * 100,
        xSuffix: "%",
        xTitle: "Real annual BIST 100 return (%)",
        hoverUnit: "%",
        refLines: [
          { value: 0, color: muted, dash: "dot" },
          { value: eq.mean, color: accent, dash: "dash" },
        ],
      });
    }
    return buildStoryHist(mc.histograms.income_shocks, {
      dark,
      color: violet,
      xFormatter: (e) => e,
      xSuffix: "×",
      xTitle: "Annual pay shock multiplier (1.0× = expected pay)",
      hoverUnit: "×",
      refLines: [{ value: 1.0, color: muted, dash: "dot" }],
    });
  }, [mc, shockKind, dark]);

  const stage3Chart = useMemo(() => {
    if (top3.length === 0) return null;
    const first = top3[0].bands;
    const stepAges = first.ages.slice(0, first.need.length);
    const traces: PlotlyTrace[] = [];

    if (topView === "saving") {
      const workAges = stepAges.filter((a) => a < household.retire_age);
      let maxS = 35;
      top3.forEach((item, idx) => {
        const rates = deriveSavingRateByAge(item.bands, household.retire_age, item.saving_rate ?? 0)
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
            color: colors[idx],
            width: idx === 0 ? 4 : 2.3,
            dash: idx === 0 ? "solid" : idx === 1 ? "dash" : "dot",
          },
          hovertemplate: `<b>#${item.rank} (${formatGlide(item.glide_start)})</b>: save %{y:.1f}% of pay<extra></extra>`,
        });
      });
      return { data: traces, layout: baseLineLayout("%", [0, Math.min(100, Math.ceil(maxS / 10) * 10 + 5)]) };
    }

    if (topView === "allocation") {
      const emeraldFill = dark ? "rgba(52,211,153,0.34)" : "rgba(5,150,105,0.24)";
      const bondFill = dark ? "rgba(96,165,250,0.22)" : "rgba(59,130,246,0.16)";
      const w1 = top3[0].bands.equity_weight ?? [];
      const stocks1 = w1.map((w) => Math.round(w * 1000) / 10);
      const bonds1 = stocks1.map((s) => Math.round((100 - s) * 10) / 10);
      traces.push({
        type: "scatter",
        mode: "lines",
        name: `#1 Stocks % (${formatGlide(top3[0].glide_start)})`,
        x: stepAges,
        y: stocks1,
        stackgroup: "alloc",
        line: { color: colors[0], width: 2.2 },
        fillcolor: emeraldFill,
        hovertemplate: "<b>#1 Stocks: %{y:.0f}%</b><extra></extra>",
      });
      traces.push({
        type: "scatter",
        mode: "lines",
        name: "#1 Bonds %",
        x: stepAges,
        y: bonds1,
        stackgroup: "alloc",
        line: { color: blue, width: 1.5 },
        fillcolor: bondFill,
        hovertemplate: "#1 Bonds: %{y:.0f}%<extra></extra>",
      });
      return {
        data: traces,
        layout: { ...baseLineLayout("%", [0, 100]), ...retireMark(stepAges[0], stepAges[stepAges.length - 1], `Retire (${household.retire_age})`) },
      };
    }

    top3.forEach((item, idx) => {
      const sched = describeSavingScheduleLive(
        item.saving_kind,
        item.saving_params,
        item.bands.saving_rate_by_age?.[0] ?? item.saving_rate,
        household
      );
      traces.push({
        type: "scatter",
        mode: "lines",
        name: `#${item.rank} ${sched.compact} · ${formatGlide(item.glide_start)}`,
        x: item.bands.ages,
        y: item.bands.wealth_p50.map((v) => v / 1000),
        line: { color: colors[idx], width: idx === 0 ? 3 : 2.1 },
        hovertemplate: `#${item.rank} Median: %{y:,.2f}M TL<extra></extra>`,
      });
    });
    return {
      data: traces,
      layout: { ...baseLineLayout("M TL"), ...retireMark(first.ages[0], first.ages[first.ages.length - 1], `Retire (${household.retire_age})`) },
    };
  }, [top3, topView, dark, colors, household.retire_age]);

  const stage4Chart = useMemo(() => {
    if (!mc?.sample_paths) return null;
    const ages = mc.sample_paths.ages;
    const toM = (arr: number[]) => arr.map((v) => v / 1000);
    const sampleStroke = dark ? "rgba(148,163,184,0.24)" : "rgba(100,116,139,0.22)";
    const traces: PlotlyTrace[] = [];
    let legendShown = false;

    for (const sp of mc.sample_paths.paths) {
      if (sp.tag !== "sample") continue;
      traces.push({
        type: "scatter",
        mode: "lines",
        name: "Sample real paths",
        meta: { pathIdx: sp.path_idx },
        showlegend: !legendShown,
        x: ages,
        y: toM(sp.wealth),
        line: { color: sampleStroke, width: 1.3 },
        hovertemplate: `Path #${sp.path_idx} · Age %{x}: %{y:,.2f}M TL<br><i>Click to open details</i><extra></extra>`,
      });
      legendShown = true;
    }

    const styles: Record<"p5" | "median" | "p95", { name: string; color: string; width: number }> = {
      p5: { name: `p5 Tough (#${mc.sample_paths.highlights.p5_idx})`, color: red, width: 2.5 },
      median: { name: `Median (#${mc.sample_paths.highlights.median_idx})`, color: accent, width: 3 },
      p95: { name: `p95 Strong (#${mc.sample_paths.highlights.p95_idx})`, color: blue, width: 2.3 },
    };
    for (const tag of ["p95", "p5", "median"] as const) {
      const sp = mc.sample_paths.paths.find((p) => p.tag === tag);
      if (!sp) continue;
      const st = styles[tag];
      traces.push({
        type: "scatter",
        mode: "lines",
        name: st.name,
        meta: { pathIdx: sp.path_idx },
        x: ages,
        y: toM(sp.wealth),
        line: { color: st.color, width: st.width },
        hovertemplate: `<b>${st.name}</b><br>Age %{x}: %{y:,.2f}M TL<br><i>Click to open details</i><extra></extra>`,
      });
    }

    return {
      data: traces,
      layout: {
        ...baseLineLayout("M TL"),
        hovermode: "closest" as const,
        hoverdistance: 28,
        ...retireMark(ages[0], ages[ages.length - 1], `Retire (${household.retire_age})`),
      },
    };
  }, [mc, dark, household.retire_age]);

  function handleClickPath(pt: PlotlyClickPoint) {
    const meta = pt.data?.meta as { pathIdx?: number } | undefined;
    if (meta && typeof meta.pathIdx === "number") {
      const age = Number(pt.x);
      onInspectPath(meta.pathIdx, Number.isFinite(age) ? Math.round(age) : null);
    }
  }

  function changeStage(next: StoryStage) {
    setStage(next);
    setShowFormula(false);
  }

  return (
    <div className="rw-body rw-stack">
      {/* Compact 4-Step Story Bar */}
      <div className="rw-story-pills" role="tablist" aria-label="Simulation walkthrough steps">
        {STAGES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={stage === s.id}
            className={`rw-story-pill ${stage === s.id ? "is-active" : ""} ${s.id < stage ? "is-done" : ""}`}
            onClick={() => changeStage(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Focused Stage Panel */}
      <div className="rw-story-panel">
        {stage === 1 && (
          <>
            <div className="rw-story-head">
              <div>
                <h2>Step 1 · How lifetime income &amp; essential bills are formed</h2>
                <p>
                  The simulator projects real pay along the career scale ({payActive.name}),
                  calculates the Law 5510 pension from career-average pay, and compares it against
                  household-sized TÜİK bills.
                </p>
              </div>
              <button
                type="button"
                className={`rw-chip ${showFormula ? "is-active" : ""}`}
                onClick={() => setShowFormula((v) => !v)}
              >
                {showFormula ? "Hide equations" : "Eq. 2 & 4"}
              </button>
            </div>

            <div className="rs-stat-trio">
              <div>
                <span>Starting pay</span>
                <strong>{formatYearlyMoney(totalPay)} / yr</strong>
                <small>{formatPerMonth(totalPay)} / mo</small>
              </div>
              <div>
                <span>Peak pay (age {household.retire_age - 1})</span>
                <strong>{formatYearlyMoney(peakPay)} / yr</strong>
                <small>{payActive.path === "teacher" && titlesEnabled ? "Law 657 + titles" : payActive.name}</small>
              </div>
              <div>
                <span>5510 Pension (age {household.retire_age})</span>
                <strong>{rec?.pension_info ? `${formatYearlyMoney(rec.pension_info.pension)} / yr` : "—"}</strong>
                <small>{formatPct(effectivePensionPct)} of career avg ({serviceYears} yrs)</small>
              </div>
            </div>

            {stage1Chart ? (
              <PlotlyChart data={stage1Chart.data} layout={stage1Chart.layout} ariaLabel="Income and bills step" />
            ) : (
              <div className="lp-skeleton" />
            )}

            {showFormula && (
              <div className="rs-detail-drawer-inline">
                <StandardFormula id="income" />
                <StandardFormula id="pension" />
              </div>
            )}
          </>
        )}

        {stage === 2 && (
          <>
            <div className="rw-story-head">
              <div>
                <h2>Step 2 · Drawing {nPaths.toLocaleString("en-US")} random market &amp; pay futures</h2>
                <p>
                  Every strategy faces the exact same {nPaths.toLocaleString("en-US")} lognormal
                  BIST 100 return paths and annual pay shocks (common random numbers), then is
                  verified on unseen fresh futures.
                </p>
              </div>
              <div className="rw-story-actions">
                <button
                  type="button"
                  className="rw-chip"
                  onClick={() => onChangeSeed(((seed * 1103515245 + 12345) >>> 0) % 100000)}
                >
                  New seed ({seed})
                </button>
                <button
                  type="button"
                  className={`rw-chip ${showFormula ? "is-active" : ""}`}
                  onClick={() => setShowFormula((v) => !v)}
                >
                  {showFormula ? "Hide equation" : "Eq. 3"}
                </button>
              </div>
            </div>

            <div className="rs-stat-trio">
              <div>
                <span>BIST 100 real return</span>
                <strong>{formatPct(market.equity_mean)} mean · {formatPct(market.equity_vol)} vol</strong>
                <small>Jensen log-drift μ = {(logMu * 100).toFixed(2)}%</small>
              </div>
              <div>
                <span>Safe DİBS bonds</span>
                <strong>{formatPct(market.safe_return)} / yr real</strong>
                <small>Fixed risk-free asset</small>
              </div>
              <div>
                <span>Pay shock vol σ_Y</span>
                <strong>{(payActive.shock_vol * 100).toFixed(1)}% / yr</strong>
                <small>Search seed {seed} → Fresh {rec?.search.fresh_seed ?? seed + 1000003}</small>
              </div>
            </div>

            <div className="lp-mini-toggle" role="group" aria-label="Shock histogram switch">
              <button type="button" aria-pressed={shockKind === "bist"} onClick={() => setShockKind("bist")}>
                BIST 100 Returns
              </button>
              <button type="button" aria-pressed={shockKind === "pay"} onClick={() => setShockKind("pay")}>
                Pay Shocks
              </button>
            </div>

            {stage2Chart ? (
              <PlotlyChart data={stage2Chart.data} layout={stage2Chart.layout} ariaLabel="Simulated shock distribution" />
            ) : (
              <div className="lp-skeleton" />
            )}

            {showFormula && (
              <div className="rs-detail-drawer-inline">
                <StandardFormula id="returns" />
              </div>
            )}
          </>
        )}

        {stage === 3 && (
          <>
            <div className="rw-story-head">
              <div>
                <h2>Step 3 · Competing {rec?.search.n_candidates ?? 80} rules &amp; selecting the Top 3</h2>
                <p>
                  Three saving families (Steady, Step-up ramp, Surplus buffer) &times; 5 stock glide
                  paths are evaluated. Rules breaching the {formatPct(maxShortShare)} shortfall cap
                  are cut; the highest CRRA utility among{" "}
                  <strong>{rec?.search.n_feasible ?? 0} feasible rules</strong> wins.
                </p>
              </div>
              <div className="rw-story-actions">
                <button type="button" className="rw-chip" onClick={() => onJumpToTab("top3")}>
                  Open full 80-rule search &rarr;
                </button>
                <button
                  type="button"
                  className={`rw-chip ${showFormula ? "is-active" : ""}`}
                  onClick={() => setShowFormula((v) => !v)}
                >
                  {showFormula ? "Hide equations" : "Eq. 5–7"}
                </button>
              </div>
            </div>

            {/* Clear Winner Explanation Banner + 3 Saving Family Key */}
            {top3[0] && (() => {
              const winSched = describeSavingScheduleLive(
                top3[0].saving_kind,
                top3[0].saving_params,
                top3[0].bands.saving_rate_by_age?.[0] ?? top3[0].saving_rate,
                household
              );
              const sameSavingAsRank2 =
                Boolean(top3[1]) &&
                top3[0].saving_kind === top3[1].saving_kind &&
                JSON.stringify(top3[0].saving_params ?? {}) === JSON.stringify(top3[1].saving_params ?? {});
              return (
                <div className="rw-winner-callout">
                  <div className="rw-winner-main">
                    <span className="adv-tag-accent">★ #1 Winner</span>
                    <strong>
                      {savingKindLabel(top3[0].saving_kind)}: {winSched.headline}
                    </strong>
                    <span className="rw-winner-sub">
                      &middot; {winSched.detail} &middot; Stocks {formatGlide(top3[0].glide_start)} (
                      {Math.round(Math.min(1, Math.max(0, (top3[0].glide_start - household.age) / 100)) * 100)}
                      % stocks now)
                    </span>
                  </div>
                  {topView === "saving" && sameSavingAsRank2 && (
                    <div className="rw-winner-note">
                      #1 and #2 share the exact same saving curve (dashed blue over green) and differ
                      only in their stock share ({formatGlide(top3[0].glide_start)} vs.{" "}
                      {formatGlide(top3[1].glide_start)}) &mdash;{" "}
                      <button
                        type="button"
                        className="lp-link-btn"
                        onClick={() => setTopView("allocation")}
                      >
                        view Allocation %
                      </button>{" "}
                      to see the split.
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="rw-family-key">
              <div>
                <strong>Steady</strong>
                <span>Fixed % of pay every working year (0%–30%)</span>
              </div>
              <div>
                <strong>Step-up (Ramp)</strong>
                <span>Starts low at career start (age {household.service_start_age}), rises linearly to retirement</span>
              </div>
              <div>
                <strong>Surplus</strong>
                <span>Saves a % of pay left over after essential bills</span>
              </div>
            </div>

            <div className="rs-chart-controls">
              <div className="lp-mini-toggle" role="group" aria-label="Top 3 focus">
                <button type="button" aria-pressed={topView === "saving"} onClick={() => setTopView("saving")}>
                  Saving Rate (%)
                </button>
                <button type="button" aria-pressed={topView === "allocation"} onClick={() => setTopView("allocation")}>
                  Allocation % (100% Stacked)
                </button>
                <button type="button" aria-pressed={topView === "wealth"} onClick={() => setTopView("wealth")}>
                  Wealth (p50)
                </button>
              </div>
              <span className="rw-chart-meta">
                γ={scoreCfg.gamma.toFixed(1)}, β={scoreCfg.beta.toFixed(2)}, λ={scoreCfg.bequest_weight.toFixed(1)}
              </span>
            </div>

            {stage3Chart ? (
              <PlotlyChart data={stage3Chart.data} layout={stage3Chart.layout} ariaLabel="Top 3 policies comparison" />
            ) : (
              <div className="lp-skeleton" />
            )}

            {showFormula && (
              <div className="rs-detail-drawer-inline">
                <StandardFormula id="policy" />
                <StandardFormula id="crra" />
                <StandardFormula id="grid" />
              </div>
            )}
          </>
        )}

        {stage === 4 && (
          <>
            <div className="rw-story-head">
              <div>
                <h2>Step 4 · Watching real simulated lifetimes unfold</h2>
                <p>
                  Here are 25 real lifetimes under the winning plan on unseen futures.{" "}
                  <strong>Click any trajectory line</strong> to slide open its year-by-year returns,
                  budget equation proof, and full ledger.
                </p>
              </div>
              <div className="rw-story-actions">
                <button type="button" className="rw-chip" onClick={() => onJumpToTab("mc")}>
                  Open full Monte Carlo Lab &rarr;
                </button>
                <button
                  type="button"
                  className={`rw-chip ${showFormula ? "is-active" : ""}`}
                  onClick={() => setShowFormula((v) => !v)}
                >
                  {showFormula ? "Hide equation" : "Eq. 1"}
                </button>
              </div>
            </div>

            {stage4Chart ? (
              <PlotlyChart
                data={stage4Chart.data}
                layout={stage4Chart.layout}
                ariaLabel="Clickable real simulated lifetimes"
                onPointClick={handleClickPath}
              />
            ) : (
              <div className="lp-skeleton" />
            )}

            {mc && (
              <div className="rs-path-launch-bar">
                <span className="rw-click-hint">Click a line above or jump straight to a path:</span>
                <div className="rw-highlight-btns">
                  {(
                    [
                      ["min_idx", "Worst"],
                      ["p5_idx", "p5 Tough"],
                      ["median_idx", "Median"],
                      ["p95_idx", "p95 Strong"],
                      ["max_idx", "Best"],
                    ] as const
                  ).map(([k, lbl]) => {
                    const idx = mc.sample_paths.highlights[k];
                    return (
                      <button
                        key={k}
                        type="button"
                        className="rw-chip"
                        onClick={() => onInspectPath(idx, household.retire_age)}
                      >
                        {lbl} <small>#{idx}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showFormula && (
              <div className="rs-detail-drawer-inline">
                <StandardFormula id="budget" />
              </div>
            )}
          </>
        )}

        {/* Calm Next / Previous Navigation Inside the Workbench */}
        <div className="rw-story-foot">
          {stage > 1 ? (
            <button type="button" className="lp-btn lp-btn-outline" onClick={() => changeStage((stage - 1) as StoryStage)}>
              &larr; {STAGES[stage - 2].label}
            </button>
          ) : (
            <span className="rw-chart-meta">Adjust any slider on the left rail to watch this step update live.</span>
          )}

          {stage < 4 ? (
            <button type="button" className="lp-primary-btn" onClick={() => changeStage((stage + 1) as StoryStage)}>
              Next: {STAGES[stage].label} &rarr;
            </button>
          ) : (
            <button type="button" className="lp-primary-btn" onClick={() => onJumpToTab("theory")}>
              Next: Stress Tests &amp; Sources &rarr;
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
