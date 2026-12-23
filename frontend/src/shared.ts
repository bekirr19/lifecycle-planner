import { Household, PayScenarioId } from "./types";

/** The household being looked at, kept while the user moves between the three pages. */
export interface SharedState {
  household: Household;
  payScenario: PayScenarioId;
  presetKey: string;
}

const KEY = "lifecycle-planner-state";

export function loadShared(): SharedState | null {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SharedState) : null;
  } catch {
    return null;
  }
}

export function saveShared(state: SharedState): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage can be blocked; the pages then simply start from the example household.
  }
}

export const PAY_SCENARIOS: { id: PayScenarioId; name: string; desc: string }[] = [
  {
    id: "career",
    name: "Teacher career",
    desc: "Rises with grades, steps and the specialist and head teacher titles, then stops.",
  },
  {
    id: "public",
    name: "Average public-sector graduate",
    desc: "Follows income by age in Turkish survey data. For other public jobs.",
  },
  {
    id: "grow",
    name: "Steady 1% growth",
    desc: "1% a year above inflation. Our first, simpler assumption.",
  },
  {
    id: "flat",
    name: "Only keeps up with inflation",
    desc: "Same buying power every year, no surprises.",
  },
];
