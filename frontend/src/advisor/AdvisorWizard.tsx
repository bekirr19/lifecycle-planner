import { CSSProperties, ReactNode, useState } from "react";
import { needToday } from "../format";
import { describeProfileBadge } from "../lib/wizardProfile";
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

export type WizardStep = 1 | 2 | 3 | 4 | 5 | 6;

const TOTAL_STEPS = 6;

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

/** Exact integer TL for a yearly thousand-TL figure (e.g. 1041 -> 86750). */
function monthlyTLValue(yearlyThousandTL: number): number {
  return Math.round((yearlyThousandTL / 12) * 1000);
}

/** Format a thousand-TL figure into readable consumer TL (e.g. 86.75 k -> "86,750 TL"). */
function fmtRealTL(thousandTL: number): string {
  return `${Math.round(thousandTL * 1000).toLocaleString("en-US")} TL`;
}

function fmtMonthlyRealTL(yearlyThousandTL: number): string {
  return fmtRealTL(yearlyThousandTL / 12);
}

/**
 * Consumer-friendly currency input: lets the user clear, backspace, paste, or type
 * any exact TL amount freely without rounding jumps or cursor fights, and formats
 * cleanly with commas once blurred.
 */
function TLNumberInput({
  value,
  onChange,
  ariaLabel,
  suffix,
  large = false,
}: {
  value: number;
  onChange: (realTL: number) => void;
  ariaLabel: string;
  suffix: string;
  large?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const display = draft !== null ? draft : value > 0 ? value.toLocaleString("en-US") : "0";

  function parseDigits(raw: string): number {
    const cleaned = raw.replace(/[^0-9]/g, "");
    if (!cleaned) return 0;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  }

  return (
    <div className={large ? "adv-num-wrap adv-num-lg" : "adv-num-wrap"}>
      <input
        type="text"
        inputMode="numeric"
        aria-label={ariaLabel}
        value={display}
        onFocus={(e) => {
          const plain = value > 0 ? String(Math.round(value)) : "";
          setDraft(plain);
          const el = e.currentTarget;
          window.requestAnimationFrame(() => el.select());
        }}
        onChange={(e) => {
          const raw = e.target.value;
          const sanitized = raw.replace(/[^0-9.,\s]/g, "");
          setDraft(sanitized);
          onChange(parseDigits(sanitized));
        }}
        onBlur={() => {
          if (draft !== null) {
            onChange(parseDigits(draft));
            setDraft(null);
          }
        }}
      />
      <em>{suffix}</em>
    </div>
  );
}

/** Clean integer input (ages / years) that lets the user clear & retype without fighting the cursor. */
function IntDraftInput({
  value,
  min,
  max,
  ariaLabel,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  ariaLabel: string;
  onCommit: (next: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      value={draft !== null ? draft : String(value)}
      onFocus={(e) => {
        setDraft(String(value));
        const el = e.currentTarget;
        window.requestAnimationFrame(() => el.select());
      }}
      onChange={(e) => {
        const cleaned = e.target.value.replace(/[^0-9]/g, "");
        setDraft(cleaned);
        if (cleaned !== "") {
          const n = Number(cleaned);
          if (n >= min && n <= max) onCommit(n);
        }
      }}
      onBlur={() => {
        if (draft !== null) {
          const n = draft === "" ? min : Math.min(max, Math.max(min, Number(draft)));
          onCommit(Number.isFinite(n) ? Math.round(n) : value);
          setDraft(null);
        }
      }}
    />
  );
}

/**
 * Age labels under a range slider, each placed where the thumb stands at that value.
 * The minimum is always shown; labels that would collide with it are dropped.
 */
function RangeTicks({ min, max, ticks }: { min: number; max: number; ticks: number[] }) {
  const shown = [min, ...ticks.filter((t) => t >= min + 3 && t <= max)];
  return (
    <div className="adv-range-ticks" aria-hidden="true">
      {shown.map((t) => (
        <span key={t} style={{ "--tick": (t - min) / (max - min) } as CSSProperties}>
          {t}
        </span>
      ))}
    </div>
  );
}

/* Crisp minimal 20x20 stroke icons (no external deps) */
function Icon({ name }: { name: string }): ReactNode {
  const props = {
    width: 20,
    height: 20,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "teacher":
      return (
        <svg {...props}>
          <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
          <path d="M6 12v5c3 3 9 3 12 0v-5" />
        </svg>
      );
    case "civil":
      return (
        <svg {...props}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
      );
    case "public":
      return (
        <svg {...props}>
          <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-4h6v4" />
        </svg>
      );
    case "private":
      return (
        <svg {...props}>
          <rect x="2" y="7" width="20" height="14" rx="2" />
          <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
        </svg>
      );
    case "rent":
      return (
        <svg {...props}>
          <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
        </svg>
      );
    case "own":
      return (
        <svg {...props}>
          <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
          <path d="M9 21V12h6v9" />
        </svg>
      );
    case "mortgage":
      return (
        <svg {...props}>
          <path d="M3 10.5L12 3l9 7.5" />
          <rect x="5" y="12" width="14" height="9" rx="1.5" />
          <path d="M9 16h6" />
        </svg>
      );
    case "transit":
      return (
        <svg {...props}>
          <rect x="4" y="3" width="16" height="15" rx="3" />
          <path d="M4 11h16M8 18l-2 3M16 18l2 3M8.5 14.5h.01M15.5 14.5h.01" />
        </svg>
      );
    case "car":
      return (
        <svg {...props}>
          <path d="M5 17H3v-5l2-5h14l2 5v5h-2" />
          <circle cx="7.5" cy="17.5" r="2" />
          <circle cx="16.5" cy="17.5" r="2" />
          <path d="M9.5 17.5h5" />
        </svg>
      );
    default:
      return null;
  }
}

const STEP_LABELS: { step: WizardStep; label: string }[] = [
  { step: 1, label: "Career" },
  { step: 2, label: "Timeline" },
  { step: 3, label: "Income" },
  { step: 4, label: "Home" },
  { step: 5, label: "Risk" },
  { step: 6, label: "Safety" },
];

const CAREER_CARDS: {
  id: PayScenarioId;
  icon: string;
  title: string;
  desc: string;
}[] = [
  {
    id: "career",
    icon: "teacher",
    title: "Public Teacher",
    desc: "Pay grows through career steps plus Specialist & Head teacher raises.",
  },
  {
    id: "civil",
    icon: "civil",
    title: "Civil Servant & Healthcare",
    desc: "Regular public-sector grade and step promotions over time.",
  },
  {
    id: "public",
    icon: "public",
    title: "Public-Sector Graduate",
    desc: "Follows the typical Turkish public-sector graduate earnings curve.",
  },
  {
    id: "flat",
    icon: "private",
    title: "Private Sector / Other",
    desc: "Pay keeps pace with inflation — best for custom or private careers.",
  },
];

const RISK_OPTIONS: { id: RiskProfile; title: string; desc: string }[] = [
  {
    id: "cautious",
    title: "Play it safe",
    desc: "Steadier savings and smaller dips matter more than chasing top returns.",
  },
  {
    id: "balanced",
    title: "Stay balanced",
    desc: "I can ride out normal market swings if my monthly bills stay protected.",
  },
  {
    id: "growth",
    title: "Aim for long-term growth",
    desc: "Short-term drops don't worry me — I want stronger upside over time.",
  },
];

const PATIENCE_OPTIONS: { id: PatienceProfile; title: string; desc: string }[] = [
  {
    id: "today",
    title: "Enjoy more today",
    desc: "Keep more room in my monthly budget now while covering retirement basics.",
  },
  {
    id: "balanced",
    title: "Balance today & later",
    desc: "Keep a steady, comfortable standard of living across my whole life.",
  },
  {
    id: "future",
    title: "Stronger retirement",
    desc: "Happy to set aside a bit more today for extra comfort after retiring.",
  },
];

const SAFETY_OPTIONS: { id: SafetyProfile; title: string; desc: string }[] = [
  {
    id: "strict",
    title: "Very strict",
    desc: "Cover essential bills in at least 98 out of 100 possible futures.",
  },
  {
    id: "standard",
    title: "Standard",
    desc: "Cover essential bills in at least 95 out of 100 possible futures.",
  },
  {
    id: "flexible",
    title: "Flexible",
    desc: "I can tighten spending in tough years for stronger long-term growth.",
  },
];

const BEQUEST_OPTIONS: { id: BequestProfile; title: string; desc: string }[] = [
  {
    id: "none",
    title: "Focus on my own life",
    desc: "Use my savings to enjoy retirement rather than aiming for leftover wealth.",
  },
  {
    id: "some",
    title: "Leave a modest cushion",
    desc: "Aim to keep a comfortable financial buffer remaining for family.",
  },
  {
    id: "strong",
    title: "Leave a strong legacy",
    desc: "Passing substantial savings to children or heirs is a top priority.",
  },
];

const SAVINGS_CHIPS = [
  { label: "0 TL", k: 0 },
  { label: "150k TL", k: 150 },
  { label: "300k TL", k: 300 },
  { label: "750k TL", k: 750 },
  { label: "1.5M TL", k: 1500 },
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
  const [twoEarnersOverride, setTwoEarnersOverride] = useState<boolean | null>(null);

  const hasPartnerIncome =
    twoEarnersOverride !== null ? twoEarnersOverride : household.partner_income > 0;

  const serviceYearsNow = Math.max(0, household.age - household.service_start_age);
  const yearsLeft = Math.max(0, household.retire_age - household.age);
  const retirementYears = Math.max(1, 90 - household.retire_age);
  const totalSpan = Math.max(1, serviceYearsNow + yearsLeft + retirementYears);

  const needInfo = needToday(household, rec?.this_year.need_parts);
  const progressPct = Math.round((step / TOTAL_STEPS) * 100);

  function setInt<
    K extends "age" | "service_start_age" | "retire_age" | "children" | "mortgage_years",
  >(key: K, raw: number) {
    const cleaned = Number.isFinite(raw) ? Math.round(raw) : 0;
    if (key === "age") {
      const nextAge = Math.min(70, Math.max(18, cleaned));
      onChangeHousehold({
        ...household,
        age: nextAge,
        retire_age: Math.max(household.retire_age, nextAge),
        service_start_age: Math.min(household.service_start_age, Math.max(16, nextAge)),
      });
      return;
    }
    if (key === "retire_age") {
      const nextRet = Math.min(80, Math.max(household.age, cleaned));
      onChangeHousehold({
        ...household,
        retire_age: nextRet,
        service_start_age: Math.min(household.service_start_age, nextRet),
      });
      return;
    }
    onChangeHousehold({ ...household, [key]: cleaned });
  }

  function setMonthlyRealTL<K extends "income" | "partner_income" | "rent" | "mortgage_payment">(
    key: K,
    realTL: number
  ) {
    const clean = Number.isFinite(realTL) ? Math.max(0, realTL) : 0;
    onChangeHousehold({ ...household, [key]: (clean * 12) / 1000 });
  }

  function setSavingsRealTL(realTL: number) {
    const clean = Number.isFinite(realTL) ? Math.max(0, realTL) : 0;
    onChangeHousehold({ ...household, wealth: clean / 1000 });
  }

  function handleNext() {
    if (validationError) return;
    if (step < TOTAL_STEPS) onChangeStep((step + 1) as WizardStep);
    else onComplete();
  }

  return (
    <main className="adv-wizard-shell">
      <div className="adv-wizard-container adv-wizard-focused">
        {/* Clean Minimal Progress Header */}
        <header className="adv-progress-top">
          <div className="adv-progress-meta">
            <span className="adv-step-count">
              Step {step} of {TOTAL_STEPS}
            </span>
            <nav className="adv-step-dots" aria-label="Setup steps">
              {STEP_LABELS.map((item) => (
                <button
                  key={item.step}
                  type="button"
                  className={`adv-dot-btn ${step === item.step ? "is-current" : ""} ${item.step < step ? "is-done" : ""}`}
                  onClick={() => onChangeStep(item.step)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
            <button
              type="button"
              className="adv-skip-link"
              disabled={Boolean(validationError)}
              onClick={onComplete}
            >
              Skip to plan &rarr;
            </button>
          </div>
          <div className="adv-progress-track" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
            <div className="adv-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </header>

        {/* Focused Single-Screen Step Card */}
        <section className="adv-card adv-card-calm">
          {/* ==================== STEP 1: CAREER & QUICK START ==================== */}
          {step === 1 && (
            <div className="adv-step-body">
              <div className="adv-step-head adv-head-center">
                <h1>Let&apos;s build a plan around your life</h1>
                <p>Choose your career path so we can project realistic pay growth and pension.</p>
              </div>

              <div className="adv-choice-grid adv-choice-2">
                {CAREER_CARDS.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    className={`adv-choice-card adv-choice-icon ${payScenario === card.id ? "is-selected" : ""}`}
                    aria-pressed={payScenario === card.id}
                    onClick={() => onChangePayScenario(card.id)}
                  >
                    <span className="adv-icon-badge">
                      <Icon name={card.icon} />
                    </span>
                    <div className="adv-choice-copy">
                      <strong>{card.title}</strong>
                      <p>{card.desc}</p>
                    </div>
                  </button>
                ))}
              </div>

              <div className="adv-example-strip">
                <span>Or start from a ready Turkish household:</span>
                <div className="adv-preset-pills" role="group" aria-label="Sample households">
                  {examples.map((ex) => (
                    <button
                      key={ex.key}
                      type="button"
                      className={`adv-pill ${presetKey === ex.key ? "is-active" : ""}`}
                      onClick={() => {
                        setTwoEarnersOverride(null);
                        onSelectPreset(ex);
                      }}
                    >
                      {ex.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==================== STEP 2: AGE & RETIREMENT TIMELINE ==================== */}
          {step === 2 && (
            <div className="adv-step-body">
              <div className="adv-step-head adv-head-center">
                <h1>Where are you on your career timeline?</h1>
                <p>Your horizon determines how long your savings can grow before retirement.</p>
              </div>

              <div className="adv-slider-stack">
                <div className="adv-big-slider">
                  <div className="adv-big-slider-head">
                    <span>How old are you today?</span>
                    <strong>{household.age} years old</strong>
                  </div>
                  <input
                    type="range"
                    aria-label="Current age"
                    min={20}
                    max={68}
                    step={1}
                    value={household.age}
                    onChange={(e) => setInt("age", Number(e.target.value))}
                  />
                  <RangeTicks min={20} max={68} ticks={[20, 35, 50, 65]} />
                </div>

                <div className="adv-big-slider">
                  <div className="adv-big-slider-head">
                    <span>When would you like to retire?</span>
                    <strong>Age {household.retire_age}</strong>
                  </div>
                  <input
                    type="range"
                    aria-label="Target retirement age"
                    min={Math.max(45, household.age)}
                    max={75}
                    step={1}
                    value={household.retire_age}
                    onChange={(e) => setInt("retire_age", Number(e.target.value))}
                  />
                  <RangeTicks min={Math.max(45, household.age)} max={75} ticks={[55, 60, 65, 70, 75]} />
                </div>
              </div>

              {/* Visual Life Horizon Bar */}
              <div className="adv-timeline-card">
                <div className="adv-timeline-bar" aria-hidden="true">
                  <div
                    className="adv-tl-worked"
                    style={{ width: `${(serviceYearsNow / totalSpan) * 100}%` }}
                  />
                  <div
                    className="adv-tl-grow"
                    style={{ width: `${(yearsLeft / totalSpan) * 100}%` }}
                  />
                  <div
                    className="adv-tl-retire"
                    style={{ width: `${(retirementYears / totalSpan) * 100}%` }}
                  />
                </div>
                <div className="adv-timeline-legend">
                  <span>
                    <i className="adv-dot adv-dot-need" /> Worked: <b>{serviceYearsNow} yrs</b>
                  </span>
                  <span>
                    <i className="adv-dot adv-dot-stocks" /> Growing: <b>{yearsLeft} yrs</b>
                  </span>
                  <span>
                    <i className="adv-dot adv-dot-bonds" /> Retirement: <b>{retirementYears} yrs</b>
                  </span>
                </div>
                <label className="adv-service-inline">
                  <span>Started insured work at age</span>
                  <IntDraftInput
                    ariaLabel="Started insured work at age"
                    min={16}
                    max={household.retire_age}
                    value={household.service_start_age}
                    onCommit={(val) => setInt("service_start_age", val)}
                  />
                  <em>(used for pension years)</em>
                </label>
              </div>
            </div>
          )}

          {/* ==================== STEP 3: INCOME & CURRENT SAVINGS (REAL TL) ==================== */}
          {step === 3 && (
            <div className="adv-step-body">
              <div className="adv-step-head adv-head-center">
                <h1>What comes in each month?</h1>
                <p>Enter approximate monthly take-home pay and current savings in today&apos;s TL.</p>
              </div>

              <div className="adv-money-block">
                <div className="adv-big-slider-head">
                  <span>Your monthly net take-home pay</span>
                  <strong>{fmtMonthlyRealTL(household.income)} / mo</strong>
                </div>
                <div className="adv-money-input-row">
                  <TLNumberInput
                    large
                    ariaLabel="Your monthly net pay in TL"
                    value={monthlyTLValue(household.income)}
                    suffix="TL / month"
                    onChange={(val) => setMonthlyRealTL("income", val)}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Your monthly net pay slider"
                  min={20000}
                  max={250000}
                  step={1000}
                  value={Math.min(250000, Math.max(20000, monthlyTLValue(household.income)))}
                  onChange={(e) => setMonthlyRealTL("income", Number(e.target.value))}
                />
              </div>

              <div className="adv-earner-row">
                <span>Household earners</span>
                <div className="adv-mini-pills" role="group" aria-label="Number of earners">
                  <button
                    type="button"
                    className={!hasPartnerIncome ? "is-active" : ""}
                    onClick={() => {
                      setTwoEarnersOverride(false);
                      onChangeHousehold({ ...household, partner_income: 0 });
                    }}
                  >
                    Just me
                  </button>
                  <button
                    type="button"
                    className={hasPartnerIncome ? "is-active" : ""}
                    onClick={() => {
                      setTwoEarnersOverride(true);
                      if (household.partner_income <= 0) {
                        onChangeHousehold({ ...household, partner_income: 840 });
                      }
                    }}
                  >
                    Me + partner
                  </button>
                </div>
              </div>

              {hasPartnerIncome && (
                <div className="adv-money-block adv-partner-box">
                  <div className="adv-big-slider-head">
                    <span>Partner&apos;s monthly net take-home pay</span>
                    <strong>{fmtMonthlyRealTL(household.partner_income)} / mo</strong>
                  </div>
                  <TLNumberInput
                    ariaLabel="Partner monthly net pay in TL"
                    value={monthlyTLValue(household.partner_income)}
                    suffix="TL / month"
                    onChange={(val) => setMonthlyRealTL("partner_income", val)}
                  />
                </div>
              )}

              <div className="adv-money-block">
                <div className="adv-big-slider-head">
                  <span>Savings &amp; investments you already have today</span>
                  <strong>{fmtRealTL(household.wealth)}</strong>
                </div>
                <TLNumberInput
                  ariaLabel="Current savings in TL"
                  value={Math.round(household.wealth * 1000)}
                  suffix="TL total"
                  onChange={(val) => setSavingsRealTL(val)}
                />
                <div className="adv-quick-chips">
                  {SAVINGS_CHIPS.map((ch) => (
                    <button
                      key={ch.k}
                      type="button"
                      className={`adv-pill ${Math.round(household.wealth) === ch.k ? "is-active" : ""}`}
                      onClick={() => onChangeHousehold({ ...household, wealth: ch.k })}
                    >
                      {ch.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==================== STEP 4: HOME & FAMILY ==================== */}
          {step === 4 && (
            <div className="adv-step-body">
              <div className="adv-step-head adv-head-center">
                <h1>Tell us about home &amp; family</h1>
                <p>This helps us protect your essential monthly bills automatically.</p>
              </div>

              <div className="adv-field-group">
                <span className="adv-group-title">Where do you live?</span>
                <div className="adv-choice-grid adv-choice-3">
                  {(
                    [
                      ["rent", "rent", "Renting", "Monthly rent"],
                      ["own", "own", "Own home", "No rent or loan"],
                      ["mortgage", "mortgage", "Home loan", "Monthly payments"],
                    ] as const
                  ).map(([id, icon, title, sub]) => (
                    <button
                      key={id}
                      type="button"
                      className={`adv-choice-card adv-choice-icon-top ${household.housing === id ? "is-selected" : ""}`}
                      aria-pressed={household.housing === id}
                      onClick={() => onChangeHousehold({ ...household, housing: id })}
                    >
                      <span className="adv-icon-badge">
                        <Icon name={icon} />
                      </span>
                      <strong>{title}</strong>
                      <p>{sub}</p>
                    </button>
                  ))}
                </div>

                {household.housing === "rent" && (
                  <label className="adv-num-box adv-sub-inputs">
                    <span>Monthly rent</span>
                    <TLNumberInput
                      ariaLabel="Monthly rent in TL"
                      value={monthlyTLValue(household.rent)}
                      suffix="TL / month"
                      onChange={(val) => setMonthlyRealTL("rent", val)}
                    />
                  </label>
                )}

                {household.housing === "mortgage" && (
                  <div className="adv-input-row adv-input-2 adv-sub-inputs">
                    <label className="adv-num-box">
                      <span>Monthly loan payment</span>
                      <TLNumberInput
                        ariaLabel="Monthly loan payment in TL"
                        value={monthlyTLValue(household.mortgage_payment)}
                        suffix="TL / month"
                        onChange={(val) => setMonthlyRealTL("mortgage_payment", val)}
                      />
                    </label>
                    <label className="adv-num-box">
                      <span>Years remaining</span>
                      <div className="adv-num-wrap">
                        <IntDraftInput
                          ariaLabel="Loan years remaining"
                          min={0}
                          max={40}
                          value={household.mortgage_years}
                          onCommit={(val) => setInt("mortgage_years", val)}
                        />
                        <em>years</em>
                      </div>
                    </label>
                  </div>
                )}
              </div>

              <div className="adv-field-group">
                <span className="adv-group-title">Children at home</span>
                <div className="adv-num-pills" role="group" aria-label="Number of children">
                  {[0, 1, 2, 3, 4].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      className={
                        (cnt < 4 && household.children === cnt) ||
                        (cnt === 4 && household.children >= 4)
                          ? "is-active"
                          : ""
                      }
                      onClick={() => onChangeHousehold({ ...household, children: cnt })}
                    >
                      {cnt === 4 ? (household.children > 4 ? String(household.children) : "4+") : cnt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="adv-need-banner">
                <div>
                  <span className="adv-eyebrow">Estimated monthly essential bills</span>
                  <div className="adv-need-val">
                    <strong>{fmtMonthlyRealTL(needInfo.total)} / month</strong>
                  </div>
                  <div className="adv-need-parts">
                    Includes basics
                    {household.children > 0 ? ` + ${household.children} ${household.children === 1 ? "child" : "children"}` : ""}
                    {household.housing === "rent"
                      ? " + rent"
                      : household.housing === "mortgage" && household.mortgage_years > 0
                        ? " + home loan"
                        : ""}
                    {household.car === true
                      ? " + car (~10,700 TL/mo)"
                      : household.car === false
                        ? ` + transit (~${Math.round((33.521 * 1.4233 * 0.046 * (1.5 + 0.3 * household.children) * 1000) / 100) * 100 >= 1000 ? (Math.round((33.521 * 1.4233 * 0.046 * (1.5 + 0.3 * household.children) * 1000) / 100) * 100).toLocaleString("en-US") : "4,600"} TL/mo)`
                        : ""}
                  </div>
                </div>
                <button
                  type="button"
                  className="lp-link-btn"
                  onClick={() => setShowCustomNeed((v) => !v)}
                >
                  {showCustomNeed ? "Done" : "Adjust bills"}
                </button>
              </div>

              {showCustomNeed && (
                <div className="adv-adjust-panel">
                  <div className="adv-input-row adv-input-2">
                    <label className="adv-num-box">
                      <span>Monthly basics (food, utilities, etc.)</span>
                      <TLNumberInput
                        ariaLabel="Monthly basics in TL"
                        value={monthlyTLValue(household.spending_need)}
                        suffix="TL / mo"
                        onChange={(val) =>
                          onChangeHousehold({
                            ...household,
                            spending_need: (val * 12) / 1000,
                          })
                        }
                      />
                    </label>
                    <label className="adv-num-box">
                      <span>Monthly extra per child</span>
                      <TLNumberInput
                        ariaLabel="Monthly extra per child in TL"
                        value={monthlyTLValue(household.need_per_child)}
                        suffix="TL / mo"
                        onChange={(val) =>
                          onChangeHousehold({
                            ...household,
                            need_per_child: (val * 12) / 1000,
                          })
                        }
                      />
                    </label>
                  </div>

                  <div className="adv-field-group">
                    <span className="adv-group-title">Transport cost assumption</span>
                    <div className="adv-choice-grid adv-choice-3">
                      <button
                        type="button"
                        className={`adv-choice-card adv-choice-compact ${household.car === false ? "is-selected" : ""}`}
                        aria-pressed={household.car === false}
                        onClick={() => onChangeHousehold({ ...household, car: false })}
                      >
                        <strong>Public transit</strong>
                        <p>
                          +
                          {(
                            Math.round(
                              (33.521 * 1.4233 * 0.046 * (1.5 + 0.3 * household.children) * 1000) /
                                100
                            ) * 100
                          ).toLocaleString("en-US")}{" "}
                          TL / mo (TÜİK)
                        </p>
                      </button>
                      <button
                        type="button"
                        className={`adv-choice-card adv-choice-compact ${household.car === true ? "is-selected" : ""}`}
                        aria-pressed={household.car === true}
                        onClick={() => onChangeHousehold({ ...household, car: true })}
                      >
                        <strong>Own a car</strong>
                        <p>+10,700 TL / mo (fuel, tax, service)</p>
                      </button>
                      <button
                        type="button"
                        className={`adv-choice-card adv-choice-compact ${household.car === null ? "is-selected" : ""}`}
                        aria-pressed={household.car === null}
                        onClick={() => onChangeHousehold({ ...household, car: null })}
                      >
                        <strong>In my basics</strong>
                        <p>+0 TL extra (already counted above)</p>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ==================== STEP 5: RISK & LIFESTYLE (ONLY 2 QUESTIONS!) ==================== */}
          {step === 5 && (
            <div className="adv-step-body">
              <div className="adv-step-head adv-head-center">
                <h1>How do you feel about ups and downs?</h1>
                <p>No right or wrong answers — this tailors the plan to your comfort zone.</p>
              </div>

              <div className="adv-pref-section">
                <span className="adv-group-title">
                  If markets fall 30% in a bad year, what feels closest to you?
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
                  How do you weigh today&apos;s lifestyle against retirement comfort?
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
            </div>
          )}

          {/* ==================== STEP 6: SAFETY & LEGACY (ONLY 2 QUESTIONS + CTA!) ==================== */}
          {step === 6 && (
            <div className="adv-step-body">
              <div className="adv-step-head adv-head-center">
                <h1>Two final touches to personalize your plan</h1>
                <p>Tell us how strict your safety cushion should be and whether legacy matters.</p>
              </div>

              <div className="adv-pref-section">
                <span className="adv-group-title">
                  How strictly should your plan protect essential monthly bills?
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

              <div className="adv-pref-section">
                <span className="adv-group-title">
                  How important is leaving wealth behind for family at the end?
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

              <div className="adv-profile-preview">
                <div>
                  <span className="adv-eyebrow">Your personal planning style</span>
                  <strong>{describeProfileBadge(wizardProfile)}</strong>
                </div>
                <span className="adv-foot-note">Ready to compare 80 lifecycle strategies</span>
              </div>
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
              <span className="adv-foot-note">All amounts are in real Nov 2026 TL.</span>
            )}

            <button
              type="button"
              className="lp-primary-btn adv-cta"
              disabled={Boolean(validationError)}
              onClick={handleNext}
            >
              {step < TOTAL_STEPS ? "Continue →" : "See My Personal Plan →"}
            </button>
          </footer>
        </section>
      </div>
    </main>
  );
}
