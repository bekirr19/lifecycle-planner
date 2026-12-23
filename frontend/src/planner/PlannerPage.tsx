import { useEffect, useMemo, useRef, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { fetchExampleHouseholds, runSimulation, validateHousehold } from "../api";
import { PlotlyChart } from "../components/PlotlyChart";
import { formatPct, householdsMatch, monthlyToYearly, yearlyToMonthly } from "../format";
import { loadShared, PAY_SCENARIOS, saveShared } from "../shared";
import {
  BASE_RULE_META,
  CustomRuleParams,
  DEFAULT_HOUSEHOLD,
  ExampleHousehold,
  FALLBACK_EXAMPLE,
  Household,
  PayScenarioId,
  RULE_ORDER,
  RuleId,
  SimulateResponse,
} from "../types";
import "./planner.css";

/**
 * Second design for the planner: form on the left, results on the right
 * (NerdWallet-style layout), with an age-by-age percentile fan chart
 * (ProjectionLab-style). Same API and household model as the classic page.
 */

const INITIAL_CUSTOM_RULE: CustomRuleParams = {
  saving_rate: 0.2,
  equity_share: 0.7,
  withdrawal_rate: 0.05,
};

/** Base rule parameters, mirrored from lifecycle_sim/rules.py for the "this year" preview. */
const BASE_RULE_PARAMS: Record<Exclude<RuleId, "custom">, { saving: number; equity: number | null }> = {
  steady: { saving: 0.1, equity: 0.6 },
  age: { saving: 0.1, equity: null },
  cautious: { saving: 0.1, equity: 0.2 },
};

function fmtM(k: number): string {
  // values arrive in thousand TL
  const m = k / 1000;
  return `${m.toLocaleString("en-US", { maximumFractionDigits: m >= 10 ? 1 : 2 })}M TL`;
}

function fmtK(k: number): string {
  return `${Math.round(k).toLocaleString("en-US")}k TL`;
}

function readTheme(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

interface NumFieldProps {
  label: string;
  value: number;
  onChange: (raw: string) => void;
  suffix?: string;
  step?: number;
  min?: number;
  max?: number;
  hint?: string;
}

function NumField({ label, value, onChange, suffix, step = 1, min = 0, max, hint }: NumFieldProps) {
  return (
    <label className="np-field">
      <span className="np-label">{label}</span>
      <span className="np-input-wrap">
        <input
          className="np-input"
          type="number"
          inputMode="decimal"
          value={value}
          step={step}
          min={min}
          max={max}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <span className="np-suffix">{suffix}</span>}
      </span>
      {hint && <span className="np-hint">{hint}</span>}
    </label>
  );
}

export function PlannerPage() {
  const [dark, setDark] = useState<boolean>(readTheme);
  const [examples, setExamples] = useState<ExampleHousehold[]>([FALLBACK_EXAMPLE]);
  const [presetKey, setPresetKey] = useState<string>(() => loadShared()?.presetKey ?? "teacher");
  const [household, setHousehold] = useState<Household>(
    () => loadShared()?.household ?? DEFAULT_HOUSEHOLD
  );
  const [rule, setRule] = useState<RuleId>("age");
  const [customRule, setCustomRule] = useState<CustomRuleParams>(INITIAL_CUSTOM_RULE);
  const [payScenario, setPayScenario] = useState<PayScenarioId>(
    () => loadShared()?.payScenario ?? "career"
  );
  const [data, setData] = useState<SimulateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    document.body.classList.add("np-body");
    return () => document.body.classList.remove("np-body");
  }, []);

  useEffect(() => {
    let active = true;
    void fetchExampleHouseholds().then((list) => {
      if (!active) return;
      setExamples(list);
      if (loadShared()) return; // keep the family the user was looking at
      setPresetKey(list[0].key);
      setHousehold(list[0].household);
      setPayScenario(list[0].pay_scenario);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => saveShared({ household, payScenario, presetKey }),
    [household, payScenario, presetKey]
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
        { household, custom_rule: customRule, pay_scenario: payScenario, seed: 2026, n_paths: 1000 },
        controller.signal
      )
        .then((res) => {
          setData(res);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setLoading(false);
          setError(
            err instanceof TypeError
              ? "Cannot reach the simulator. Start it with: uvicorn api.main:app --reload"
              : err instanceof Error
                ? err.message
                : "Simulation request failed."
          );
        });
    }, 200);
    return () => window.clearTimeout(timer);
  }, [household, customRule, payScenario, validationError]);

  const activePreset = examples.find((e) => e.key === presetKey) ?? null;
  const presetMatched = activePreset !== null && householdsMatch(household, activePreset.household);

  function setField<K extends keyof Household>(key: K, raw: string) {
    const n = Number(raw);
    const v = Number.isFinite(n) ? n : 0;
    setHousehold((prev) => ({ ...prev, [key]: key === "children" ? Math.round(v) : v }));
  }

  // Pay is typed per month; household state and API stay yearly (same as the classic page).
  function setMonthlyPay(key: "income" | "partner_income", raw: string) {
    const n = Number(raw);
    setHousehold((prev) => ({ ...prev, [key]: monthlyToYearly(Number.isFinite(n) ? n : 0) }));
  }

  function setCustom<K extends keyof CustomRuleParams>(key: K, pct: number) {
    setCustomRule((prev) => ({ ...prev, [key]: pct / 100 }));
    setRule("custom");
  }

  const result = data?.rules[rule] ?? null;
  const retIdx = result
    ? Math.min(result.ages.length - 1, Math.max(0, household.retire_age - household.age))
    : 0;

  const thisYear = useMemo(() => {
    const monthlyPay = (household.income + household.partner_income) / 12;
    let saving: number;
    let equity: number;
    if (rule === "custom") {
      saving = customRule.saving_rate;
      equity = customRule.equity_share;
    } else {
      const p = BASE_RULE_PARAMS[rule];
      saving = p.saving;
      equity = p.equity ?? Math.min(1, Math.max(0, (100 - household.age) / 100));
    }
    if (result?.equity_weight && result.equity_weight.length > 0) {
      equity = result.equity_weight[0];
    }
    // Need protection (lifecycle_sim/rules.py): never save so much that this year's
    // spending falls below this year's need.
    const yearlyPay = household.income + household.partner_income;
    const needNow = household.spending_need + household.children * household.need_per_child;
    if (yearlyPay > 0) {
      saving = Math.min(saving, Math.max(0, 1 - needNow / yearlyPay));
    }
    return { saving, equity, monthlySave: saving * monthlyPay };
  }, [rule, customRule, household, result]);

  const chart = useMemo(() => {
    if (!result) return null;
    const ink = dark ? "#FAFAFA" : "#09090B";
    const muted = dark ? "#A1A1AA" : "#71717A";
    const grid = dark ? "#27272A" : "#F0F0F2";
    const line = dark ? "#34D399" : "#059669";
    const outer = dark ? "rgba(52,211,153,0.14)" : "rgba(5,150,105,0.10)";
    const inner = dark ? "rgba(52,211,153,0.32)" : "rgba(5,150,105,0.24)";
    const xs = result.ages;
    const toM = (arr: number[]) => arr.map((v) => v / 1000);
    const band = (name: string, y: number[], fill?: string, show = false): PlotlyTrace => ({
      type: "scatter",
      mode: "lines",
      name,
      x: xs,
      y: toM(y),
      line: { width: 0 },
      fill: fill ? "tonexty" : undefined,
      fillcolor: fill,
      showlegend: show,
      hovertemplate: `${name}: %{y:,.2f}M TL<extra></extra>`,
    });
    const traces: PlotlyTrace[] = [
      band("Worst 5%", result.wealth_p5),
      band("Best 5%", result.wealth_p95, outer),
      band("Lower quarter", result.wealth_p25),
      band("Upper quarter", result.wealth_p75, inner),
      {
        type: "scatter",
        mode: "lines",
        name: "Median",
        x: xs,
        y: toM(result.wealth_p50),
        line: { color: line, width: 2.75 },
        showlegend: false,
        hovertemplate: "<b>Median: %{y:,.2f}M TL</b><extra></extra>",
      },
    ];
    const retire = household.retire_age;
    const showRetire = retire > xs[0] && retire < xs[xs.length - 1];
    const layout: PlotlyLayout = {
      height: 360,
      margin: { l: 64, r: 12, t: 12, b: 40 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "Inter, system-ui, sans-serif", color: ink, size: 12 },
      hovermode: "x unified",
      hoverlabel: {
        bgcolor: dark ? "#18181B" : "#FFFFFF",
        bordercolor: dark ? "#3F3F46" : "#E4E4E7",
        font: { color: ink, size: 12 },
      },
      showlegend: false,
      xaxis: {
        title: { text: "Age", font: { size: 12, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
        range: [xs[0], xs[xs.length - 1]],
        zeroline: false,
      },
      yaxis: {
        ticksuffix: "M",
        rangemode: "tozero",
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
      },
      shapes: showRetire
        ? [
            {
              type: "line",
              xref: "x",
              yref: "paper",
              x0: retire,
              x1: retire,
              y0: 0,
              y1: 1,
              line: { color: muted, width: 1, dash: "dot" },
            },
          ]
        : [],
      annotations: showRetire
        ? [
            {
              x: retire,
              y: 1,
              xref: "x",
              yref: "paper",
              text: `Retire at ${retire}`,
              showarrow: false,
              xanchor: "left",
              yanchor: "top",
              xshift: 6,
              font: { size: 11, color: muted },
            },
          ]
        : [],
    };
    return { traces, layout };
  }, [result, dark, household.retire_age]);

  const best = useMemo(() => {
    if (!data) return null;
    const s = RULE_ORDER.map((id) => data.rules[id].summary);
    return {
      med: Math.max(...s.map((x) => x.median_wealth_at_retirement)),
      p5: Math.max(...s.map((x) => x.p5_wealth_at_retirement)),
      short: Math.min(...s.map((x) => x.share_paths_short)),
      ce: Math.max(...s.map((x) => x.draft_ce ?? -Infinity)),
    };
  }, [data]);

  const ruleDesc = (id: RuleId) =>
    id === "custom"
      ? `Save ${Math.round(customRule.saving_rate * 100)}%, ${Math.round(
          customRule.equity_share * 100
        )}% stocks, withdraw ${(customRule.withdrawal_rate * 100).toFixed(1)}%`
      : BASE_RULE_META[id].desc.replace(/\.$/, "");

  const s = result?.summary;

  return (
    <div className="np">
      <header className="np-top">
        <div className="np-brand">
          <span className="np-logo" aria-hidden="true">
            LP
          </span>
          <div>
            <div className="np-title">Lifecycle Planner</div>
            <div className="np-sub">Türkiye · real TL, November 2026 prices</div>
          </div>
        </div>
        <nav className="np-nav">
          <a className="np-btn np-btn-outline" href="#/classic">
            This year's plan
          </a>
          <a className="np-btn np-btn-outline" href="#/research">
            Research: how it works
          </a>
          <button
            type="button"
            className="np-btn np-btn-outline"
            onClick={() => setDark((d) => !d)}
            aria-label="Toggle color theme"
          >
            {dark ? "Light" : "Dark"}
          </button>
        </nav>
      </header>

      <main className="np-grid">
        {/* ---------- Left: inputs ---------- */}
        <aside className="np-card np-form" aria-label="Your information">
          <div className="np-card-head">
            <h2>Your information</h2>
            <p>Start from an example household, then change anything.</p>
          </div>

          <div className="np-tabs" role="group" aria-label="Example households">
            {examples.map((ex) => (
              <button
                key={ex.key}
                type="button"
                className="np-tab"
                aria-pressed={presetKey === ex.key && presetMatched}
                onClick={() => {
                  setPresetKey(ex.key);
                  setHousehold({ ...ex.household });
                  setPayScenario(ex.pay_scenario);
                }}
                title={ex.description}
              >
                {ex.name}
              </button>
            ))}
          </div>

          <fieldset className="np-section">
            <legend>About you</legend>
            <div className="np-row3">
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

          <fieldset className="np-section">
            <legend>Money</legend>
            <div className="np-row2">
              <NumField
                label="Your net pay"
                value={yearlyToMonthly(household.income)}
                onChange={(v) => setMonthlyPay("income", v)}
                suffix="k TL/mo"
              />
              <NumField
                label="Partner's net pay"
                value={yearlyToMonthly(household.partner_income)}
                onChange={(v) => setMonthlyPay("partner_income", v)}
                suffix="k TL/mo"
              />
            </div>
            <div className="np-row2">
              <NumField
                label="Savings today"
                value={household.wealth}
                onChange={(v) => setField("wealth", v)}
                step={10}
                suffix="k TL"
              />
              <NumField
                label="Spending need"
                value={household.spending_need}
                onChange={(v) => setField("spending_need", v)}
                step={10}
                suffix="k TL/yr"
              />
            </div>
          </fieldset>

          <fieldset className="np-section">
            <legend>Children</legend>
            <div className="np-row2">
              <NumField
                label="Number of children"
                value={household.children}
                onChange={(v) => setField("children", v)}
                max={8}
              />
              <NumField
                label="Extra need per child"
                value={household.need_per_child}
                onChange={(v) => setField("need_per_child", v)}
                step={10}
                suffix="k TL/yr"
              />
            </div>
          </fieldset>

          <fieldset className="np-section">
            <legend>Pay outlook</legend>
            <label className="np-field">
              <span className="np-label">How pay changes until retirement</span>
              <span className="np-input-wrap">
                <select
                  className="np-input"
                  value={payScenario}
                  onChange={(e) => setPayScenario(e.target.value as PayScenarioId)}
                >
                  {PAY_SCENARIOS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </span>
              <span className="np-hint">
                {PAY_SCENARIOS.find((opt) => opt.id === payScenario)?.desc}{" "}
                <a href="#/research/pay">Where this comes from</a>
              </span>
            </label>
          </fieldset>

          <fieldset className="np-section">
            <legend>Saving strategy</legend>
            <div className="np-rules">
              {RULE_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  className="np-rule"
                  aria-pressed={rule === id}
                  onClick={() => setRule(id)}
                >
                  <span className="np-dot" style={{ background: BASE_RULE_META[id].color }} />
                  <span>
                    <strong>{BASE_RULE_META[id].name}</strong>
                    <small>{ruleDesc(id)}</small>
                  </span>
                </button>
              ))}
            </div>
            {rule === "custom" && (
              <div className="np-sliders">
                {(
                  [
                    ["saving_rate", "Save", 0, 50, 1],
                    ["equity_share", "Stocks", 0, 100, 5],
                    ["withdrawal_rate", "Withdraw after retiring", 2, 10, 0.5],
                  ] as [keyof CustomRuleParams, string, number, number, number][]
                ).map(([key, label, min, max, step]) => (
                  <label key={key} className="np-slider">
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
          </fieldset>
        </aside>

        {/* ---------- Right: results ---------- */}
        <section className="np-results" aria-live="polite">
          {error && <div className="np-alert">{error}</div>}

          <div className="np-kpis">
            <div className="np-card np-kpi">
              <span className="np-kpi-label">Savings at {household.retire_age} (median)</span>
              <span className="np-kpi-value">{result ? fmtM(result.wealth_p50[retIdx]) : "—"}</span>
              <span className="np-kpi-foot">
                Bad 1-in-20 future: {result ? fmtM(result.wealth_p5[retIdx]) : "—"}
              </span>
            </div>
            <div className="np-card np-kpi">
              <span className="np-kpi-label">Chance of falling short</span>
              <span className="np-kpi-value">{s ? formatPct(s.share_paths_short) : "—"}</span>
              <span className="np-kpi-foot">Futures where spending dips below need at least once</span>
            </div>
            <div className="np-card np-kpi">
              <span className="np-kpi-label">Typical spending</span>
              <span className="np-kpi-value">{s ? fmtK(s.mean_consumption / 12) : "—"}</span>
              <span className="np-kpi-foot">Per month, averaged over life and all futures</span>
            </div>
            <div className="np-card np-kpi">
              <span className="np-kpi-label">Steady-spending equivalent</span>
              <span className="np-kpi-value">
                {s?.draft_ce !== undefined ? fmtK(s.draft_ce / 12) : "—"}
              </span>
              <span className="np-kpi-foot">Per month; risk-adjusted (CRRA), draft score</span>
            </div>
          </div>

          <div className="np-card np-chart-card">
            <div className="np-card-head np-row-between">
              <div>
                <h2>Savings by age</h2>
                <p>
                  1,000 simulated futures under <strong>{BASE_RULE_META[rule].name}</strong>. The
                  line is the middle future; shaded bands show the likely range.
                </p>
              </div>
              {loading && <span className="np-badge">Updating…</span>}
            </div>
            <div className="np-legend">
              <span>
                <i className="np-sw np-sw-line" /> Median
              </span>
              <span>
                <i className="np-sw np-sw-inner" /> Middle 50%
              </span>
              <span>
                <i className="np-sw np-sw-outer" /> 90% of futures
              </span>
            </div>
            {chart ? (
              <PlotlyChart
                data={chart.traces}
                layout={chart.layout}
                ariaLabel="Savings by age, median with percentile bands"
              />
            ) : (
              <div className="np-skeleton" />
            )}
          </div>

          <div className="np-split">
            <div className="np-card np-advice">
              <div className="np-card-head">
                <span className="np-badge np-badge-soft">This year</span>
                <h2>What to do in {new Date().getFullYear() + 1}</h2>
                <p>Under the strategy you picked:</p>
              </div>
              <div className="np-advice-main">
                <div>
                  <span className="np-kpi-label">Save each month</span>
                  <span className="np-kpi-value">{fmtK(thisYear.monthlySave)}</span>
                  <span className="np-kpi-foot">{Math.round(thisYear.saving * 100)}% of net pay</span>
                </div>
                <div className="np-split-bar" aria-label="Stocks and safe assets split">
                  <div className="np-split-bar-track">
                    <div className="np-split-stock" style={{ width: `${thisYear.equity * 100}%` }} />
                  </div>
                  <div className="np-split-labels">
                    <span>
                      <i className="np-sw np-sw-stock" /> Stocks (BIST) {Math.round(thisYear.equity * 100)}%
                    </span>
                    <span>
                      <i className="np-sw np-sw-bond" /> Safe (government bonds) {Math.round((1 - thisYear.equity) * 100)}%
                    </span>
                  </div>
                </div>
              </div>
              <div className="np-placeholder">
                <a href="#/classic">See the best rule for this household</a>, or{" "}
                <a href="#/research/formulas">the formulas behind these numbers</a>.
              </div>
            </div>

            <div className="np-card np-compare">
              <div className="np-card-head">
                <h2>Compare strategies</h2>
                <p>Click a row to show it on the chart.</p>
              </div>
              <div className="np-table-wrap">
                <table className="np-table">
                  <thead>
                    <tr>
                      <th>Strategy</th>
                      <th>Median at {household.retire_age}</th>
                      <th>Worst 5%</th>
                      <th>Short</th>
                      <th>Equiv. / mo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data &&
                      best &&
                      RULE_ORDER.map((id) => {
                        const x = data.rules[id].summary;
                        return (
                          <tr
                            key={id}
                            className={rule === id ? "is-active" : undefined}
                            onClick={() => setRule(id)}
                          >
                            <td>
                              <span className="np-dot" style={{ background: BASE_RULE_META[id].color }} />
                              {BASE_RULE_META[id].name}
                            </td>
                            <td className={x.median_wealth_at_retirement === best.med ? "is-best" : ""}>
                              {fmtM(x.median_wealth_at_retirement)}
                            </td>
                            <td className={x.p5_wealth_at_retirement === best.p5 ? "is-best" : ""}>
                              {fmtM(x.p5_wealth_at_retirement)}
                            </td>
                            <td className={x.share_paths_short === best.short ? "is-best" : ""}>
                              {formatPct(x.share_paths_short)}
                            </td>
                            <td className={x.draft_ce === best.ce ? "is-best" : ""}>
                              {x.draft_ce !== undefined ? fmtK(x.draft_ce / 12) : "—"}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <p className="np-footnote">
            Educational tool, not personal financial advice. Real returns: stocks ~4%, safe
            assets (government bonds) ~2% a year; pension per SGK 5510 rules. Synthetic example households.
          </p>
        </section>
      </main>
    </div>
  );
}
