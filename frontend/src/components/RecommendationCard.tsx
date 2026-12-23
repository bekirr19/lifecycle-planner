import { useMemo } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { PlotlyChart } from "./PlotlyChart";
import {
  formatGlide,
  formatMoney,
  formatPct,
  formatPerMonth,
  formatYearlyMoney,
} from "../format";
import { How } from "../research/Explain";
import { BASE_RULE_META, RecommendResponse } from "../types";

interface RecommendationCardProps {
  rec: RecommendResponse | null;
  loading: boolean;
  error: string | null;
  dark: boolean;
}

const COMPARE_ORDER = ["recommended", "steady", "age", "cautious"] as const;

/** Rule settings read better as round numbers: 5%, not 5.0%. */
const pctRound = (x: number) => `${Math.round(x * 1000) / 10}%`;

export function RecommendationCard({ rec, loading, error, dark }: RecommendationCardProps) {
  const chart = useMemo(() => {
    if (!rec) return null;
    const b = rec.bands;
    const ink = dark ? "#E5EAF1" : "#142033";
    const muted = dark ? "#98A3B5" : "#5A6578";
    const grid = dark ? "#2B3646" : "#DCE2EB";
    const accent = dark ? "#5CC29C" : "#1D6A55";
    const bandOuter = dark ? "rgba(92,194,156,0.16)" : "rgba(29,106,85,0.13)";
    const bandInner = dark ? "rgba(92,194,156,0.34)" : "rgba(29,106,85,0.28)";
    const hoverBg = dark ? "#151D28" : "#FFFFFF";
    const retireAge = rec.retirement.age;
    // Show the saving years plus a few after retiring, so the retirement range is easy to read.
    const lastAge = Math.min(b.ages[b.ages.length - 1], retireAge + 10);
    const n = b.ages.findIndex((a) => a > lastAge);
    const cut = n === -1 ? b.ages.length : n;
    const xs = b.ages.slice(0, cut);
    const m = (arr: number[]) => arr.slice(0, cut).map((v) => v / 1000);

    const data: PlotlyTrace[] = [
      { type: "scatter", mode: "lines", name: "5th pct", x: xs, y: m(b.wealth_p5),
        line: { width: 0 }, showlegend: false, hovertemplate: "5th pct: %{y:,.2f}M TL<extra></extra>" },
      { type: "scatter", mode: "lines", name: "90% of futures", x: xs, y: m(b.wealth_p95),
        fill: "tonexty", fillcolor: bandOuter, line: { width: 0 },
        hovertemplate: "95th pct: %{y:,.2f}M TL<extra></extra>" },
      { type: "scatter", mode: "lines", name: "25th pct", x: xs, y: m(b.wealth_p25),
        line: { width: 0 }, showlegend: false, hovertemplate: "25th pct: %{y:,.2f}M TL<extra></extra>" },
      { type: "scatter", mode: "lines", name: "Likely range (middle half)", x: xs, y: m(b.wealth_p75),
        fill: "tonexty", fillcolor: bandInner, line: { width: 0 },
        hovertemplate: "75th pct: %{y:,.2f}M TL<extra></extra>" },
      { type: "scatter", mode: "lines", name: "Median", x: xs, y: m(b.wealth_p50),
        line: { color: accent, width: 2.6 }, hovertemplate: "<b>Median: %{y:,.2f}M TL</b><extra></extra>" },
    ];
    const layout: PlotlyLayout = {
      height: 290,
      margin: { l: 64, r: 12, t: 34, b: 40 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "Schibsted Grotesk, Helvetica Neue, Arial, sans-serif", color: ink, size: 12 },
      hovermode: "x unified",
      hoverlabel: { bgcolor: hoverBg, bordercolor: grid, font: { color: ink, size: 12 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: 1.12, xanchor: "left", yanchor: "bottom" },
      xaxis: { title: { text: "Age", font: { size: 12, color: muted } }, gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted }, range: [xs[0], xs[xs.length - 1]] },
      yaxis: { ticksuffix: "M TL", rangemode: "tozero", gridcolor: grid, zerolinecolor: grid,
        tickfont: { color: muted } },
      shapes:
        retireAge > xs[0] && retireAge <= xs[xs.length - 1]
          ? [{ type: "line", xref: "x", yref: "paper", x0: retireAge, x1: retireAge, y0: 0, y1: 1,
              line: { color: muted, width: 1, dash: "dot" } }]
          : [],
      annotations:
        retireAge > xs[0] && retireAge <= xs[xs.length - 1]
          ? [{ x: retireAge, y: 1, xref: "x", yref: "paper", text: `Retire at ${retireAge}`,
              showarrow: false, xanchor: "right", yanchor: "top", font: { size: 11, color: muted } }]
          : [],
    };
    return { data, layout };
  }, [rec, dark]);

  if (!rec) {
    return (
      <section className="rec-card rec-empty" aria-label="This year's recommendation">
        <span className="rec-kicker">Your plan for this year</span>
        <p>{error ? `Could not build the recommendation: ${error}` : "Finding the best rule for this household…"}</p>
      </section>
    );
  }

  const p = rec.this_year;
  const r = rec.rule;
  const ret = rec.retirement;
  const s = rec.search;
  const recSummary = rec.comparison.recommended.summary;
  const retiring = !p.working;
  const equityPct = Math.round(p.equity_weight * 100);

  return (
    <section
      className={loading ? "rec-card is-loading" : "rec-card"}
      aria-label="This year's recommendation"
      aria-busy={loading}
    >
      <div className="rec-head">
        <span className="rec-kicker">
          Recommended for this family · this year (age {p.age})
          {loading && <span className="rec-updating"> · updating…</span>}
        </span>
        {retiring ? (
          <h2>
            Withdraw {formatYearlyMoney(-p.save)} from savings this year and spend{" "}
            {formatYearlyMoney(p.spend)} ({formatPerMonth(p.spend)} a month).
          </h2>
        ) : (
          <h2>
            Save <em>{formatYearlyMoney(p.save)}</em> this year (about {formatPerMonth(p.save)} a
            month) and spend {formatYearlyMoney(p.spend)}.
          </h2>
        )}
      </div>

      <div className="rec-rule">
        <div>
          <span className="rec-label">
            Saving rate
            <How id="saving_rate" label="saving rate" />
          </span>
          <strong>{pctRound(r.saving_rate)} of net pay</strong>
        </div>
        <div>
          <span className="rec-label">
            Stock share
            <How id="stock_share" label="stock share" />
          </span>
          <strong>
            {equityPct}% now → {Math.round(r.equity_at_retirement * 100)}% at {ret.age}
          </strong>
        </div>
        <p>
          Found by simulation for <b>this family's</b> age, pay, savings, children and pension: the
          best of {s.n_candidates} rules tested on {s.n_paths.toLocaleString("en-US")} possible
          futures. Change any number above and the advice is recalculated.
        </p>
      </div>

      <div className="rec-tiles">
        <div className="rec-tile">
          <span className="rec-label">
            {retiring ? "Withdraw this year" : "Save this year"}
            <How id="save" label={retiring ? "withdraw this year" : "save this year"} />
          </span>
          <strong>{formatYearlyMoney(Math.abs(p.save))}</strong>
          <small>
            {retiring
              ? `${pctRound(r.withdrawal_rate)} of savings, plus pension ${formatYearlyMoney(p.income)}`
              : `${formatPct(p.saving_rate_used)} of net pay · ${formatPerMonth(p.save)}/month`}
          </small>
        </div>
        <div className="rec-tile">
          <span className="rec-label">
            Spend this year
            <How id="spend" label="spend this year" />
          </span>
          <strong>{formatYearlyMoney(p.spend)}</strong>
          <small>Need this year: {formatYearlyMoney(p.need)}</small>
        </div>
        <div className="rec-tile risky">
          <span className="rec-label">
            Stock fund (BIST 100) · risky
            <How id="stocks" label="money in stocks" />
          </span>
          <strong>{formatYearlyMoney(p.equity)}</strong>
          <small>{equityPct}% of your {formatYearlyMoney(p.savings_after)} savings</small>
        </div>
        <div className="rec-tile safe">
          <span className="rec-label">
            Bonds (DİBS) · low risk
            <How id="bonds" label="money in bonds" />
          </span>
          <strong>{formatYearlyMoney(p.bonds)}</strong>
          <small>{100 - equityPct}% of your savings</small>
        </div>
      </div>

      <div className="rec-split" aria-hidden="true">
        <span className="rec-split-eq" style={{ width: `${equityPct}%` }} />
      </div>

      <p className="rec-glide">
        Risk falls as retirement nears: the stock share is <b>{formatGlide(r.glide_start)}</b>, one
        point less each year.{" "}
        {p.need_guard_binding &&
          `The rule saves ${pctRound(r.saving_rate)} of pay, but this year's need (children) keeps saving at ${formatPct(p.saving_rate_used)}.`}
      </p>

      <div className="rec-body">
        <div className="rec-outlook">
          <h3>
            If you keep this up
            {!retiring && <How id="retirement" label={`savings at ${ret.age}`} />}
          </h3>
          {retiring ? (
            <p className="rec-big">
              Median savings at {rec.bands.ages[rec.bands.ages.length - 1]}:{" "}
              <b>{formatMoney(recSummary.median_wealth_at_end)}</b>
            </p>
          ) : (
            <p className="rec-big">
              At {ret.age} your savings will likely be{" "}
              <b>
                {formatMoney(ret.wealth_p25)} – {formatMoney(ret.wealth_p75)}
              </b>{" "}
              (median {formatMoney(ret.wealth_p50)}). In a bad 1-in-20 future:{" "}
              {formatMoney(ret.wealth_p5)}.
            </p>
          )}
          <p className="rec-short">
            Chance of falling below your spending need in some year:{" "}
            <b>{formatPct(recSummary.share_paths_short)}</b>
            <How id="shortfall" label="chance of falling short" />
          </p>
          <p className="rec-caption">
            Chart: this family's savings by age if it follows the plan. Line: a typical future.
            Bands: how far it can go up or down.
          </p>
          {chart && (
            <PlotlyChart
              data={chart.data}
              layout={chart.layout}
              ariaLabel="Projected savings under the recommended rule"
            />
          )}
        </div>

        <div className="rec-compare">
          <h3>Recommended vs. the fixed rules (same futures)</h3>
          <div className="scroll">
            <table className="num-table">
              <thead>
                <tr>
                  <th>Rule</th>
                  <th>Saves</th>
                  <th>Median at {ret.age}</th>
                  <th>Bad case (5%)</th>
                  <th>Falls short</th>
                  <th>
                    CRRA equiv. spending
                    <How id="equivalent" label="CRRA equivalent spending" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARE_ORDER.map((id) => {
                  const row = rec.comparison[id];
                  const sum = row.summary;
                  const isRec = id === "recommended";
                  return (
                    <tr key={id} className={isRec ? "sel" : ""}>
                      <td>
                        <span
                          className="swatch"
                          style={{ background: isRec ? "var(--accent)" : BASE_RULE_META[id].color }}
                        />
                        {isRec ? "Recommended" : row.name}
                      </td>
                      <td>{isRec ? pctRound(r.saving_rate) : "10%"}</td>
                      <td>{formatMoney(sum.median_wealth_at_retirement)}</td>
                      <td>{formatMoney(sum.p5_wealth_at_retirement)}</td>
                      <td>{formatPct(sum.share_paths_short)}</td>
                      <td>{sum.draft_ce !== undefined ? formatYearlyMoney(sum.draft_ce) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="rec-caption">
            Every rule runs on the same 1,000 futures for this family. "Falls short": chance that
            spending drops below need in some year. "CRRA equiv. spending": the steady yearly
            spending that would feel as good as the rule's ups and downs (higher is better).
          </p>
        </div>
      </div>
    </section>
  );
}
