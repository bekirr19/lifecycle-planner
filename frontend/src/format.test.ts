import { describe, expect, it } from "vitest";
import { validateHousehold } from "./api";
import {
  buildAssumptionRows,
  formatMoney,
  formatGlide,
  formatPct,
  formatPerMonth,
  formatYearlyMoney,
  monthlyToYearly,
  yearlyToMonthly,
} from "./format";
import { DEFAULT_HOUSEHOLD, ExampleHousehold, MarketParams } from "./types";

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
    pay_scenario: "public",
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
  it("shows the teacher's yearly pay as about 87k a month", () => {
    expect(yearlyToMonthly(1041)).toBe(86.8);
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
