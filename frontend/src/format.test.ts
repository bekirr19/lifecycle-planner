import { describe, expect, it } from "vitest";
import { validateHousehold } from "./api";
import { buildExplainContent, buildGovernanceRows, ExplainTopicId } from "./explainTopics";
import { householdsMatch, needToday,
  buildAssumptionRows,
  formatMoney,
  formatGlide,
  formatPct,
  formatPerMonth,
  formatYearlyMoney,
  monthlyToYearly,
  yearlyToMonthly,
} from "./format";
import { DEFAULT_HOUSEHOLD, DEFAULT_SCORE_CONFIG, ExampleHousehold, MarketParams } from "./types";

const SAMPLE_MARKET: MarketParams = {
  end_age: 90,
  equity_mean: 0.04,
  equity_vol: 0.24,
  safe_return: 0.02,
  accrual: 0.02,
  accrual_cap: 0.9,
  pensionable_share: 0.7,
  child_years: 15,
};

describe("formatting helpers", () => {
  it("formats thousands and millions of TL cleanly", () => {
    expect(formatMoney(750)).toBe("750k TL");
    expect(formatMoney(5820)).toBe("5.8M TL");
    expect(formatMoney(12400)).toBe("12M TL");
    expect(formatYearlyMoney(1018.4)).toBe("1,018k TL");
  });

  it("formats percentages with one decimal below 10%", () => {
    expect(formatPct(0)).toBe("0%");
    expect(formatPct(0.04)).toBe("4.0%");
    expect(formatPct(0.24)).toBe("24%");
  });
});

describe("household input validation", () => {
  it("accepts the default teacher household", () => {
    expect(validateHousehold(DEFAULT_HOUSEHOLD)).toBeNull();
  });

  it("accepts service_start_age down to 16 matching the FastAPI schema", () => {
    expect(validateHousehold({ ...DEFAULT_HOUSEHOLD, service_start_age: 16 })).toBeNull();
  });

  it("rejects retire_age below age and service_start_age after retire_age", () => {
    expect(validateHousehold({ ...DEFAULT_HOUSEHOLD, age: 66, retire_age: 65 })).toContain(
      "Retirement age"
    );
    expect(
      validateHousehold({ ...DEFAULT_HOUSEHOLD, service_start_age: 66, retire_age: 65 })
    ).toContain("Service start age");
  });
});

describe("dynamic assumption attribution", () => {
  const dualPreset: ExampleHousehold = {
    key: "dual",
    name: "Two civil servants",
    description: "Dual-earner civil servant household.",
    household: {
      age: 30,
      service_start_age: 23,
      retire_age: 65,
      income: 886,
      partner_income: 1019,
      wealth: 150,
      spending_need: 1300,
      need_per_child: 150,
      children: 1,
      housing: "rent",
      rent: 349,
      mortgage_payment: 0,
      mortgage_years: 0,
      car: true,
    },
  };

  it("labels partner income dynamically for dual-earner preset instead of hard-coding teacher text", () => {
    const rows = buildAssumptionRows({
      household: dualPreset.household,
      activePreset: dualPreset,
      market: SAMPLE_MARKET,
      payScenarioId: "grow",
      payScenario: { name: "Pay grows", real_growth: 0.01, shock_vol: 0.02 },
      scoreConfig: { gamma: 2.0, beta: 0.97, c_floor: 1.0, bequest_weight: 0.0 },
      nPaths: 1000,
      seed: 2026,
    });

    const partnerRow = rows.find((r) => r.parameter === "Partner net pay");
    expect(partnerRow?.source).toBe("published");
    expect(partnerRow?.basis).toContain("Two civil servants");
    expect(partnerRow?.basis).not.toContain("Spouse does not work");

    const scoreRow = rows.find((r) => r.parameter === "Draft consumption score (CRRA)");
    expect(scoreRow?.source).toBe("review");
  });

  it("switches pay source to user input when the user modifies a preset", () => {
    const rows = buildAssumptionRows({
      household: { ...dualPreset.household, income: 1200 },
      activePreset: dualPreset,
      market: SAMPLE_MARKET,
      payScenarioId: "flat",
      payScenario: { name: "Pay stays the same", real_growth: 0, shock_vol: 0 },
      nPaths: 500,
      seed: 42,
    });

    const ownPayRow = rows.find((r) => r.parameter === "Own net pay");
    expect(ownPayRow?.source).toBe("user");
    expect(ownPayRow?.basis).toContain("Custom value");
  });
});

describe("monthly pay conversion", () => {
  it("shows the teacher's yearly pay as about 88k a month", () => {
    expect(yearlyToMonthly(1057)).toBe(88.1);
  });
  it("turns a monthly entry back into a yearly amount for the API", () => {
    expect(monthlyToYearly(88)).toBe(1056);
    expect(monthlyToYearly(0)).toBe(0);
  });
});

describe("recommendation card formatting", () => {
  it("writes a glide path the way the card reads it", () => {
    expect(formatGlide(120)).toBe("(120 − age)%");
  });
  it("shows a yearly saving as a monthly amount", () => {
    expect(formatPerMonth(52.85)).toBe("4.4k TL");
    expect(formatPerMonth(1200)).toBe("100k TL");
  });
});

describe("transparency drawer and governance provenance", () => {
  it("keeps DEFAULT_HOUSEHOLD synced with Law 657 grade 5/2 teacher family", () => {
    expect(DEFAULT_HOUSEHOLD.income).toBe(1041);
    expect(DEFAULT_HOUSEHOLD.spending_need).toBe(356);
    expect(DEFAULT_HOUSEHOLD.need_per_child).toBe(71);
  });

  it("counts rent, loan and owner homes in the need", () => {
    const h = { ...DEFAULT_HOUSEHOLD, mortgage_payment: 240 };
    expect(needToday(h)).toEqual({ total: 356 + 142 + 349, text: "356k TL basics + 2 × 71k TL children + 349k TL rent" });
    expect(needToday({ ...h, housing: "own" }).total).toBe(498);
    expect(needToday({ ...h, housing: "mortgage", mortgage_years: 5 }).total).toBe(738);
    expect(needToday({ ...h, housing: "mortgage", mortgage_years: 0 }).total).toBe(498);
    expect(needToday(h, { basics: 356, children: 142, home: 349, travel: 55 }).total).toBe(902);
  });

  it("treats a different home or car as a changed household", () => {
    expect(householdsMatch(DEFAULT_HOUSEHOLD, { ...DEFAULT_HOUSEHOLD })).toBe(true);
    expect(householdsMatch(DEFAULT_HOUSEHOLD, { ...DEFAULT_HOUSEHOLD, car: true })).toBe(false);
    expect(householdsMatch(DEFAULT_HOUSEHOLD, { ...DEFAULT_HOUSEHOLD, housing: "own" })).toBe(false);
  });

  it("builds complete formula and live provenance content for every inspectable topic", () => {
    const topics: ExplainTopicId[] = [
      "this_year_save",
      "this_year_spend",
      "asset_split",
      "wealth_projection",
      "shortfall_risk",
      "crra_score",
      "grid_search",
      "income_pension",
    ];
    for (const topic of topics) {
      const content = buildExplainContent(topic, {
        household: DEFAULT_HOUSEHOLD,
        selectedRule: "age",
        sim: null,
        rec: null,
      });
      expect(content.liveSteps.length).toBeGreaterThanOrEqual(2);
      expect(content.provenance.length).toBeGreaterThanOrEqual(2);
      expect(content.theoryNote.length).toBeGreaterThan(20);
    }
  });

  it("classifies both behavioral rules and parameters in the governance matrix", () => {
    const rows = buildGovernanceRows({
      household: DEFAULT_HOUSEHOLD,
      market: SAMPLE_MARKET,
      payScenario: { name: "Pay grows", real_growth: 0.01, shock_vol: 0.02 },
      scoreConfig: DEFAULT_SCORE_CONFIG,
      maxShortShare: 0.05,
      nPaths: 1000,
      seed: 2026,
    });
    expect(rows.some((r) => r.source === "design")).toBe(true);
    expect(rows.some((r) => r.source === "published")).toBe(true);
    expect(rows.some((r) => r.source === "review")).toBe(true);
    expect(rows.some((r) => r.item.includes("Law 657"))).toBe(true);
    expect(rows.some((r) => r.item.includes("shock volatility"))).toBe(true);
  });
});
