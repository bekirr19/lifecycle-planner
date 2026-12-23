import { useEffect, useMemo, useRef, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { fetchExampleHouseholds, fetchRecommendation, runSimulation, validateHousehold } from "./api";
import { PlotlyChart } from "./components/PlotlyChart";
import { RecommendationCard } from "./components/RecommendationCard";
import { RuleComparisonChart } from "./components/RuleComparisonChart";
import {
  buildAssumptionRows,
  formatMoney,
  formatPct,
  formatYearlyMoney,
  householdsMatch,
  monthlyToYearly,
  SourceKind,
  yearlyToMonthly,
} from "./format";
import { ExplainProvider } from "./research/Explain";
import { loadShared, PAY_SCENARIOS, saveShared } from "./shared";
import {
  BASE_RULE_META,
  CustomRuleParams,
  DEFAULT_HOUSEHOLD,
  ExampleHousehold,
  FALLBACK_EXAMPLE,
  Household,
  PayScenarioId,
  RecommendResponse,
  RULE_ORDER,
  RuleId,
  SimulateResponse,
} from "./types";

const INITIAL_CUSTOM_RULE: CustomRuleParams = {
  saving_rate: 0.2,
  equity_share: 0.7,
  withdrawal_rate: 0.05,
};

const SOURCE_LABELS: Record<SourceKind, string> = {
  user: "Your input",
  published: "Published / calculator",
  review: "Assumption — advisor review",
  setting: "Simulation setting",
};

export function App() {
  const [dark, setDark] = useState<boolean>(() =>
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-color-scheme: dark)").matches
  );
  const [examples, setExamples] = useState<ExampleHousehold[]>([FALLBACK_EXAMPLE]);
  const [activePresetKey, setActivePresetKey] = useState<string>(() => loadShared()?.presetKey ?? "teacher");
  const [household, setHousehold] = useState<Household>(
    () => loadShared()?.household ?? DEFAULT_HOUSEHOLD
  );
  const [selectedRule, setSelectedRule] = useState<RuleId>("steady");
  const [customRule, setCustomRule] = useState<CustomRuleParams>(INITIAL_CUSTOM_RULE);
  const [payScenario, setPayScenario] = useState<PayScenarioId>(
    () => loadShared()?.payScenario ?? "career"
  );
  const [seed, setSeed] = useState<number>(2026);
  const [nPaths, setNPaths] = useState<number>(1000);
  const [data, setData] = useState<SimulateResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<SourceKind | "all">("all");
  const abortRef = useRef<AbortController | null>(null);
  const [rec, setRec] = useState<RecommendResponse | null>(null);
  const [recLoading, setRecLoading] = useState<boolean>(false);
  const [recError, setRecError] = useState<string | null>(null);
  const recAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    let active = true;
    void fetchExampleHouseholds().then((list) => {
      if (!active) return;
      setExamples(list);
      if (loadShared()) return; // keep the family the user was looking at
      setActivePresetKey(list[0].key);
      setHousehold(list[0].household);
      setPayScenario(list[0].pay_scenario);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => saveShared({ household, payScenario, presetKey: activePresetKey }),
    [household, payScenario, activePresetKey]
  );

  const validationError = useMemo(() => validateHousehold(household), [household]);

  useEffect(() => {
    if (validationError) {
      setError(validationError);
      setLoading(false);
      return;
    }

    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);

      runSimulation(
        {
          household,
          custom_rule: customRule,
          pay_scenario: payScenario,
          seed,
          n_paths: nPaths,
        },
        controller.signal
      )
        .then((res) => {
          setData(res);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setLoading(false);
          if (err instanceof TypeError) {
            setError(
              "Cannot reach the FastAPI simulator. Start it with: uvicorn api.main:app --reload"
            );
          } else {
            setError(err instanceof Error ? err.message : "Simulation request failed.");
          }
        });
    }, 180);

    return () => window.clearTimeout(timer);
  }, [household, customRule, payScenario, seed, nPaths, validationError]);

  // The recommendation does not depend on the custom rule, so slider moves do not rerun it.
  useEffect(() => {
    if (validationError) {
      setRecLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      recAbortRef.current?.abort();
      const controller = new AbortController();
      recAbortRef.current = controller;
      setRecLoading(true);
      setRecError(null);
      fetchRecommendation(
        { household, pay_scenario: payScenario, seed, n_paths: nPaths },
        controller.signal
      )
        .then((res) => {
          setRec(res);
          setRecLoading(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setRecLoading(false);
          setRecError(err instanceof Error ? err.message : "Recommendation request failed.");
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [household, payScenario, seed, nPaths, validationError]);

  const activePreset = useMemo(
    () => examples.find((e) => e.key === activePresetKey) ?? null,
    [examples, activePresetKey]
  );

  const isPresetMatched =
    activePreset !== null && householdsMatch(household, activePreset.household);

  function selectPreset(preset: ExampleHousehold) {
    setActivePresetKey(preset.key);
    setHousehold({ ...preset.household });
    setPayScenario(preset.pay_scenario);
  }

  function updateHouseholdField<K extends keyof Household>(key: K, raw: string) {
    const parsed = Number(raw);
    const val = Number.isFinite(parsed) ? parsed : 0;
    const next =
      key === "age" || key === "service_start_age" || key === "retire_age" || key === "children"
        ? Math.round(val)
        : val;
    setHousehold((prev) => ({ ...prev, [key]: next }));
  }

  // Pay fields are typed per month; the household state (and the API) stay yearly.
  function updateMonthlyPay(key: "income" | "partner_income", raw: string) {
    const parsed = Number(raw);
    const monthly = Number.isFinite(parsed) ? parsed : 0;
    setHousehold((prev) => ({ ...prev, [key]: monthlyToYearly(monthly) }));
  }

  function updateCustomRule<K extends keyof CustomRuleParams>(key: K, pctValue: number) {
    setCustomRule((prev) => ({ ...prev, [key]: pctValue / 100 }));
    setSelectedRule("custom");
  }

  function drawNewFutures() {
    setSeed((prev) => ((prev * 1103515245 + 12345) >>> 0) % 100000);
  }

  const activeResult = data?.rules[selectedRule] ?? null;

  const { wealthChart, spendChart, shortChart } = useMemo(() => {
    if (!activeResult) {
      return { wealthChart: null, spendChart: null, shortChart: null };
    }
    const ink = dark ? "#E5EAF1" : "#142033";
    const muted = dark ? "#98A3B5" : "#5A6578";
    const grid = dark ? "#2B3646" : "#DCE2EB";
    const accent = dark ? "#5CC29C" : "#1D6A55";
    const bandOuter = dark ? "rgba(92,194,156,0.16)" : "rgba(29,106,85,0.13)";
    const bandInner = dark ? "rgba(92,194,156,0.34)" : "rgba(29,106,85,0.28)";
    const bad = dark ? "#F07178" : "#B3262E";
    const phaseFill = dark ? "rgba(148,163,184,0.08)" : "rgba(20,32,51,0.05)";
    const hoverBg = dark ? "#151D28" : "#FFFFFF";

    const xs = activeResult.ages;
    const stepCount = activeResult.need.length;
    const xc = xs.slice(0, stepCount);
    const minAge = xs[0];
    const maxWealthAge = xs[xs.length - 1];
    const maxStepAge = xc[xc.length - 1];

    const makePhase = (xEnd: number) => {
      if (household.retire_age < minAge || household.retire_age >= xEnd) {
        return { shapes: [], annotations: [] };
      }
      return {
        shapes: [
          {
            type: "rect",
            xref: "x",
            yref: "paper",
            x0: household.retire_age,
            x1: xEnd,
            y0: 0,
            y1: 1,
            fillcolor: phaseFill,
            line: { width: 0 },
            layer: "below",
          },
        ],
        annotations: [
          {
            x: household.retire_age + 0.6,
            y: 0.98,
            xref: "x",
            yref: "paper",
            text: `Retired from ${household.retire_age}`,
            showarrow: false,
            xanchor: "left",
            yanchor: "top",
            font: { size: 11, color: muted },
          },
        ],
      };
    };

    const baseFont = {
      family: "Schibsted Grotesk, Helvetica Neue, Arial, sans-serif",
      color: ink,
      size: 12,
    };

    const wealthPhase = makePhase(maxWealthAge);
    const wealthTraces: PlotlyTrace[] = [
      {
        type: "scatter",
        mode: "lines",
        name: "5th pct",
        x: xs,
        y: activeResult.wealth_p5.map((v) => v / 1000),
        line: { width: 0 },
        showlegend: false,
        hovertemplate: "5th pct: %{y:,.2f}M TL<extra></extra>",
      },
      {
        type: "scatter",
        mode: "lines",
        name: "90% of futures (p5–p95)",
        x: xs,
        y: activeResult.wealth_p95.map((v) => v / 1000),
        fill: "tonexty",
        fillcolor: bandOuter,
        line: { width: 0 },
        hovertemplate: "95th pct: %{y:,.2f}M TL<extra></extra>",
      },
      {
        type: "scatter",
        mode: "lines",
        name: "25th pct",
        x: xs,
        y: activeResult.wealth_p25.map((v) => v / 1000),
        line: { width: 0 },
        showlegend: false,
        hovertemplate: "25th pct: %{y:,.2f}M TL<extra></extra>",
      },
      {
        type: "scatter",
        mode: "lines",
        name: "Middle half (p25–p75)",
        x: xs,
        y: activeResult.wealth_p75.map((v) => v / 1000),
        fill: "tonexty",
        fillcolor: bandInner,
        line: { width: 0 },
        hovertemplate: "75th pct: %{y:,.2f}M TL<extra></extra>",
      },
      {
        type: "scatter",
        mode: "lines",
        name: "Median future",
        x: xs,
        y: activeResult.wealth_p50.map((v) => v / 1000),
        line: { color: accent, width: 2.6 },
        hovertemplate: "<b>Median: %{y:,.2f}M TL</b><extra></extra>",
      },
    ];
    const wealthLayout: PlotlyLayout = {
      height: 335,
      margin: { l: 74, r: 16, t: 38, b: 44 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: baseFont,
      hovermode: "x unified",
      hoverlabel: { bgcolor: hoverBg, bordercolor: grid, font: { color: ink, size: 12 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: 1.13, xanchor: "left", yanchor: "bottom" },
      xaxis: {
        title: { text: "Age", font: { size: 12, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
        range: [minAge, maxWealthAge],
      },
      yaxis: {
        ticksuffix: "M TL",
        rangemode: "tozero",
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
      },
      shapes: wealthPhase.shapes,
      annotations: wealthPhase.annotations,
    };

    const stepPhase = makePhase(maxStepAge);
    const spendTraces: PlotlyTrace[] = [
      {
        type: "scatter",
        mode: "lines",
        name: "Spending need",
        x: xc,
        y: activeResult.need,
        line: { color: ink, width: 1.8, dash: "dash" },
        hovertemplate: "Need: %{y:,.0f}k TL<extra></extra>",
      },
      {
        type: "scatter",
        mode: "lines",
        name: "Median spending",
        x: xc,
        y: activeResult.consumption_median,
        line: { color: accent, width: 2.5 },
        hovertemplate: "<b>Median spending: %{y:,.0f}k TL</b><extra></extra>",
      },
    ];
    const spendLayout: PlotlyLayout = {
      height: 270,
      margin: { l: 74, r: 12, t: 38, b: 44 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: baseFont,
      hovermode: "x unified",
      hoverlabel: { bgcolor: hoverBg, bordercolor: grid, font: { color: ink, size: 12 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: 1.16, xanchor: "left", yanchor: "bottom" },
      xaxis: {
        title: { text: "Age", font: { size: 12, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
        range: [minAge, maxStepAge],
      },
      yaxis: {
        ticksuffix: "k TL",
        rangemode: "tozero",
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
      },
      shapes: stepPhase.shapes,
      annotations: stepPhase.annotations,
    };

    const shortTraces: PlotlyTrace[] = [
      {
        type: "bar",
        name: "Futures below need",
        x: xc,
        y: activeResult.share_short_by_age.map((v) => v * 100),
        marker: { color: bad, opacity: 0.88 },
        hovertemplate: "Age %{x}: %{y:.1f}% falling short<extra></extra>",
      },
    ];
    const maxShortPct = Math.max(
      10,
      ...activeResult.share_short_by_age.map((v) => v * 100)
    );
    const shortLayout: PlotlyLayout = {
      height: 270,
      margin: { l: 50, r: 12, t: 38, b: 44 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: baseFont,
      hovermode: "x",
      hoverlabel: { bgcolor: hoverBg, bordercolor: grid, font: { color: ink, size: 12 } },
      showlegend: false,
      xaxis: {
        title: { text: "Age", font: { size: 12, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
        range: [minAge - 0.5, maxStepAge + 0.5],
      },
      yaxis: {
        ticksuffix: "%",
        range: [0, Math.min(105, Math.ceil(maxShortPct / 10) * 10 + 5)],
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
      },
      shapes: stepPhase.shapes,
      annotations: stepPhase.annotations,
    };

    return {
      wealthChart: { data: wealthTraces, layout: wealthLayout },
      spendChart: { data: spendTraces, layout: spendLayout },
      shortChart: { data: shortTraces, layout: shortLayout },
    };
  }, [activeResult, dark, household.retire_age]);

  const assumptionRows = useMemo(() => {
    if (!data) return [];
    return buildAssumptionRows({
      household,
      activePreset,
      market: data.market,
      payScenarioId: payScenario,
      payScenario: data.pay_scenario,
      scoreConfig: data.score_config,
      nPaths: data.n_paths,
      seed: data.seed,
    });
  }, [data, household, activePreset, payScenario]);

  const filteredAssumptions = useMemo(
    () =>
      sourceFilter === "all"
        ? assumptionRows
        : assumptionRows.filter((row) => row.source === sourceFilter),
    [assumptionRows, sourceFilter]
  );

  const comparisonBest = useMemo(() => {
    if (!data) return null;
    const summaries = RULE_ORDER.map((id) => data.rules[id].summary);
    return {
      retMed: Math.max(...summaries.map((s) => s.median_wealth_at_retirement)),
      ret5: Math.max(...summaries.map((s) => s.p5_wealth_at_retirement)),
      cons: Math.max(...summaries.map((s) => s.mean_consumption)),
      yrs: Math.min(...summaries.map((s) => s.mean_shortfall_years)),
      pAny: Math.min(...summaries.map((s) => s.share_paths_short)),
      end: Math.max(...summaries.map((s) => s.median_wealth_at_end)),
      ce: Math.max(...summaries.map((s) => s.draft_ce ?? -Infinity)),
    };
  }, [data]);

  const wealthTakeaway = useMemo(() => {
    if (!activeResult) return "";
    const retIdx = Math.min(activeResult.need.length, Math.max(0, household.retire_age - household.age));
    if (household.retire_age <= household.age) {
      return `Already retired: savings fund withdrawals starting at age ${household.age}.`;
    }
    const endAge = activeResult.ages[activeResult.need.length - 1];
    return `Savings grow until retirement: at ${household.retire_age} they reach ${formatMoney(
      activeResult.wealth_p50[retIdx]
    )} in a typical future (${formatMoney(activeResult.wealth_p5[retIdx])} in a bad 1-in-20 future). After ${household.retire_age} the family lives on the pension plus 4% of savings a year, so ${formatMoney(
      activeResult.wealth_p50[activeResult.wealth_p50.length - 1]
    )} is still left at ${endAge}. Dark band: middle half of futures; light band: 90% of futures.`;
  }, [activeResult, household.age, household.retire_age]);

  const spendTakeaway = useMemo(() => {
    if (!activeResult) return "";
    const gapYears = activeResult.consumption_median.filter(
      (c, i) => c < activeResult.need[i] - 1e-9
    ).length;
    if (gapYears === 0) {
      return "In a typical future, spending covers the need every year.";
    }
    return `In a typical future, spending is below need in ${gapYears} of ${activeResult.need.length} years.`;
  }, [activeResult]);

  const shortTakeaway = useMemo(() => {
    if (!activeResult) return "";
    if (activeResult.summary.share_paths_short === 0) {
      return "Under this rule, no simulated future falls short.";
    }
    let worstIdx = 0;
    activeResult.share_short_by_age.forEach((v, i) => {
      if (v > activeResult.share_short_by_age[worstIdx]) worstIdx = i;
    });
    const worstAge = activeResult.ages[worstIdx];
    return `${formatPct(
      activeResult.summary.share_paths_short
    )} of futures fall short at least once. Peak shortfall risk is at age ${worstAge} (${formatPct(
      activeResult.share_short_by_age[worstIdx]
    )}).`;
  }, [activeResult]);

  const customRuleDesc = `Save ${Math.round(customRule.saving_rate * 100)}%, hold ${Math.round(
    customRule.equity_share * 100
  )}% in stocks, withdraw ${(customRule.withdrawal_rate * 100).toFixed(1)}% a year.`;

  return (
    <div className="wrap">
      <header className="top">
        <div>
          <div className="brand">Lifecycle Planner</div>
        </div>
        <div className="top-actions">
          <a className="action-link strong" href="#/research">
            Research: how it works
          </a>
          <a className="action-link" href="#/">
            New design
          </a>
          <a className="action-link" href="/docs" target="_blank" rel="noreferrer">
            OpenAPI /docs
          </a>
          <button
            type="button"
            className="theme-btn"
            onClick={() => setDark((d) => !d)}
            aria-label="Toggle color theme"
          >
            {dark ? "Light mode" : "Dark mode"}
          </button>
        </div>
      </header>

      <section className="household" aria-label="Household profile">
        <div className="preset-bar">
          <div className="picker" role="group" aria-label="Example households">
            {examples.map((ex) => (
              <button
                key={ex.key}
                type="button"
                aria-pressed={activePresetKey === ex.key && isPresetMatched}
                onClick={() => selectPreset(ex)}
              >
                {ex.name}
              </button>
            ))}
          </div>
          {!isPresetMatched && activePreset && (
            <button
              type="button"
              className="reset-link"
              onClick={() => selectPreset(activePreset)}
            >
              Reset to {activePreset.name}
            </button>
          )}
        </div>

        <p className="sentence">
          I am{" "}
          <input
            type="number"
            min={18}
            max={70}
            value={household.age}
            onChange={(e) => updateHouseholdField("age", e.target.value)}
            style={{ width: "3ch" }}
            aria-label="Current age"
          />
          , started public service at{" "}
          <input
            type="number"
            min={16}
            max={70}
            value={household.service_start_age}
            onChange={(e) => updateHouseholdField("service_start_age", e.target.value)}
            style={{ width: "3ch" }}
            aria-label="Age when public service started"
          />
          , and plan to retire at{" "}
          <input
            type="number"
            min={40}
            max={80}
            value={household.retire_age}
            onChange={(e) => updateHouseholdField("retire_age", e.target.value)}
            style={{ width: "3ch" }}
            aria-label="Retirement age"
          />
          . My net pay is{" "}
          <input
            type="number"
            min={0}
            step={1}
            value={yearlyToMonthly(household.income)}
            onChange={(e) => updateMonthlyPay("income", e.target.value)}
            style={{ width: "4.6ch" }}
            aria-label="Own net pay, thousand lira per month"
          />
          <span className="unit">k</span>/month and my partner earns{" "}
          <input
            type="number"
            min={0}
            step={1}
            value={yearlyToMonthly(household.partner_income)}
            onChange={(e) => updateMonthlyPay("partner_income", e.target.value)}
            style={{ width: "4.6ch" }}
            aria-label="Partner net pay, thousand lira per month"
          />
          <span className="unit">k</span>/month. We have{" "}
          <input
            type="number"
            min={0}
            step={50}
            value={household.wealth}
            onChange={(e) => updateHouseholdField("wealth", e.target.value)}
            style={{ width: "4.6ch" }}
            aria-label="Current savings, thousand lira"
          />
          <span className="unit">k</span> saved, need{" "}
          <input
            type="number"
            min={0}
            step={50}
            value={household.spending_need}
            onChange={(e) => updateHouseholdField("spending_need", e.target.value)}
            style={{ width: "4.6ch" }}
            aria-label="Yearly spending need, thousand lira"
          />
          <span className="unit">k</span>/yr to live, plus{" "}
          <input
            type="number"
            min={0}
            step={10}
            value={household.need_per_child}
            onChange={(e) => updateHouseholdField("need_per_child", e.target.value)}
            style={{ width: "3.8ch" }}
            aria-label="Extra need per child, thousand lira per year"
          />
          <span className="unit">k</span> for each of{" "}
          <input
            type="number"
            min={0}
            max={8}
            value={household.children}
            onChange={(e) => updateHouseholdField("children", e.target.value)}
            style={{ width: "2.2ch" }}
            aria-label="Number of children"
          />{" "}
          children.
        </p>

        <div className={error ? "status err" : "status"} role="status" aria-live="polite">
          {error
            ? error
            : loading
              ? "Running Python simulator…"
              : data
                ? `All amounts are in today's money (thousand TL). Each rule is tested on the same ${data.n_paths.toLocaleString("en-US")} simulated futures.`
                : ""}
        </div>

        <p className="hint">
          {isPresetMatched && activePreset
            ? `${activePreset.description} Change any number above to rerun every chart on the same simulated futures.`
            : "Custom household profile. Every change reruns all four rules on the exact same simulated futures (common random numbers)."}
        </p>
      </section>

      <ExplainProvider data={rec && !validationError ? { rec, household, payScenario } : null}>
        <RecommendationCard
          rec={validationError ? null : rec}
          loading={recLoading}
          error={validationError ?? recError}
          dark={dark}
        />
      </ExplainProvider>

      <div className="explore-head">
        <h2>Explore the fixed rules</h2>
        <p>
          Pick a rule on the left. The three charts on the right then show that rule for this
          family, from age {household.age} to {data?.market.end_age ?? 90}: how savings grow until
          retirement at {household.retire_age} and are spent after it, how much the family can
          spend each year, and how often it cannot cover its needs.
        </p>
      </div>

      <div className="work">
        <aside className="rules">
          <h2>Which rule?</h2>
          <p className="sub">
            The three fixed rules all save 10% of pay and take 4% of savings a year after
            retiring. They differ only in how much of the savings is in the stock fund (the rest is
            in government bonds).
          </p>

          <fieldset className="rule-list">
            <legend className="sr-only">Choose the highlighted rule</legend>
            {RULE_ORDER.map((id) => {
              const meta = BASE_RULE_META[id];
              const isSelected = selectedRule === id;
              return (
                <div key={id}>
                  <label className={isSelected ? "rule on" : "rule"}>
                    <input
                      type="radio"
                      name="rule"
                      value={id}
                      checked={isSelected}
                      onChange={() => setSelectedRule(id)}
                    />
                    <span>
                      <b className="rule-title">
                        <span className="swatch" style={{ background: meta.color }} />
                        {meta.name}
                      </b>
                      <small>{id === "custom" ? customRuleDesc : meta.desc}</small>
                    </span>
                  </label>
                  {id === "custom" && (
                    <div className="custom-sliders">
                      <div className="slider">
                        <label htmlFor="slider-save">
                          <span>Save of income</span>
                          <output>{Math.round(customRule.saving_rate * 100)}%</output>
                        </label>
                        <input
                          id="slider-save"
                          type="range"
                          min={0}
                          max={40}
                          step={1}
                          value={Math.round(customRule.saving_rate * 100)}
                          onChange={(e) => updateCustomRule("saving_rate", Number(e.target.value))}
                        />
                      </div>
                      <div className="slider">
                        <label htmlFor="slider-equity">
                          <span>Stocks in savings</span>
                          <output>{Math.round(customRule.equity_share * 100)}%</output>
                        </label>
                        <input
                          id="slider-equity"
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={Math.round(customRule.equity_share * 100)}
                          onChange={(e) => updateCustomRule("equity_share", Number(e.target.value))}
                        />
                      </div>
                      <div className="slider">
                        <label htmlFor="slider-withdraw">
                          <span>Withdraw after retiring</span>
                          <output>{(customRule.withdrawal_rate * 100).toFixed(1)}%</output>
                        </label>
                        <input
                          id="slider-withdraw"
                          type="range"
                          min={2}
                          max={8}
                          step={0.5}
                          value={Number((customRule.withdrawal_rate * 100).toFixed(1))}
                          onChange={(e) =>
                            updateCustomRule("withdrawal_rate", Number(e.target.value))
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </fieldset>

          <fieldset className="rule-list" style={{ marginTop: 24 }}>
            <legend className="legend-heading">How will pay change until retirement?</legend>
            {PAY_SCENARIOS.map((opt) => (
              <label key={opt.id} className={payScenario === opt.id ? "rule on" : "rule"}>
                <input
                  type="radio"
                  name="pay_scenario"
                  value={opt.id}
                  checked={payScenario === opt.id}
                  onChange={() => setPayScenario(opt.id)}
                />
                <span>
                  <b>{opt.name}</b>
                  <small>{opt.desc}</small>
                </span>
              </label>
            ))}
            <a className="rules-more" href="#/research/pay">
              Where these pay paths come from
            </a>
          </fieldset>

          <div className="sim-controls">
            <div className="sim-row">
              <label htmlFor="paths-select">Simulated futures</label>
              <select
                id="paths-select"
                value={nPaths}
                onChange={(e) => setNPaths(Number(e.target.value))}
              >
                <option value={500}>500</option>
                <option value={1000}>1,000</option>
                <option value={2000}>2,000</option>
              </select>
            </div>
            <div className="seedline">
              <span>Fixed seed: {seed}</span>
              <div className="seed-actions">
                <button type="button" onClick={drawNewFutures}>
                  Draw new futures
                </button>
                {seed !== 2026 && (
                  <button type="button" onClick={() => setSeed(2026)}>
                    Reset (2026)
                  </button>
                )}
              </div>
            </div>
          </div>
        </aside>

        <main className="charts">
          {activeResult && wealthChart && spendChart && shortChart ? (
            <>
              <div className="chart-block">
                <div className="chart-head">
                  <h3>
                    1. Savings from age {household.age} to {activeResult.ages[activeResult.need.length - 1]} —{" "}
                    {activeResult.name}
                  </h3>
                </div>
                <p className="takeaway">{wealthTakeaway}</p>
                <PlotlyChart
                  data={wealthChart.data}
                  layout={wealthChart.layout}
                  ariaLabel={`Savings fan chart for ${activeResult.name}`}
                />
                <details className="table-view">
                  <summary>Show savings percentiles by age as a table</summary>
                  <div className="scroll">
                    <table className="num-table">
                      <thead>
                        <tr>
                          <th>Age</th>
                          <th>5th pct</th>
                          <th>25th pct</th>
                          <th>Median</th>
                          <th>75th pct</th>
                          <th>95th pct</th>
                        </tr>
                      </thead>
                      <tbody>
                        {activeResult.ages.map((age, idx) =>
                          idx % 5 === 0 || idx === activeResult.ages.length - 1 ? (
                            <tr key={age}>
                              <td>{age}</td>
                              <td>{formatMoney(activeResult.wealth_p5[idx])}</td>
                              <td>{formatMoney(activeResult.wealth_p25[idx])}</td>
                              <td>{formatMoney(activeResult.wealth_p50[idx])}</td>
                              <td>{formatMoney(activeResult.wealth_p75[idx])}</td>
                              <td>{formatMoney(activeResult.wealth_p95[idx])}</td>
                            </tr>
                          ) : null
                        )}
                      </tbody>
                    </table>
                  </div>
                </details>
              </div>

              <div className="pair">
                <div className="chart-block">
                  <div className="chart-head">
                    <h3>2. Yearly spending vs. what the family needs</h3>
                  </div>
                  <p className="takeaway">
                    Dashed line: the family's yearly need (higher while the children live at home).
                    Green line: what the family spends under this rule in a typical future.{" "}
                    {spendTakeaway}
                  </p>
                  <PlotlyChart
                    data={spendChart.data}
                    layout={spendChart.layout}
                    ariaLabel={`Median spending versus need for ${activeResult.name}`}
                  />
                </div>

                <div className="chart-block">
                  <div className="chart-head">
                    <h3>3. How often the family can't cover its needs</h3>
                  </div>
                  <p className="takeaway">
                    Share of the simulated futures in which spending is below need at that age.{" "}
                    {shortTakeaway}
                  </p>
                  <PlotlyChart
                    data={shortChart.data}
                    layout={shortChart.layout}
                    ariaLabel={`Share of simulated futures below spending need for ${activeResult.name}`}
                  />
                </div>
              </div>

              {data && (
                <RuleComparisonChart
                  rules={data.rules}
                  selectedRule={selectedRule}
                  retireAge={household.retire_age}
                  dark={dark}
                />
              )}
            </>
          ) : (
            <div className="empty-state">
              {error ? "Fix the input or start the API to view charts." : "Loading simulation…"}
            </div>
          )}
        </main>
      </div>

      {data && comparisonBest && (
        <section className="block" aria-label="Rule comparison summary">
          <div className="section-head">
            <h2>Summary table: the fixed rules for this family</h2>
            <p>
              One row per rule, one result per column, all on the same{" "}
              {data.n_paths.toLocaleString("en-US")} simulated futures. Green marks the best value in
              each column. Click a row to show that rule in the charts above. "CRRA equiv. spending"
              is the steady yearly spending that would feel as good as the rule's ups and downs
              (higher is better).
            </p>
          </div>
          <div className="scroll">
            <table className="num-table compare-table">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Median savings at {household.retire_age}</th>
                  <th>
                    Bad case at {household.retire_age}
                    <br />
                    (5th pct)
                  </th>
                  <th>Avg yearly spending</th>
                  <th>
                    Years below need
                    <br />
                    (avg)
                  </th>
                  <th>
                    Futures falling short
                    <br />
                    (95% CI)
                  </th>
                  <th>Median at {data.market.end_age}</th>
                  <th>
                    Draft CRRA equiv.
                    <br />
                    spending (95% CI)
                  </th>
                </tr>
              </thead>
              <tbody>
                {RULE_ORDER.map((id) => {
                  const r = data.rules[id];
                  const s = r.summary;
                  const meta = BASE_RULE_META[id];
                  const isBest = (v: number, target: number) => Math.abs(v - target) < 1e-9;
                  return (
                    <tr
                      key={id}
                      className={selectedRule === id ? "sel clickable" : "clickable"}
                      onClick={() => setSelectedRule(id)}
                    >
                      <td>
                        <span className="swatch" style={{ background: meta.color }} />
                        {r.name}
                      </td>
                      <td
                        className={
                          isBest(s.median_wealth_at_retirement, comparisonBest.retMed) ? "best" : ""
                        }
                      >
                        {formatMoney(s.median_wealth_at_retirement)}
                      </td>
                      <td
                        className={
                          isBest(s.p5_wealth_at_retirement, comparisonBest.ret5) ? "best" : ""
                        }
                      >
                        {formatMoney(s.p5_wealth_at_retirement)}
                      </td>
                      <td className={isBest(s.mean_consumption, comparisonBest.cons) ? "best" : ""}>
                        {formatYearlyMoney(s.mean_consumption)}
                      </td>
                      <td
                        className={
                          isBest(s.mean_shortfall_years, comparisonBest.yrs) ? "best" : ""
                        }
                      >
                        {s.mean_shortfall_years.toFixed(1)}
                      </td>
                      <td
                        className={isBest(s.share_paths_short, comparisonBest.pAny) ? "best" : ""}
                      >
                        {formatPct(s.share_paths_short)}
                        <span className="ci">
                          {formatPct(s.share_paths_short_low)} to{" "}
                          {formatPct(s.share_paths_short_high)}
                        </span>
                      </td>
                      <td
                        className={isBest(s.median_wealth_at_end, comparisonBest.end) ? "best" : ""}
                      >
                        {formatMoney(s.median_wealth_at_end)}
                      </td>
                      <td
                        className={
                          s.draft_ce !== undefined && isBest(s.draft_ce, comparisonBest.ce)
                            ? "best"
                            : ""
                        }
                      >
                        {s.draft_ce !== undefined ? (
                          <>
                            {formatYearlyMoney(s.draft_ce)}
                            <span className="ci">
                              {formatYearlyMoney(s.draft_ce_low ?? s.draft_ce)} to{" "}
                              {formatYearlyMoney(s.draft_ce_high ?? s.draft_ce)}
                            </span>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {data && (
        <section className="block" aria-label="Assumptions and sources">
          <div className="section-head assumptions-head">
            <div>
              <h2>What this rests on</h2>
              <p>
                Every parameter used by the simulator — separating your inputs, published /
                calculator figures, and assumptions flagged for advisor review.{" "}
                <a href="#/research/sources">Full list with reasons and sources</a>
              </p>
            </div>
            <div className="tab-group" role="group" aria-label="Filter assumptions by source">
              {(["all", "user", "published", "review"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={sourceFilter === kind}
                  className={sourceFilter === kind ? "tab-btn active" : "tab-btn"}
                  onClick={() => setSourceFilter(kind)}
                >
                  {kind === "all"
                    ? "All"
                    : kind === "user"
                      ? "Your inputs"
                      : kind === "published"
                        ? "Published"
                        : "Advisor review"}
                </button>
              ))}
            </div>
          </div>
          <div className="scroll">
            <table className="assume">
              <thead>
                <tr>
                  <th>Parameter</th>
                  <th>Value</th>
                  <th>Classification</th>
                  <th>Unit</th>
                  <th>Basis &amp; sources</th>
                </tr>
              </thead>
              <tbody>
                {filteredAssumptions.map((row) => (
                  <tr key={row.parameter}>
                    <td>{row.parameter}</td>
                    <td>{row.value}</td>
                    <td>
                      <span className={`tag ${row.source}`}>{SOURCE_LABELS[row.source]}</span>
                    </td>
                    <td>{row.unit}</td>
                    <td className="basis">
                      {row.basis}
                      {row.links && row.links.length > 0 && (
                        <>
                          {" "}
                          (
                          {row.links.map((link, idx) => (
                            <span key={link.href}>
                              {idx > 0 ? ", " : ""}
                              <a href={link.href} target="_blank" rel="noopener noreferrer">
                                {link.label}
                              </a>
                            </span>
                          ))}
                          )
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <footer>
        Annual budget timing: W<sub>t+1</sub> = (W<sub>t</sub> + Y<sub>t</sub> − C<sub>t</sub>)(1 +
        w<sub>t</sub>
        <sup>T</sup>R<sub>t+1</sub>), with 0 ≤ C<sub>t</sub> ≤ W<sub>t</sub> + Y<sub>t</sub> (no
        borrowing) and 0 ≤ w<sub>t</sub> ≤ 1 (no short selling). Every rule is evaluated on the same
        simulated futures and uses only information available in year t.
      </footer>
    </div>
  );
}
