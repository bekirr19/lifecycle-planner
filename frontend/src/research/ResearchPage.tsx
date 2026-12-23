import { ReactNode, useEffect, useMemo, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { fetchEvidence, fetchExplain, fetchRecommendation, fetchSensitivity, validateHousehold } from "../api";
import { PlotlyChart } from "../components/PlotlyChart";
import { formatGlide, formatMoney, formatPct, formatYearlyMoney } from "../format";
import { loadShared, PAY_SCENARIOS, saveShared, SharedState } from "../shared";
import {
  DEFAULT_HOUSEHOLD,
  EvidenceKind,
  EvidenceResponse,
  ExplainResponse,
  PayScenarioId,
  RecommendResponse,
  SensitivityRow,
} from "../types";
import { KIND_LABEL } from "./Explain";
import "./research.css";

const SEED = 2026;
const N_PATHS = 1000;

const SECTIONS = [
  ["overview", "How it works"],
  ["formulas", "The formulas"],
  ["pay", "How pay grows"],
  ["theory", "The theory"],
  ["choice", "How the rule is chosen"],
  ["changes", "What changes the advice"],
  ["one-future", "One future, year by year"],
  ["sources", "Every number and its source"],
] as const;

const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;
const tl = (x: number) => `${Math.round(x).toLocaleString("en-US")} TL`;
const k = (x: number) => Math.round(x).toLocaleString("en-US");

function readTheme(): boolean {
  const set = document.documentElement.getAttribute("data-theme");
  if (set) return set === "dark";
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

function Kind({ kind }: { kind: EvidenceKind }) {
  return <span className={`kind ${kind}`}>{KIND_LABEL[kind]}</span>;
}

function useChartTheme(dark: boolean) {
  return useMemo(() => {
    const ink = dark ? "#E5EAF1" : "#142033";
    const muted = dark ? "#98A3B5" : "#5A6578";
    const grid = dark ? "#2B3646" : "#DCE2EB";
    const layout = (over: { xTitle: string; suffix: string; height?: number; yFromZero?: boolean; yRange?: number[] }): PlotlyLayout => ({
      height: over.height ?? 320,
      margin: { l: 62, r: 16, t: 34, b: 44 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "Schibsted Grotesk, Helvetica Neue, Arial, sans-serif", color: ink, size: 12 },
      hovermode: "x unified",
      hoverlabel: { bgcolor: dark ? "#151D28" : "#FFFFFF", bordercolor: grid, font: { color: ink, size: 12 } },
      showlegend: true,
      legend: { orientation: "h", x: 0, y: 1.06, xanchor: "left", yanchor: "bottom" },
      xaxis: {
        title: { text: over.xTitle, font: { size: 12, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
      },
      yaxis: {
        ticksuffix: over.suffix,
        gridcolor: grid,
        zerolinecolor: grid,
        tickfont: { color: muted },
        ...(over.yFromZero ? { rangemode: "tozero" } : {}),
        ...(over.yRange ? { range: over.yRange } : {}),
      },
    });
    return {
      layout,
      green: dark ? "#5CC29C" : "#1D6A55",
      blue: dark ? "#7FA8FF" : "#2F6FDB",
      orange: dark ? "#E0A25C" : "#B46A1A",
      muted,
    };
  }, [dark]);
}

function Section({ id, title, lead, children }: { id: string; title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="rs-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p className="rs-lead">{lead}</p>
      {children}
    </section>
  );
}

function FormulaCard({ name, formula, numbers, kinds, note }: {
  name: string;
  formula: ReactNode;
  numbers: ReactNode;
  kinds: EvidenceKind[];
  note: ReactNode;
}) {
  return (
    <article className="rs-formula">
      <div className="rs-formula-head">
        <h3>{name}</h3>
        <span>
          {kinds.map((x) => (
            <Kind key={x} kind={x} />
          ))}
        </span>
      </div>
      <div className="formula">{formula}</div>
      <p className="rs-numbers">{numbers}</p>
      <p className="rs-note">{note}</p>
    </article>
  );
}

export function ResearchPage() {
  const [dark, setDark] = useState(readTheme);
  const [shared, setShared] = useState<SharedState>(
    () => loadShared() ?? { household: DEFAULT_HOUSEHOLD, payScenario: "career", presetKey: "teacher" }
  );
  const [path, setPath] = useState(0);
  const [evidence, setEvidence] = useState<EvidenceResponse | null>(null);
  const [explain, setExplain] = useState<ExplainResponse | null>(null);
  const [rec, setRec] = useState<RecommendResponse | null>(null);
  const [sens, setSens] = useState<SensitivityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<EvidenceKind | "all">("all");
  const [allYears, setAllYears] = useState(false);
  const theme = useChartTheme(dark);

  const h = shared.household;
  const payScenario = shared.payScenario;
  const invalid = validateHousehold(h);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => saveShared(shared), [shared]);

  const fail = (err: unknown) => {
    if (err instanceof DOMException && err.name === "AbortError") return;
    setError(
      err instanceof TypeError
        ? "Cannot reach the simulator. Start it with: uvicorn api.main:app --reload"
        : err instanceof Error
          ? err.message
          : "The request failed."
    );
  };

  useEffect(() => {
    void fetchEvidence().then(setEvidence).catch(fail);
  }, []);

  useEffect(() => {
    if (invalid) return;
    const c = new AbortController();
    const req = { household: h, pay_scenario: payScenario, seed: SEED, n_paths: N_PATHS };
    setSens(null);
    void fetchRecommendation(req, c.signal).then(setRec).catch(fail);
    void fetchSensitivity(req, c.signal).then((r) => setSens(r.rows)).catch(fail);
    return () => c.abort();
  }, [h, payScenario, invalid]);

  useEffect(() => {
    if (invalid) return;
    const c = new AbortController();
    void fetchExplain({ household: h, pay_scenario: payScenario, seed: SEED, n_paths: N_PATHS, path }, c.signal)
      .then(setExplain)
      .catch(fail);
    return () => c.abort();
  }, [h, payScenario, path, invalid]);

  const ready = evidence !== null && explain !== null && rec !== null;

  // "#/research/pay" opens the page at that section.
  useEffect(() => {
    if (!ready) return;
    const go = () => {
      const id = window.location.hash.split("/")[2];
      const el = id ? document.getElementById(id) : null;
      if (el) el.scrollIntoView();
      else window.scrollTo(0, 0);
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, [ready]);

  const scaleChart = useMemo(() => {
    if (!evidence) return null;
    const line = (name: string, y: number[], color: string, dash?: "dash" | "dot"): PlotlyTrace => ({
      type: "scatter",
      mode: "lines",
      name,
      x: evidence.teacher_scale.map((r) => r.years),
      y,
      line: { color, width: dash ? 2 : 2.8, dash, shape: dash ? "linear" : "hv" },
      hovertemplate: `${name}: %{y:,.1f}k TL<extra></extra>`,
    });
    const first = evidence.teacher_scale[0].net / 1000;
    return {
      data: [
        line("Teacher with career titles", evidence.teacher_scale.map((r) => r.net / 1000), theme.green),
        line("Without titles", evidence.teacher_scale_no_titles.map((r) => r.net / 1000), theme.blue),
        line("Old assumption: 1% a year", evidence.teacher_scale.map((r) => first * 1.01 ** r.years), theme.orange, "dash"),
      ],
      layout: theme.layout({ xTitle: "Years of service", suffix: "k" }),
    };
  }, [evidence, theme]);

  const theoryChart = useMemo(() => {
    if (!explain) return null;
    const t = explain.theory;
    const line = (name: string, y: number[], color: string, dash?: "dash"): PlotlyTrace => ({
      type: "scatter",
      mode: "lines",
      name,
      x: t.ages,
      y: y.map((v) => v * 100),
      line: { color, width: dash ? 2 : 2.8, dash },
      hovertemplate: `${name}: %{y:.0f}%<extra></extra>`,
    });
    return {
      data: [
        line("Our rule", t.ours, theme.green),
        line("Merton, future pay counted", t.with_future_pay, theme.blue),
        line("Merton, savings only", t.ages.map(() => t.merton), theme.orange, "dash"),
      ],
      layout: theme.layout({ xTitle: "Age", suffix: "%", yRange: [0, 105] }),
    };
  }, [explain, theme]);

  const top = (
    <header className="top">
      <div>
        <div className="brand">Lifecycle Planner · Research</div>
        <p className="note">What is behind every number: the formulas, the theory, the rules we chose and the sources.</p>
      </div>
      <div className="top-actions">
        <a className="action-link" href="#/classic">Back to the plan</a>
        <button type="button" className="theme-btn" onClick={() => setDark((d) => !d)}>
          {dark ? "Light mode" : "Dark mode"}
        </button>
      </div>
    </header>
  );

  if (error || invalid || !evidence || !explain || !rec) {
    return (
      <div className="wrap">
        {top}
        <div className="empty-state" role="status">{error ?? invalid ?? "Loading the calculations…"}</div>
      </div>
    );
  }

  const p = rec.this_year;
  const r = rec.rule;
  const pension = explain.pension;
  const theory = explain.theory;
  const scale = evidence.teacher_scale;
  const scaleBasic = evidence.teacher_scale_no_titles;
  const oecd = evidence.oecd_teacher_pay;
  const last = scale[scale.length - 1];
  const served = h.age - h.service_start_age;
  const milestones = scale.filter((row, i) => {
    const prev = scale[i - 1];
    return !prev || prev.grade !== row.grade || prev.title !== row.title || row.years === 24 || (payScenario === "career" && row.years === served);
  });
  const rates = [...new Set(explain.candidates.map((c) => c.saving_rate))].sort((a, b) => a - b);
  const starts = [...new Set(explain.candidates.map((c) => c.glide_start))].sort((a, b) => a - b);
  const candidate = (s: number, g: number) =>
    explain.candidates.find((c) => c.saving_rate === s && c.glide_start === g);
  const best = explain.candidates.find((c) => c.chosen);
  const rows = explain.future.rows;
  const shownRows = allYears ? rows : rows.filter((x) => x.age < h.age + 5 || Math.abs(x.age - h.retire_age) <= 2);
  const row0 = rows[0];
  const params = evidence.parameters.filter((x) => kindFilter === "all" || x.kind === kindFilter);
  const count = (kind: EvidenceKind) => evidence.parameters.filter((x) => x.kind === kind).length;
  const payName = PAY_SCENARIOS.find((x) => x.id === payScenario)?.name ?? "";
  const lastWork = explain.career[explain.career.length - 1];
  const working = p.working;

  const source = (key: string) => {
    const s = evidence.sources[key];
    return (
      <a href={s.url} target="_blank" rel="noopener noreferrer">
        {s.label}
      </a>
    );
  };

  return (
    <div className="wrap">
      {top}

      <div className="rs-household">
        <p>
          Numbers on this page are for <b>your current family</b>: age {h.age}, retiring at {h.retire_age},
          net pay {formatYearlyMoney(h.income + h.partner_income)} a year, savings {formatYearlyMoney(h.wealth)}.{" "}
          <a href="#/classic">Change the family</a>
        </p>
        <label>
          Pay path{" "}
          <select
            value={payScenario}
            onChange={(e) => setShared((s) => ({ ...s, payScenario: e.target.value as PayScenarioId }))}
          >
            {PAY_SCENARIOS.map((x) => (
              <option key={x.id} value={x.id}>{x.name}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="rs-layout">
        <nav className="rs-nav" aria-label="Sections">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#/research/${id}`}>{label}</a>
          ))}
        </nav>

        <main className="rs-main">
          <Section
            id="overview"
            title="How it works"
            lead="The program does not predict one future. It tries many saving rules on the same 1,000 possible futures and recommends the rule that works best for this family."
          >
            <ol className="rs-steps">
              <li><b>Your family.</b> Age, pay, savings, needs and children.</li>
              <li><b>Future pay.</b> The path pay follows until retirement, then the pension.</li>
              <li><b>1,000 futures.</b> Each one draws a stock return and a small pay surprise for every year.</li>
              <li><b>Year by year.</b> Pay comes in, the family spends, the rest is invested in stocks and bonds.</li>
              <li><b>Try {rec.search.n_candidates} rules.</b> Each has its own saving rate and stock share. All meet the same futures.</li>
              <li><b>Pick one.</b> Unsafe rules are dropped. The highest score among the rest becomes this year's advice.</li>
            </ol>
            <div className="rs-kinds">
              <h3>Did we make the rules up?</h3>
              <p>
                Some of them, and we say which. Of the {evidence.parameters.length} numbers and rules in the model:
              </p>
              <ul>
                <li><Kind kind="law" /> <b>{count("law")}</b> come from Turkish law or official pay tables.</li>
                <li><Kind kind="published" /> <b>{count("published")}</b> come from statistics or research papers.</li>
                <li><Kind kind="assumption" /> <b>{count("assumption")}</b> are our own choices and can be changed.</li>
                <li><Kind kind="input" /> <b>{count("input")}</b> are typed in by the user.</li>
              </ul>
            </div>
          </Section>

          <Section
            id="formulas"
            title="The formulas"
            lead={`Each formula is followed by this family's own numbers for this year (age ${p.age}). Amounts are thousand TL a year in today's money.`}
          >
            <FormulaCard
              name="1. How much is saved from pay"
              kinds={["input", "assumption"]}
              formula={<>saving = s × Y, &nbsp; but spending C = Y − saving never falls below need</>}
              numbers={
                working ? (
                  <>
                    {pct(r.saving_rate)} × {k(p.income)} = {k(r.saving_rate * p.income)}
                    {p.need_guard_binding && <>, cut to {k(p.save)} because needs come first</>}. Spending: {k(p.income)} − {k(p.save)} = <b>{k(p.spend)}</b>, need: {k(p.need)}.
                  </>
                ) : (
                  <>This family is already retired, so it withdraws instead of saving.</>
                )
              }
              note="The saving rate s is found by the search, not fixed by us. A bigger need or more children lowers saving; higher pay raises it."
            />
            <FormulaCard
              name="2. How much goes to stocks"
              kinds={["published", "assumption"]}
              formula={<>stock share w = (G − age)%, &nbsp; bonds = 1 − w</>}
              numbers={
                <>
                  ({r.glide_start} − {p.age})% = <b>{pct(p.equity_weight)}</b> of {k(p.savings_after)} = {k(p.equity)} in stocks and {k(p.bonds)} in bonds.
                </>
              }
              note="The share falls one point a year, so risk falls toward retirement. G is found by the search. It is a share of all savings, not of pay."
            />
            <FormulaCard
              name="3. How savings grow"
              kinds={["published"]}
              formula={<>W<sub>t+1</sub> = (W<sub>t</sub> + Y<sub>t</sub> − C<sub>t</sub>) × (1 + w<sub>t</sub>·R<sup>stock</sup> + (1 − w<sub>t</sub>)·R<sup>bond</sup>)</>}
              numbers={
                <>
                  First year of future {explain.future.path + 1}: ({k(row0.start)} + {k(row0.income)} − {k(row0.spend)}) × (1 + {row0.stock_share.toFixed(2)} × {pct(row0.stock_return, 1)} + {(1 - row0.stock_share).toFixed(2)} × {pct(row0.bond_return, 1)}) = <b>{k(row0.end)}</b>.
                </>
              }
              note="The standard yearly budget equation. No borrowing: spending can never be more than savings plus income."
            />
            <FormulaCard
              name="4. Random stock returns"
              kinds={["published", "assumption"]}
              formula={<>1 + R<sup>stock</sup> = exp(ln(1.04) − σ²/2 + σ·Z), &nbsp; σ = 24%, Z ~ N(0, 1)</>}
              numbers={<>The average is 4% a year. About two years in three fall between −20% and +29%.</>}
              note="The 24% comes from BIST 100 data. The 4% average is our assumption. Bonds earn a fixed 2%."
            />
            <FormulaCard
              name="5. Pension"
              kinds={["law", "assumption"]}
              formula={<>pension = min(90%, 2% × service years) × 70% × career-average pay</>}
              numbers={
                <>
                  {pct(pension.accrual)} × {pct(pension.pensionable_share)} × {k(pension.average_pay)} = <b>{k(pension.pension)}</b> a year after {pension.service_years} years of service. That is {pct(pension.pension / Math.max(1, pension.last_pay))} of the last pay ({k(pension.last_pay)}).
                </>
              }
              note="2% a year and the 90% limit are Law 5510. The 70% is our estimate of how much of net pay counts."
            />
            <FormulaCard
              name="6. Pay in later years"
              kinds={[payScenario === "career" ? "law" : payScenario === "public" ? "published" : "assumption", "assumption"]}
              formula={<>Y<sub>t</sub> = pay today × index(later) ÷ index(today) × surprise<sub>t</sub></>}
              numbers={
                lastWork ? (
                  <>
                    Path “{payName}”: {k(explain.career[0].pay)} at {explain.career[0].age} → <b>{k(lastWork.pay)}</b> at {lastWork.age}, before surprises.
                  </>
                ) : (
                  <>No working years are left.</>
                )
              }
              note="Inflation is left out on both sides: pay and returns are measured above inflation. The yearly surprise has a 2% standard deviation."
            />
          </Section>

          <Section
            id="pay"
            title="How pay grows in a teacher's career"
            lead={
              <>
                We used to assume 1% real growth every year. Real teacher pay moves in jumps: small ones with grades, two big ones with career titles, and nothing after about 24 years.
              </>
            }
          >
            {scaleChart && (
              <figure className="rs-figure">
                <figcaption>Net monthly pay of a teacher by years of service, thousand TL, July 2026 prices</figcaption>
                <PlotlyChart data={scaleChart.data} layout={scaleChart.layout} ariaLabel="Teacher net pay by years of service, with titles, without titles and with 1% growth" />
              </figure>
            )}
            <p>
              A new teacher takes home about {tl(scale[0].net)}, a head teacher at the top about {tl(last.net)}:{" "}
              <b>{pct(last.net / scale[0].net - 1)} more</b> above inflation. Grades and steps alone bring only{" "}
              {pct(scaleBasic[30].net / scaleBasic[0].net - 1)}. The titles bring the rest.
            </p>
            <div className="formula">
              gross pay = (indicator + extra indicator + 20 × years) × c + base pay
              <br />
              + (service rate + 65% + title rate) × 9,500 × c + 15,965 × c + side pay
              <br />
              <small>c = 1.575512, the civil-servant pay coefficient for July–December 2026</small>
            </div>
            <div className="scroll">
              <table className="num-table">
                <thead>
                  <tr>
                    <th>Years of service</th><th>Grade / step</th><th>Title</th><th>Extra pay for title</th><th>Gross a month</th><th>Net a month</th><th>Against a new teacher</th>
                  </tr>
                </thead>
                <tbody>
                  {milestones.map((x) => (
                    <tr key={x.years} className={payScenario === "career" && x.years === served ? "sel" : ""}>
                      <td>{x.years}</td><td>{x.grade}/{x.step}</td><td>{x.title}</td>
                      <td>{x.title_pay ? tl(x.title_pay) : "–"}</td><td>{tl(x.gross)}</td><td>{tl(x.net)}</td>
                      <td>+{pct(x.net / scale[0].net - 1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="rs-note">
              Family allowance and extra lessons are not included. {payScenario === "career" && served <= 30 && "The marked row is where this person is today. "}
              Rules: {source("law657")}; {source("steps")}; {source("law7417")}; {source("titles")}; {source("title_pay")}; {source("coef")}.
            </p>

            <h3>Does this match other research?</h3>
            <div className="scroll">
              <table className="num-table">
                <thead>
                  <tr><th>Pay against the start of the career</th><th>10 years</th><th>15 years</th><th>Top</th></tr>
                </thead>
                <tbody>
                  <tr className="sel"><td>Our table with titles (gross)</td>{[10, 15, 30].map((y) => <td key={y}>+{pct(scale[y].gross / scale[0].gross - 1)}</td>)}</tr>
                  <tr><td>Our table without titles (gross)</td>{[10, 15, 30].map((y) => <td key={y}>+{pct(scaleBasic[y].gross / scaleBasic[0].gross - 1)}</td>)}</tr>
                  <tr><td>OECD for Türkiye, 2024 (gross)</td>{(["10", "15", "top"] as const).map((y) => <td key={y}>+{pct(oecd[y] / oecd["0"] - 1)}</td>)}</tr>
                </tbody>
              </table>
            </div>
            <p>
              The OECD figures fall between our two versions, which is what we expect: not every teacher gets every title on time. Three more checks:
            </p>
            <ul className="rs-list">
              <li>Our formula gives the same gross pay as a published payslip for grade 1/1 (86,847.67 TL before seniority pay). {source("payslip")}.</li>
              <li>Published net figures are a little different: about 72,000–73,000 TL for a new teacher and 83,290 TL at grade 1/4 without a title. We get {tl(scale[0].net)} and {tl(scaleBasic[30].net)}, up to 4% lower, probably because those pages count family allowance or the older pension deductions.</li>
              <li>Across all public-sector graduates in Türkiye, people aged 55–59 earn about {pct(evidence.public_by_age[35].index - 1)} more than those aged 20–24. {source("aktug_thesis")}. The published paper adds that public pay varies less than private pay because promotion rules are fixed in advance: {source("aktug_paper")}.</li>
            </ul>
            <p className="rs-note">OECD figures: {source("oecd")}.</p>
          </Section>

          <Section
            id="theory"
            title="The theory"
            lead="Two papers explain why the family should hold stocks at all, and why it should hold fewer of them later."
          >
            <div className="rs-two">
              <article>
                <h3>Merton (1969)</h3>
                <p>A person with savings but no pay splits money between a risky and a safe asset to get the most satisfaction from spending over a lifetime. The best stock share is constant:</p>
                <div className="formula">w* = (μ − r) ÷ (γ · σ²)</div>
                <p className="rs-numbers">(4% − 2%) ÷ ({theory.gamma} × 0.24²) = <b>{pct(theory.merton)}</b></p>
                <p>More expected return raises the share. More risk, or more fear of risk (γ), lowers it.</p>
                <p className="rs-note">{source("merton")}</p>
              </article>
              <article>
                <h3>Cocco, Gomes & Maenhout (2005)</h3>
                <p>Most people also have future pay. Steady pay works like a safe bond the family already owns, so savings can take more risk. With age, less future pay is left, so the stock share should fall.</p>
                <div className="formula">w ≈ w* × (W + H) ÷ W, &nbsp; at most 100%</div>
                <p className="rs-numbers">
                  Savings W = {formatMoney(theory.savings_median[0])}, future pay and pension H = {formatMoney(theory.future_pay_value[0])} today.
                </p>
                <p className="rs-note">The formula is our simplified version of the idea, not the paper's own model. {source("cgm")}</p>
              </article>
            </div>
            {theoryChart && (
              <figure className="rs-figure">
                <figcaption>Share of savings in stocks by age</figcaption>
                <PlotlyChart data={theoryChart.data} layout={theoryChart.layout} ariaLabel="Stock share by age: our rule, Merton with future pay, Merton with savings only" />
              </figure>
            )}
            <p>
              This family's rule starts at {pct(theory.ours[0])}. Merton alone would say {pct(theory.merton)}. The gap is not a mistake: a civil servant's pay and pension are very safe and far larger than the savings, so on this view even a high stock share is a small part of everything the family owns.
            </p>
            <h3>What we took and what we did not</h3>
            <ul className="rs-list">
              <li><b>Taken:</b> two assets, CRRA satisfaction, yearly discounting, pay and pension, no borrowing, risk that falls with age.</li>
              <li><b>Not taken:</b> the papers solve for the best possible decision in every situation. We search a small list of simple rules with simulation. It is easier to check and explain, but a better rule may exist outside the list.</li>
              <li><b>Left out:</b> inflation risk on bonds, uncertain length of life, job loss, housing.</li>
            </ul>
          </Section>

          <Section
            id="choice"
            title="How the rule is chosen"
            lead={`All ${explain.candidates.length} rules are tested on the same ${N_PATHS.toLocaleString("en-US")} futures. A rule that leaves the family below its need in more than 5% of them is dropped. The best score among the rest wins.`}
          >
            <div className="formula">
              score = average over futures of Σ<sub>t</sub> β<sup>t</sup> · u(C<sub>t</sub>), &nbsp; u(C) = (C<sup>1−γ</sup> − 1) ÷ (1 − γ), &nbsp; γ = 2, β = 0.97
            </div>
            <p>
              The score is hard to read, so the table shows it as steady yearly spending that feels just as good (thousand TL). Struck-out rules fail the safety limit.
            </p>
            <div className="scroll">
              <table className="num-table rs-grid">
                <thead>
                  <tr><th>Saving rate</th>{starts.map((g) => <th key={g}>Stocks {formatGlide(g)}</th>)}</tr>
                </thead>
                <tbody>
                  {rates.map((s) => (
                    <tr key={s}>
                      <td>{pct(s)}</td>
                      {starts.map((g) => {
                        const c = candidate(s, g);
                        if (!c) return <td key={g} />;
                        const fails = c.share_paths_short > rec.search.max_short_share + 1e-12;
                        return (
                          <td key={g} className={c.chosen ? "chosen" : fails ? "fails" : ""}>
                            {fails ? <s>{k(c.certainty_equivalent)}</s> : k(c.certainty_equivalent)}
                            <span className="ci">{formatPct(c.share_paths_short)} fall short</span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {best && (
              <p>
                Winner: save <b>{pct(best.saving_rate)}</b>, stocks <b>{formatGlide(best.glide_start)}</b>. The scores of nearby rules are close, so the exact number matters less than the direction. The winner is then tested again on {N_PATHS.toLocaleString("en-US")} new futures, and the plan card shows only those new results.
              </p>
            )}
          </Section>

          <Section
            id="changes"
            title="What changes the advice"
            lead="We change one assumption at a time and run the whole search again. This shows which of our choices really matter."
          >
            {sens ? (
              <div className="scroll">
                <table className="num-table rs-sens">
                  <thead>
                    <tr><th>If…</th><th>Saving rate</th><th>Stocks now</th><th>Save this year</th><th>Median savings at {h.retire_age}</th><th>Falls short</th></tr>
                  </thead>
                  <tbody>
                    {sens.map((x, i) => (
                      <tr key={x.label} className={i === 0 ? "sel" : ""}>
                        <td>{x.label}{x.change && <span className="ci">{x.change}</span>}</td>
                        {(["saving_rate", "stock_share"] as const).map((f) => (
                          <td key={f} className={Math.abs(x[f] - sens[0][f]) > 1e-9 ? "best" : ""}>{pct(x[f])}</td>
                        ))}
                        <td>{formatYearlyMoney(x.save)}</td>
                        <td>{formatMoney(x.wealth_at_retirement)}</td>
                        <td>{formatPct(x.share_short)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p role="status">Running the search again for each case…</p>
            )}
            <p className="rs-note">Green: the advice differs from the current settings.</p>
          </Section>

          <Section
            id="one-future"
            title="One future, year by year"
            lead="Pick any of the 1,000 futures and follow the money. Every line can be checked with a calculator using formula 3."
          >
            <div className="rs-picker">
              <label>
                Future number{" "}
                <input
                  type="number"
                  min={1}
                  max={N_PATHS}
                  value={path + 1}
                  onChange={(e) => {
                    const n = Math.round(Number(e.target.value));
                    if (n >= 1 && n <= N_PATHS) setPath(n - 1);
                  }}
                />
              </label>
              <button type="button" className="tab-btn" onClick={() => setPath(Math.floor(Math.random() * N_PATHS))}>Random future</button>
              <button type="button" className="tab-btn" onClick={() => setAllYears((v) => !v)}>
                {allYears ? "Show key years only" : `Show all ${rows.length} years`}
              </button>
            </div>
            <div className="scroll">
              <table className="num-table rs-future">
                <thead>
                  <tr><th>Age</th><th>Savings at start</th><th>+ Pay or pension</th><th>− Spending</th><th>= Invested</th><th>Stock share</th><th>Stock return</th><th>Total return</th><th>Savings at end</th></tr>
                </thead>
                <tbody>
                  {shownRows.map((x) => (
                    <tr key={x.age} className={x.age === h.retire_age ? "sel" : ""}>
                      <td>{x.age}{x.age === h.retire_age && <span className="ci">retires</span>}</td>
                      <td>{k(x.start)}</td><td>{k(x.income)}</td>
                      <td className={x.spend < x.need - 1e-6 ? "short" : ""}>{k(x.spend)}</td>
                      <td>{k(x.invested)}</td><td>{pct(x.stock_share)}</td><td>{pct(x.stock_return, 1)}</td>
                      <td>{pct(x.portfolio_return, 1)}</td><td>{k(x.end)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="rs-note">Thousand TL a year in today's money. Bonds always return 2%. Red spending is below the family's need.</p>
          </Section>

          <Section
            id="sources"
            title="Every number and its source"
            lead="Who decided each value, why, and what happens when it changes."
          >
            <div className="tab-group" role="group" aria-label="Filter by who decided">
              {(["all", "law", "published", "assumption", "input"] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={kindFilter === kind}
                  className={kindFilter === kind ? "tab-btn active" : "tab-btn"}
                  onClick={() => setKindFilter(kind)}
                >
                  {kind === "all" ? "All" : KIND_LABEL[kind]}
                </button>
              ))}
            </div>
            <div className="scroll">
              <table className="rs-params">
                <thead>
                  <tr><th>Number or rule</th><th>Value</th><th>Who decided</th><th>Why, and what it does</th></tr>
                </thead>
                <tbody>
                  {params.map((x) => (
                    <tr key={x.name}>
                      <td>{x.name}<span className="ci">{x.group}</span></td>
                      <td>{x.value}</td>
                      <td><Kind kind={x.kind} /></td>
                      <td>
                        {x.why} <span className="rs-effect">{x.effect}</span>
                        {x.sources.map((s) => <span key={s} className="rs-src">{source(s)}</span>)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </main>
      </div>
      <footer>Educational tool, not personal financial advice. The example families are made up; their pay figures are sourced.</footer>
    </div>
  );
}
