import { useState } from "react";
import {
  formatMoney,
  formatPerMonth,
  formatYearlyMoney,
  monthlyToYearly,
  needToday,
  yearlyToMonthly,
} from "../format";
import {
  BEQUEST_MAP,
  describeProfileBadge,
  PATIENCE_MAP,
  RISK_MAP,
  SAFETY_MAP,
} from "../lib/wizardProfile";
import {
  BequestProfile,
  ExampleHousehold,
  Household,
  PatienceProfile,
  PayScenarioId,
  RecommendResponse,
  RiskProfile,
  SafetyProfile,
  WizardProfile,
} from "../types";

export type WizardStep = 1 | 2 | 3;

interface AdvisorWizardProps {
  step: WizardStep;
  examples: ExampleHousehold[];
  presetKey: string;
  household: Household;
  payScenario: PayScenarioId;
  wizardProfile: WizardProfile;
  rec: RecommendResponse | null;
  validationError: string | null;
  onChangeStep: (step: WizardStep) => void;
  onSelectPreset: (ex: ExampleHousehold) => void;
  onChangeHousehold: (next: Household) => void;
  onChangePayScenario: (id: PayScenarioId) => void;
  onChangeProfile: (next: WizardProfile) => void;
  onComplete: () => void;
}

const CAREER_CARDS: {
  id: PayScenarioId;
  title: string;
  tag: string;
  desc: string;
}[] = [
  {
    id: "career",
    title: "Teacher (Law 657)",
    tag: "Grades + Titles",
    desc: "Automatic grade/step progression plus Specialist (10y) & Head teacher (20y) raises.",
  },
  {
    id: "civil",
    title: "Clerk & Nurse (Law 657)",
    tag: "Dual Public",
    desc: "Grade/step career progression for civil-service clerk and nurse households.",
  },
  {
    id: "public",
    title: "Public Graduate",
    tag: "Aktuğ Curve",
    desc: "Empirical Turkish public-sector university graduate age-earnings path.",
  },
  {
    id: "flat",
    title: "Private / Steady",
    tag: "Inflation-linked",
    desc: "Pay keeps pace with inflation over your working years without public-sector scales.",
  },
];

const RISK_OPTIONS: { id: RiskProfile; title: string; desc: string }[] = [
  {
    id: "cautious",
    title: "Protect my peace of mind",
    desc: "Big drops stress me out. I prefer steadier savings even if long-run growth is slower.",
  },
  {
    id: "balanced",
    title: "Stay the course",
    desc: "I can handle normal market ups and downs if my essential bills stay protected.",
  },
  {
    id: "growth",
    title: "Lean into long-term growth",
    desc: "Short-term dips don't bother me — I want higher upside while I still have years to work.",
  },
];

const PATIENCE_OPTIONS: { id: PatienceProfile; title: string; desc: string }[] = [
  {
    id: "today",
    title: "Enjoy more today",
    desc: "Keep more room in my budget now while still covering retirement essentials.",
  },
  {
    id: "balanced",
    title: "Balance today & later",
    desc: "Smooth my standard of living fairly across working years and retirement.",
  },
  {
    id: "future",
    title: "Prioritize retirement comfort",
    desc: "Happy to set aside more today so retirement feels generous and worry-free.",
  },
];

const BEQUEST_OPTIONS: { id: BequestProfile; title: string; desc: string }[] = [
  {
    id: "none",
    title: "Spend it on my life",
    desc: "My goal is my own household's lifetime security, not leaving leftover wealth.",
  },
  {
    id: "some",
    title: "Leave a modest cushion",
    desc: "I would like a meaningful safety buffer remaining for family at the end.",
  },
  {
    id: "strong",
    title: "Leave a strong legacy",
    desc: "Passing substantial wealth to children or heirs is a core priority for me.",
  },
];

const SAFETY_OPTIONS: { id: SafetyProfile; title: string; desc: string }[] = [
  {
    id: "strict",
    title: "Almost never (≤ 2%)",
    desc: "Keep my essential monthly budget protected in at least 98 out of 100 futures.",
  },
  {
    id: "standard",
    title: "Rarely (≤ 5%)",
    desc: "Standard protection — essentials covered in at least 95 out of 100 futures.",
  },
  {
    id: "flexible",
    title: "Can tighten if needed (≤ 10%)",
    desc: "I have flexibility to trim costs in tough years in exchange for stronger growth.",
  },
];

export function AdvisorWizard({
  step,
  examples,
  presetKey,
  household,
  payScenario,
  wizardProfile,
  rec,
  validationError,
  onChangeStep,
  onSelectPreset,
  onChangeHousehold,
  onChangePayScenario,
  onChangeProfile,
  onComplete,
}: AdvisorWizardProps) {
  const [showCustomNeed, setShowCustomNeed] = useState(false);
  const [showDerivedParams, setShowDerivedParams] = useState(false);

  const serviceYearsNow = Math.max(0, household.age - household.service_start_age);
  const yearsLeft = Math.max(0, household.retire_age - household.age);
  const needInfo = needToday(household, rec?.this_year.need_parts);

  function setInt<K extends "age" | "service_start_age" | "retire_age" | "children" | "mortgage_years">(
    key: K,
    raw: string
  ) {
    const n = Number(raw);
    onChangeHousehold({ ...household, [key]: Number.isFinite(n) ? Math.round(n) : 0 });
  }

  function setNum<K extends "wealth" | "spending_need" | "need_per_child">(key: K, raw: string) {
    const n = Number(raw);
    onChangeHousehold({ ...household, [key]: Number.isFinite(n) ? Math.max(0, n) : 0 });
  }

  function setMonthly<K extends "income" | "partner_income" | "rent" | "mortgage_payment">(
    key: K,
    raw: string
  ) {
    const n = Number(raw);
    onChangeHousehold({
      ...household,
      [key]: monthlyToYearly(Number.isFinite(n) ? Math.max(0, n) : 0),
    });
  }

  function handleNext() {
    if (validationError) return;
    if (step < 3) onChangeStep((step + 1) as WizardStep);
    else onComplete();
  }

  return (
    <main className="adv-wizard-shell">
      <div className="adv-wizard-container">
        {/* Top calibrated quick-start strip */}
        <div className="adv-quickstart">
          <div className="adv-quickstart-left">
            <span className="adv-eyebrow">Calibrated Türkiye profiles</span>
            <div className="adv-preset-pills" role="group" aria-label="Sample households">
              {examples.map((ex) => (
                <button
                  key={ex.key}
                  type="button"
                  className={`adv-pill ${presetKey === ex.key ? "is-active" : ""}`}
                  onClick={() => onSelectPreset(ex)}
                >
                  {ex.name}
                </button>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="adv-skip-link"
            disabled={Boolean(validationError)}
            onClick={onComplete}
          >
            Skip to my plan &rarr;
          </button>
        </div>

        {/* Clean 4-step progress header */}
        <nav className="adv-stepper" aria-label="Plan setup steps">
          {(
            [
              [1, "You & Career"],
              [2, "Family & Home"],
              [3, "Your Preferences"],
              [4, "Your Plan"],
            ] as const
          ).map(([idx, label]) => {
            const isCurrent = idx === step;
            const isDone = idx < step;
            return (
              <button
                key={idx}
                type="button"
                className={`adv-step-item ${isCurrent ? "is-current" : ""} ${isDone ? "is-done" : ""}`}
                disabled={idx === 4 && Boolean(validationError)}
                onClick={() => {
                  if (idx === 4) onComplete();
                  else onChangeStep(idx as WizardStep);
                }}
              >
                <span className="adv-step-num">{isDone ? "✓" : idx}</span>
                <span className="adv-step-label">{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Step Card */}
        <section className="adv-card">
          {step === 1 && (
            <div className="adv-step-body">
              <header className="adv-step-head">
                <h1>Tell us about your career path</h1>
                <p>
                  Your career determines how your real pay grows over time and how much your SGK
                  Law 5510 pension will cover.
                </p>
              </header>

              <div className="adv-field-group">
                <span className="adv-group-title">Career pay track</span>
                <div className="adv-choice-grid adv-choice-2">
                  {CAREER_CARDS.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      className={`adv-choice-card ${payScenario === card.id ? "is-selected" : ""}`}
                      aria-pressed={payScenario === card.id}
                      onClick={() => onChangePayScenario(card.id)}
                    >
                      <div className="adv-choice-top">
                        <strong>{card.title}</strong>
                        <span className="adv-choice-tag">{card.tag}</span>
                      </div>
                      <p>{card.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="adv-field-group">
                <span className="adv-group-title">Age &amp; timeline</span>
                <div className="adv-input-row adv-input-3">
                  <label className="adv-num-box">
                    <span>Current age</span>
                    <div className="adv-num-wrap">
                      <input
                        type="number"
                        min={18}
                        max={70}
                        value={household.age}
                        onChange={(e) => setInt("age", e.target.value)}
                      />
                      <em>yrs</em>
                    </div>
                  </label>
                  <label className="adv-num-box">
                    <span>Started working at</span>
                    <div className="adv-num-wrap">
                      <input
                        type="number"
                        min={16}
                        max={70}
                        value={household.service_start_age}
                        onChange={(e) => setInt("service_start_age", e.target.value)}
                      />
                      <em>yrs</em>
                    </div>
                  </label>
                  <label className="adv-num-box">
                    <span>Target retirement</span>
                    <div className="adv-num-wrap">
                      <input
                        type="number"
                        min={40}
                        max={80}
                        value={household.retire_age}
                        onChange={(e) => setInt("retire_age", e.target.value)}
                      />
                      <em>yrs</em>
                    </div>
                  </label>
                </div>
                <div className="adv-inline-hint">
                  {serviceYearsNow} years worked so far &middot; {yearsLeft} working years ahead
                  until age {household.retire_age}.
                </div>
              </div>

              <div className="adv-field-group">
                <span className="adv-group-title">Household monthly net take-home pay</span>
                <div className="adv-input-row adv-input-2">
                  <label className="adv-num-box">
                    <span>Your monthly net pay</span>
                    <div className="adv-num-wrap">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={yearlyToMonthly(household.income)}
                        onChange={(e) => setMonthly("income", e.target.value)}
                      />
                      <em>k TL / mo</em>
                    </div>
                  </label>
                  <label className="adv-num-box">
                    <span>Partner&apos;s monthly net pay (0 if none)</span>
                    <div className="adv-num-wrap">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={yearlyToMonthly(household.partner_income)}
                        onChange={(e) => setMonthly("partner_income", e.target.value)}
                      />
                      <em>k TL / mo</em>
                    </div>
                  </label>
                </div>
                <div className="adv-inline-hint">
                  Combined household income:{" "}
                  <strong>
                    {formatPerMonth(household.income + household.partner_income)} / month
                  </strong>{" "}
                  ({formatYearlyMoney(household.income + household.partner_income)} / year in Nov
                  2026 TL).
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="adv-step-body">
              <header className="adv-step-head">
                <h1>Family, home &amp; current savings</h1>
                <p>
                  We use your household setup to estimate essential monthly bills — so your plan
                  never asks you to over-save at the expense of daily needs.
                </p>
              </header>

              <div className="adv-field-group">
                <span className="adv-group-title">Housing situation</span>
                <div className="adv-choice-grid adv-choice-3">
                  {(
                    [
                      ["rent", "Renting", "Monthly rent continues in real terms."],
                      ["own", "Own home", "No rent or home loan payments left."],
                      ["mortgage", "Home loan", "Fixed-TL payments lighten with inflation."],
                    ] as const
                  ).map(([id, title, desc]) => (
                    <button
                      key={id}
                      type="button"
                      className={`adv-choice-card ${household.housing === id ? "is-selected" : ""}`}
                      aria-pressed={household.housing === id}
                      onClick={() => onChangeHousehold({ ...household, housing: id })}
                    >
                      <strong>{title}</strong>
                      <p>{desc}</p>
                    </button>
                  ))}
                </div>

                {household.housing === "rent" && (
                  <div className="adv-sub-inputs">
                    <label className="adv-num-box">
                      <span>Monthly rent</span>
                      <div className="adv-num-wrap">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={yearlyToMonthly(household.rent)}
                          onChange={(e) => setMonthly("rent", e.target.value)}
                        />
                        <em>k TL / mo</em>
                      </div>
                    </label>
                  </div>
                )}

                {household.housing === "mortgage" && (
                  <div className="adv-sub-inputs adv-input-row adv-input-2">
                    <label className="adv-num-box">
                      <span>Monthly loan payment</span>
                      <div className="adv-num-wrap">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={yearlyToMonthly(household.mortgage_payment)}
                          onChange={(e) => setMonthly("mortgage_payment", e.target.value)}
                        />
                        <em>k TL / mo</em>
                      </div>
                    </label>
                    <label className="adv-num-box">
                      <span>Loan years remaining</span>
                      <div className="adv-num-wrap">
                        <input
                          type="number"
                          min={0}
                          max={40}
                          value={household.mortgage_years}
                          onChange={(e) => setInt("mortgage_years", e.target.value)}
                        />
                        <em>yrs</em>
                      </div>
                    </label>
                  </div>
                )}
              </div>

              <div className="adv-input-row adv-input-2">
                <div className="adv-field-group">
                  <span className="adv-group-title">Children at home</span>
                  <div className="adv-stepper-control">
                    <button
                      type="button"
                      aria-label="Decrease children"
                      disabled={household.children <= 0}
                      onClick={() =>
                        onChangeHousehold({
                          ...household,
                          children: Math.max(0, household.children - 1),
                        })
                      }
                    >
                      &minus;
                    </button>
                    <strong>
                      {household.children}{" "}
                      <span>{household.children === 1 ? "child" : "children"}</span>
                    </strong>
                    <button
                      type="button"
                      aria-label="Increase children"
                      disabled={household.children >= 8}
                      onClick={() =>
                        onChangeHousehold({
                          ...household,
                          children: Math.min(8, household.children + 1),
                        })
                      }
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="adv-field-group">
                  <span className="adv-group-title">Everyday transport</span>
                  <div className="adv-choice-grid adv-choice-2">
                    <button
                      type="button"
                      className={`adv-choice-card adv-choice-compact ${household.car === false ? "is-selected" : ""}`}
                      aria-pressed={household.car === false}
                      onClick={() => onChangeHousehold({ ...household, car: false })}
                    >
                      <strong>Public transit</strong>
                    </button>
                    <button
                      type="button"
                      className={`adv-choice-card adv-choice-compact ${household.car === true ? "is-selected" : ""}`}
                      aria-pressed={household.car === true}
                      onClick={() => onChangeHousehold({ ...household, car: true })}
                    >
                      <strong>Own a car</strong>
                    </button>
                  </div>
                </div>
              </div>

              <div className="adv-field-group">
                <span className="adv-group-title">Savings &amp; investments today</span>
                <label className="adv-num-box adv-num-wide">
                  <span>Total investable savings right now</span>
                  <div className="adv-num-wrap">
                    <input
                      type="number"
                      min={0}
                      step={25}
                      value={household.wealth}
                      onChange={(e) => setNum("wealth", e.target.value)}
                    />
                    <em>k TL ({formatMoney(household.wealth)})</em>
                  </div>
                </label>
              </div>

              {/* Calibrated monthly need summary + optional override */}
              <div className="adv-need-banner">
                <div>
                  <span className="adv-eyebrow">Estimated essential household need (TÜİK 2025)</span>
                  <div className="adv-need-val">
                    <strong>{formatPerMonth(needInfo.total)} / month</strong>{" "}
                    <span>({formatYearlyMoney(needInfo.total)} / yr)</span>
                  </div>
                  <div className="adv-need-parts">{needInfo.text}</div>
                </div>
                <button
                  type="button"
                  className="lp-link-btn"
                  onClick={() => setShowCustomNeed((v) => !v)}
                >
                  {showCustomNeed ? "Hide details" : "Customize bills"}
                </button>
              </div>

              {showCustomNeed && (
                <div className="adv-input-row adv-input-2 adv-sub-inputs">
                  <label className="adv-num-box">
                    <span>Yearly basics (excl. housing &amp; travel)</span>
                    <div className="adv-num-wrap">
                      <input
                        type="number"
                        min={0}
                        step={10}
                        value={household.spending_need}
                        onChange={(e) => setNum("spending_need", e.target.value)}
                      />
                      <em>k TL / yr</em>
                    </div>
                  </label>
                  <label className="adv-num-box">
                    <span>Extra yearly cost per child</span>
                    <div className="adv-num-wrap">
                      <input
                        type="number"
                        min={0}
                        step={5}
                        value={household.need_per_child}
                        onChange={(e) => setNum("need_per_child", e.target.value)}
                      />
                      <em>k TL / yr</em>
                    </div>
                  </label>
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="adv-step-body">
              <header className="adv-step-head">
                <h1>How do you think about risk &amp; the future?</h1>
                <p>
                  There is no single right plan — your answers personalize how our engine weighs
                  market volatility, today&apos;s lifestyle, legacy, and budget safety.
                </p>
              </header>

              <div className="adv-pref-section">
                <span className="adv-group-title">
                  1. If the stock market fell 30% in a bad year, what feels closest to you?
                </span>
                <div className="adv-choice-grid adv-choice-3">
                  {RISK_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`adv-choice-card ${wizardProfile.risk === opt.id ? "is-selected" : ""}`}
                      aria-pressed={wizardProfile.risk === opt.id}
                      onClick={() => onChangeProfile({ ...wizardProfile, risk: opt.id })}
                    >
                      <strong>{opt.title}</strong>
                      <p>{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="adv-pref-section">
                <span className="adv-group-title">
                  2. How do you weigh today&apos;s lifestyle against retirement comfort?
                </span>
                <div className="adv-choice-grid adv-choice-3">
                  {PATIENCE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`adv-choice-card ${wizardProfile.patience === opt.id ? "is-selected" : ""}`}
                      aria-pressed={wizardProfile.patience === opt.id}
                      onClick={() => onChangeProfile({ ...wizardProfile, patience: opt.id })}
                    >
                      <strong>{opt.title}</strong>
                      <p>{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="adv-pref-section">
                <span className="adv-group-title">
                  3. How important is leaving wealth behind at the end of life?
                </span>
                <div className="adv-choice-grid adv-choice-3">
                  {BEQUEST_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`adv-choice-card ${wizardProfile.bequest === opt.id ? "is-selected" : ""}`}
                      aria-pressed={wizardProfile.bequest === opt.id}
                      onClick={() => onChangeProfile({ ...wizardProfile, bequest: opt.id })}
                    >
                      <strong>{opt.title}</strong>
                      <p>{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              <div className="adv-pref-section">
                <span className="adv-group-title">
                  4. How strictly should your plan protect essential household bills?
                </span>
                <div className="adv-choice-grid adv-choice-3">
                  {SAFETY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`adv-choice-card ${wizardProfile.safety === opt.id ? "is-selected" : ""}`}
                      aria-pressed={wizardProfile.safety === opt.id}
                      onClick={() => onChangeProfile({ ...wizardProfile, safety: opt.id })}
                    >
                      <strong>{opt.title}</strong>
                      <p>{opt.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Transparent profile badge */}
              <div className="adv-profile-preview">
                <div>
                  <span className="adv-eyebrow">Your derived financial personality</span>
                  <strong>{describeProfileBadge(wizardProfile)}</strong>
                </div>
                <button
                  type="button"
                  className="lp-link-btn"
                  onClick={() => setShowDerivedParams((v) => !v)}
                >
                  {showDerivedParams ? "Hide model parameters" : "How answers map to model"}
                </button>
              </div>

              {showDerivedParams && (
                <div className="adv-derived-strip">
                  <span>
                    Risk aversion <code>&gamma; = {RISK_MAP[wizardProfile.risk].gamma.toFixed(1)}</code>
                  </span>
                  <span>
                    Patience <code>&beta; = {PATIENCE_MAP[wizardProfile.patience].beta.toFixed(2)}</code>
                  </span>
                  <span>
                    Legacy weight <code>&lambda; = {BEQUEST_MAP[wizardProfile.bequest].lambda.toFixed(1)}</code>
                  </span>
                  <span>
                    Shortfall limit <code>&le; {Math.round(SAFETY_MAP[wizardProfile.safety].maxShort * 100)}%</code>
                  </span>
                </div>
              )}
            </div>
          )}

          {validationError && (
            <div className="adv-alert-error" role="alert">
              {validationError}
            </div>
          )}

          <footer className="adv-card-foot">
            {step > 1 ? (
              <button
                type="button"
                className="lp-btn lp-btn-outline"
                onClick={() => onChangeStep((step - 1) as WizardStep)}
              >
                &larr; Back
              </button>
            ) : (
              <span className="adv-foot-note">All figures are in real Nov 2026 TL.</span>
            )}

            <button
              type="button"
              className="lp-primary-btn adv-cta"
              disabled={Boolean(validationError)}
              onClick={handleNext}
            >
              {step < 3 ? "Continue →" : "Build My Personal Plan →"}
            </button>
          </footer>
        </section>
      </div>
    </main>
  );
}
