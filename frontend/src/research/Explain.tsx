import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { formatGlide, formatMoney, formatPct, formatYearlyMoney } from "../format";
import { EvidenceKind, Household, PayScenarioId, RecommendResponse } from "../types";
import "./research.css";

/** Click-to-explain: a small "How?" button next to a number opens a panel with the formula,
 *  this family's own numbers in it, and who decided the rule. */

export type TopicId =
  | "saving_rate"
  | "save"
  | "spend"
  | "stock_share"
  | "stocks"
  | "bonds"
  | "retirement"
  | "shortfall"
  | "equivalent";

export const KIND_LABEL: Record<EvidenceKind, string> = {
  law: "Set by law",
  published: "Published data",
  assumption: "Our assumption",
  input: "Typed in by you",
};

interface Topic {
  title: string;
  what: string;
  formula: ReactNode;
  numbers: ReactNode;
  basis: { kind: EvidenceKind; text: string }[];
  section: string;
}

export interface ExplainData {
  rec: RecommendResponse;
  household: Household;
  payScenario: PayScenarioId;
}

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

export function buildTopic(id: TopicId, { rec, household, payScenario }: ExplainData): Topic {
  const p = rec.this_year;
  const r = rec.rule;
  const ret = rec.retirement;
  const s = rec.search;
  const sum = rec.comparison.recommended.summary;
  const equity = Math.round(p.equity_weight * 100);
  const payBasis: Topic["basis"][number] =
    payScenario === "career"
      ? { kind: "law", text: "Future pay follows the teacher pay table: grades, steps and career titles." }
      : payScenario === "public"
        ? { kind: "published", text: "Future pay follows income by age of public-sector graduates in Türkiye." }
        : { kind: "assumption", text: "Future pay follows the simple path you picked." };

  switch (id) {
    case "saving_rate":
      return {
        title: "Saving rate",
        what: "The share of net pay to put aside every working year. The computer picks it; nobody typed it in.",
        formula: (
          <>
            best rule = highest score among rules with
            <br />
            chance of falling short ≤ {pct(s.max_short_share)}
          </>
        ),
        numbers: (
          <>
            We tried {s.saving_rates.length} saving rates ({pct(Math.min(...s.saving_rates))} to{" "}
            {pct(Math.max(...s.saving_rates))}) with {s.glide_starts.length} stock paths:{" "}
            {s.n_candidates} rules. {s.n_feasible} passed the safety limit. The best score saves{" "}
            <b>{pct(r.saving_rate)}</b>.
          </>
        ),
        basis: [
          { kind: "assumption", text: "The list of rates and the 5% safety limit are ours." },
          { kind: "published", text: "The score uses the CRRA utility found in Merton (1969)." },
        ],
        section: "choice",
      };
    case "save":
      return p.working
        ? {
            title: "Save this year",
            what: "What leaves the pay and goes into savings this year.",
            formula: <>saving = saving rate × net pay, but spending never drops below need</>,
            numbers: (
              <>
                {pct(r.saving_rate)} × {formatYearlyMoney(p.income)} ={" "}
                {formatYearlyMoney(r.saving_rate * p.income)}.{" "}
                {p.need_guard_binding ? (
                  <>
                    That would push spending below need, so saving is cut to{" "}
                    <b>{formatYearlyMoney(p.save)}</b>.
                  </>
                ) : (
                  <>
                    Spending stays above the need of {formatYearlyMoney(p.need)}, so nothing is cut:{" "}
                    <b>{formatYearlyMoney(p.save)}</b>.
                  </>
                )}
              </>
            ),
            basis: [
              { kind: "input", text: "Net pay and need are yours." },
              { kind: "assumption", text: "“Needs come first” is our rule." },
            ],
            section: "formulas",
          }
        : {
            title: "Withdraw this year",
            what: "What a retired family takes out of savings this year.",
            formula: <>withdrawal = withdrawal rate × savings</>,
            numbers: (
              <>
                {pct(r.withdrawal_rate)} × {formatYearlyMoney(household.wealth)} ={" "}
                <b>{formatYearlyMoney(-p.save)}</b>
              </>
            ),
            basis: [{ kind: "assumption", text: "4% a year is a common rule of thumb we adopted." }],
            section: "formulas",
          };
    case "spend":
      return {
        title: "Spend this year",
        what: "What is left for living after saving.",
        formula: p.working ? <>spending = net pay − saving</> : <>spending = pension + withdrawal</>,
        numbers: (
          <>
            {formatYearlyMoney(p.income)} {p.save >= 0 ? "−" : "+"} {formatYearlyMoney(Math.abs(p.save))} ={" "}
            <b>{formatYearlyMoney(p.spend)}</b>. Need: {formatYearlyMoney(household.spending_need)}
            {household.children > 0 && (
              <>
                {" "}
                + {household.children} × {formatYearlyMoney(household.need_per_child)} for children
              </>
            )}{" "}
            = {formatYearlyMoney(p.need)}.
          </>
        ),
        basis: [{ kind: "input", text: "Pay, need and children are yours." }],
        section: "formulas",
      };
    case "stock_share":
      return {
        title: "Stock share",
        what: "The part of savings kept in the stock fund. It falls by one point every year, so there is less risk close to retirement.",
        formula: <>stock share = {formatGlide(r.glide_start)}</>,
        numbers: (
          <>
            {r.glide_start} − {p.age} = <b>{equity}%</b> now, {r.glide_start} − {ret.age} ={" "}
            {Math.round(r.equity_at_retirement * 100)}% at {ret.age}. The number {r.glide_start} won
            against {s.glide_starts.filter((g) => g !== r.glide_start).join(", ")}.
          </>
        ),
        basis: [
          { kind: "published", text: "Less risk with age: Cocco, Gomes & Maenhout (2005)." },
          { kind: "assumption", text: "The straight line and the list of start numbers are ours." },
        ],
        section: "theory",
      };
    case "stocks":
    case "bonds": {
      const stock = id === "stocks";
      return {
        title: stock ? "Money in the stock fund" : "Money in government bonds",
        what: stock
          ? "The risky part of savings: a fund that follows BIST 100."
          : "The low-risk part of savings: Turkish government bonds (DİBS).",
        formula: stock ? (
          <>stocks = stock share × (savings today + saving this year)</>
        ) : (
          <>bonds = (1 − stock share) × (savings today + saving this year)</>
        ),
        numbers: (
          <>
            {stock ? equity : 100 - equity}% × ({formatYearlyMoney(household.wealth)}{" "}
            {p.save >= 0 ? "+" : "−"} {formatYearlyMoney(Math.abs(p.save))}) ={" "}
            <b>{formatYearlyMoney(stock ? p.equity : p.bonds)}</b>
          </>
        ),
        basis: stock
          ? [
              { kind: "assumption", text: "Average return 4% a year above inflation." },
              { kind: "published", text: "Volatility 24% a year, from BIST 100 data 2018–2025." },
            ]
          : [{ kind: "assumption", text: "2% a year above inflation, below TÜİK's latest 3.62%." }],
        section: "formulas",
      };
    }
    case "retirement":
      return {
        title: `Savings at ${ret.age}`,
        what: `The plan is run through ${s.n_paths.toLocaleString("en-US")} possible futures. Sorting the results gives the range.`,
        formula: (
          <>
            W<sub>t+1</sub> = (W<sub>t</sub> + Y<sub>t</sub> − C<sub>t</sub>) × (1 + return
            <sub>t+1</sub>)
          </>
        ),
        numbers: (
          <>
            Starting from {formatYearlyMoney(household.wealth)}: a quarter of futures end below{" "}
            {formatMoney(ret.wealth_p25)}, half below <b>{formatMoney(ret.wealth_p50)}</b>, three
            quarters below {formatMoney(ret.wealth_p75)}. One in twenty ends below{" "}
            {formatMoney(ret.wealth_p5)}.
          </>
        ),
        basis: [payBasis, { kind: "assumption", text: "Average returns of stocks and bonds." }],
        section: "one-future",
      };
    case "shortfall":
      return {
        title: "Chance of falling short",
        what: "How often the plan fails: futures where spending is below need in at least one year.",
        formula: <>futures with at least one bad year ÷ all futures</>,
        numbers: (
          <>
            {Math.round(sum.share_paths_short * s.n_paths).toLocaleString("en-US")} ÷{" "}
            {s.n_paths.toLocaleString("en-US")} = <b>{formatPct(sum.share_paths_short)}</b>. These
            futures were not used when the rule was chosen, so the result is not flattered.
          </>
        ),
        basis: [{ kind: "assumption", text: "Rules above 5% are thrown out in the search." }],
        section: "choice",
      };
    case "equivalent":
      return {
        title: "CRRA equivalent spending",
        what: "One number for a whole life of good and bad years: the steady yearly spending that feels just as good.",
        formula: (
          <>
            u(C) = (C<sup>1−γ</sup> − 1) ÷ (1 − γ), &nbsp; score = average of Σ β<sup>t</sup> u(C
            <sub>t</sub>)
          </>
        ),
        numbers: (
          <>
            With γ = 2 and β = 0.97 the recommended rule is worth{" "}
            <b>{sum.draft_ce !== undefined ? formatYearlyMoney(sum.draft_ce) : "—"}</b> a year.
          </>
        ),
        basis: [
          { kind: "published", text: "The form of the score: Merton (1969)." },
          { kind: "assumption", text: "γ = 2 and β = 0.97 are our choices." },
        ],
        section: "choice",
      };
  }
}

const OpenTopic = createContext<((id: TopicId) => void) | null>(null);

export function How({ id, label }: { id: TopicId; label: string }) {
  const open = useContext(OpenTopic);
  if (!open) return null;
  return (
    <button
      type="button"
      className="how"
      aria-label={`How is this calculated: ${label}`}
      onClick={() => open(id)}
    >
      How?
    </button>
  );
}

export function ExplainProvider({ data, children }: { data: ExplainData | null; children: ReactNode }) {
  const [topicId, setTopicId] = useState<TopicId | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const topic = topicId && data ? buildTopic(topicId, data) : null;
  const isOpen = topic !== null;

  useEffect(() => {
    const el = dialogRef.current;
    if (isOpen && el && !el.open) el.showModal();
  }, [isOpen]);

  return (
    <OpenTopic.Provider value={data ? setTopicId : null}>
      {children}
      {topic && (
        <dialog
          ref={dialogRef}
          className="how-panel"
          aria-labelledby="how-title"
          onClose={() => setTopicId(null)}
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.close();
          }}
        >
          <div className="how-body">
            <div className="how-head">
              <h2 id="how-title">{topic.title}</h2>
              <button type="button" className="how-close" onClick={() => dialogRef.current?.close()}>
                Close
              </button>
            </div>
            <p>{topic.what}</p>
            <h3>Formula</h3>
            <div className="formula">{topic.formula}</div>
            <h3>With this family's numbers</h3>
            <p className="how-numbers">{topic.numbers}</p>
            <h3>Who decided this?</h3>
            <ul className="how-basis">
              {topic.basis.map((b) => (
                <li key={b.text}>
                  <span className={`kind ${b.kind}`}>{KIND_LABEL[b.kind]}</span> {b.text}
                </li>
              ))}
            </ul>
            <a className="how-more" href={`#/research/${topic.section}`}>
              Read more on the Research page
            </a>
          </div>
        </dialog>
      )}
    </OpenTopic.Provider>
  );
}
