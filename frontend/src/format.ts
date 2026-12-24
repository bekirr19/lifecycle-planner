import {
  ExampleHousehold,
  NeedParts,
  Household,
  MarketParams,
  PayScenarioId,
  PayScenarioParams,
  ScoreConfigParams,
} from "./types";

export function formatMoney(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1000) {
    const decimals = abs >= 10000 ? 0 : 1;
    return `${(v / 1000).toFixed(decimals)}M TL`;
  }
  return `${Math.round(v)}k TL`;
}

/** Pay is entered per month in the UI; the simulator works in yearly thousand TL. */
export function yearlyToMonthly(yearly: number): number {
  return Math.round((yearly / 12) * 10) / 10;
}

export function monthlyToYearly(monthly: number): number {
  return monthly * 12;
}

export function formatMonthlyPay(yearly: number): string {
  return `${yearlyToMonthly(yearly).toLocaleString("en-US")}k TL`;
}

export function formatYearlyMoney(v: number): string {
  return `${Math.round(v).toLocaleString("en-US")}k TL`;
}

export function formatPct(x: number): string {
  const pct = x * 100;
  if (pct > 0 && pct < 10) {
    return `${pct.toFixed(1)}%`;
  }
  return `${Math.round(pct)}%`;
}

export function formatScore(x: number): string {
  return x.toFixed(2);
}

export type SourceKind = "user" | "published" | "design" | "review" | "setting";

export interface SourceLink {
  label: string;
  href: string;
}

export interface AssumptionRow {
  parameter: string;
  value: string;
  unit: string;
  source: SourceKind;
  basis: string;
  limitation?: string;
  links?: SourceLink[];
}

export function householdsMatch(a: Household, b: Household): boolean {
  return (
    a.age === b.age &&
    a.service_start_age === b.service_start_age &&
    a.retire_age === b.retire_age &&
    a.income === b.income &&
    a.partner_income === b.partner_income &&
    a.wealth === b.wealth &&
    a.spending_need === b.spending_need &&
    a.need_per_child === b.need_per_child &&
    a.children === b.children &&
    a.housing === b.housing &&
    a.rent === b.rent &&
    a.mortgage_payment === b.mortgage_payment &&
    a.mortgage_years === b.mortgage_years &&
    a.car === b.car
  );
}

/** This year's need and how it adds up. Travel is priced by the simulator, so it is only
 *  included once a response with `parts` is there. */
export function needToday(h: Household, parts?: NeedParts): { total: number; text: string } {
  const home =
    parts?.home ??
    (h.housing === "rent" ? h.rent : h.housing === "mortgage" && h.mortgage_years > 0 ? h.mortgage_payment : 0);
  const kids = h.children * h.need_per_child;
  const text = [`${formatYearlyMoney(h.spending_need)} basics`];
  if (kids > 0) text.push(`${h.children} × ${formatYearlyMoney(h.need_per_child)} children`);
  if (home > 0) text.push(`${formatYearlyMoney(home)} ${h.housing === "rent" ? "rent" : "home loan"}`);
  if (parts && parts.travel > 0) text.push(`${formatYearlyMoney(parts.travel)} ${h.car ? "car" : "public transport"}`);
  return { total: h.spending_need + kids + home + (parts?.travel ?? 0), text: text.join(" + ") };
}

export function buildAssumptionRows(params: {
  household: Household;
  activePreset: ExampleHousehold | null;
  market: MarketParams;
  payScenarioId: PayScenarioId;
  payScenario: PayScenarioParams;
  scoreConfig?: ScoreConfigParams;
  nPaths: number;
  seed: number;
}): AssumptionRow[] {
  const {
    household: h,
    activePreset,
    market: mk,
    payScenarioId,
    payScenario,
    scoreConfig,
    nPaths,
    seed,
  } = params;

  const isUnmodifiedPreset =
    activePreset !== null && householdsMatch(h, activePreset.household);
  const serviceYears = Math.max(0, h.retire_age - h.service_start_age);
  const pensionAccrual = Math.min(mk.accrual_cap, mk.accrual * serviceYears);

  const ownPayBasis = isUnmodifiedPreset
    ? `${activePreset.name} preset — July 2026 net pay worked out from the Law 657 pay table, plus family or child allowance.`
    : "Custom value entered by user.";

  const partnerPayBasis = isUnmodifiedPreset
    ? h.partner_income > 0
      ? `${activePreset.name} preset — second earner's July 2026 net pay. Pension uses a single household service history (simplification).`
      : `${activePreset.name} preset — single-earner household.`
    : "Custom value entered by user.";

  const rows: AssumptionRow[] = [
    {
      parameter: "Current age",
      value: String(h.age),
      unit: "years",
      source: "user",
      basis: "Starting age of the annual lifecycle simulation.",
    },
    {
      parameter: "Started public service at",
      value: String(h.service_start_age),
      unit: "years",
      source: "user",
      basis: "Determines service years counted toward the simplified 5510 pension.",
    },
    {
      parameter: "Retirement age",
      value: String(h.retire_age),
      unit: "years",
      source: "review",
      basis: "Planned retirement age; cohort eligibility to verify against SGK rules.",
    },
    {
      parameter: "Own net pay",
      value: formatMonthlyPay(h.income),
      unit: `per month (real; ${formatMoney(h.income)} per year)`,
      source: isUnmodifiedPreset ? "published" : "user",
      basis: ownPayBasis,
      links: isUnmodifiedPreset
        ? [
            { label: "Clerk pay table", href: "https://saffetcelik.com.tr/blog/memur-2026-maasi" },
            { label: "Teacher payslip", href: "https://www.memurlar.net/maas/ogretmen/" },
          ]
        : undefined,
    },
    {
      parameter: "Partner net pay",
      value: formatMonthlyPay(h.partner_income),
      unit: `per month (real; ${formatMoney(h.partner_income)} per year)`,
      source: isUnmodifiedPreset && h.partner_income > 0 ? "published" : "user",
      basis: partnerPayBasis,
    },
    {
      parameter: "Current savings (W₀)",
      value: formatMoney(h.wealth),
      unit: "thousand TL",
      source: isUnmodifiedPreset ? "review" : "user",
      basis: isUnmodifiedPreset
        ? "Synthetic example starting wealth."
        : "Custom starting wealth entered by user.",
    },
    {
      parameter: "Basics (without rent and travel)",
      value: formatMoney(h.spending_need),
      unit: "per year (real)",
      source: isUnmodifiedPreset ? "review" : "user",
      basis: isUnmodifiedPreset
        ? "Example: TÜİK 2025 spending per equivalent adult (33,521 TL a month × 41.5% basic items, in November 2026 prices) × family size (adult 1, partner 0.5, child 0.3). Target used to measure shortfall, not a guaranteed floor."
        : "Target used to measure shortfall — not a guaranteed floor (borrowing is prohibited).",
    },
    {
      parameter: "Extra need per child",
      value: `${formatMoney(h.need_per_child)} × ${h.children} (for ${mk.child_years} yrs)`,
      unit: "per year (real)",
      source: "review",
      basis:
        "All children's extra costs end together after the child-cost horizon (documented simplification).",
    },
    {
      parameter: "Home",
      value:
        h.housing === "rent"
          ? `Rent ${formatMoney(h.rent)}`
          : h.housing === "mortgage"
            ? `Loan ${formatMoney(h.mortgage_payment)} × ${h.mortgage_years} yrs`
            : "Own home, no loan",
      unit: "per year (real)",
      source: isUnmodifiedPreset ? "review" : "user",
      basis:
        "Rent keeps up with inflation and continues after retiring. A home-loan payment is fixed in lira, so expected inflation makes it lighter each year.",
    },
    {
      parameter: "Travel",
      value: h.car === null ? "Not counted" : h.car ? "Runs a car" : "Public transport",
      unit: "every year",
      source: "review",
      basis:
        "Car: 128k TL a year for fuel, tax, traffic insurance, inspection, service and tyres (buying the car is left out). No car: TÜİK's public transport spending by family size.",
    },
    {
      parameter: "Pay scenario",
      value: payScenario.name,
      unit: payScenario.path
        ? `${payScenario.path === "public" ? "Aktuğ age curve" : "Law 657 career"}, shock ${formatPct(payScenario.shock_vol)}`
        : `growth ${formatPct(payScenario.real_growth)}, shock ${formatPct(payScenario.shock_vol)}`,
      source: payScenario.path ? "published" : "review",
      basis:
        payScenarioId === "career"
          ? "Law 657 teacher grades/steps (9/1 to 1/4, +1 step per 8 yrs) plus Specialist (10 yrs) and Head teacher (20 yrs) titles."
          : payScenarioId === "civil"
            ? "Law 657 grades/steps for a clerk (you) and a nurse (partner), without titles or exam promotions."
          : payScenarioId === "public"
            ? "Public-sector university graduate age-earnings curve from Aktuğ (2017) & Aktuğ, Kuzubaş & Torul (2021)."
            : payScenarioId === "flat"
              ? "Real pay stays constant until retirement with zero random pay shocks."
              : "Old baseline assumption: 1%/yr steady real growth with 2% transitory shocks.",
    },
    {
      parameter: "Pension accrual rule",
      value: `${formatPct(pensionAccrual)} × ${formatPct(mk.pensionable_share)} of career-avg pay`,
      unit: "per year (real)",
      source: "published",
      basis:
        "Law 5510 style: 2% per year of service capped at 90%. The 70% share of net pay counted toward pension is an assumption to review.",
      links: [{ label: "memurlar.net", href: "https://www.memurlar.net/haber/972476" }],
    },
    {
      parameter: "Stock fund (BIST 100) real return",
      value: `${formatPct(mk.equity_mean)} mean, ${formatPct(mk.equity_vol)} vol`,
      unit: "per year, lognormal",
      source: "review",
      basis:
        "Volatility calibrated from monthly s.d. 6.84% (2018–2025, Taşkıran 2026) × √12. Mean 4% is an assumption to review (TÜİK 2025 real BIST 100 was −13.5%).",
      links: [
        {
          label: "Borsa Istanbul Review",
          href: "https://www.sciencedirect.com/science/article/pii/S2214845026001377",
        },
      ],
    },
    {
      parameter: "Low-risk asset (government bonds, DİBS) real return",
      value: formatPct(mk.safe_return),
      unit: "per year, fixed",
      source: "review",
      basis:
        "Cautious real-return assumption. TÜİK: DİBS real return +3.62% in the 12 months to June 2026 (earlier years negative). No inflation risk modelled.",
      links: [
        {
          label: "TÜİK, June 2026 (BloombergHT)",
          href: "https://www.bloomberght.com/haziran-da-en-yuksek-reel-getiri-dibs-te-oldu-3782279",
        },
      ],
    },
    {
      parameter: "Simulation horizon",
      value: `Age ${h.age} to ${mk.end_age}`,
      unit: `${mk.end_age - h.age + 1} annual steps`,
      source: "review",
      basis: "Fixed end age of 90 (longevity risk not yet modelled).",
    },
    {
      parameter: "Simulated futures",
      value: `${nPaths.toLocaleString("en-US")} paths`,
      unit: `seed ${seed}`,
      source: "setting",
      basis:
        "Common random numbers: every rule faces the exact same income and stock-return paths.",
    },
  ];

  if (scoreConfig) {
    rows.push({
      parameter: "Draft consumption score (CRRA)",
      value: `γ=${scoreConfig.gamma}, β=${scoreConfig.beta}, floor=${formatMoney(scoreConfig.c_floor)}, bequest=${scoreConfig.bequest_weight}`,
      unit: "discounted utility",
      source: "review",
      basis:
        "Draft objective proposed for advisor approval before running policy search: u(x) = (x^(1−γ) − 1)/(1−γ), with x = max(c, floor) / 1M TL. Zero consumption is floored; terminal wealth weight is 0 by default.",
    });
  }

  return rows;
}

/** A glide path as the user reads it, e.g. "(120 − age)%". */
export function formatGlide(glideStart: number): string {
  return `(${glideStart} − age)%`;
}

/** Thousand TL per year to a rounded monthly figure, e.g. 52.85 -> "4.4k TL". */
export function formatPerMonth(yearly: number): string {
  const monthly = yearly / 12;
  const decimals = Math.abs(monthly) < 100 ? 1 : 0;
  return `${monthly.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}k TL`;
}
