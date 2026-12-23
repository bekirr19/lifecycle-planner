import {
  EvidenceResponse,
  ExplainResponse,
  ExampleHousehold,
  FALLBACK_EXAMPLE,
  Household,
  PayScenarioId,
  RecommendRequest,
  RecommendResponse,
  SensitivityRow,
  SimulateRequest,
  SimulateResponse,
} from "./types";

const API_BASE =
  typeof window !== "undefined" && window.location.protocol.startsWith("http")
    ? ""
    : "http://127.0.0.1:8000";

export function validateHousehold(h: Household): string | null {
  if (!Number.isFinite(h.age) || h.age < 18 || h.age > 70) {
    return "Current age must be between 18 and 70.";
  }
  if (
    !Number.isFinite(h.service_start_age) ||
    h.service_start_age < 16 ||
    h.service_start_age > 70
  ) {
    return "Service start age must be between 16 and 70.";
  }
  if (!Number.isFinite(h.retire_age) || h.retire_age < 40 || h.retire_age > 80) {
    return "Retirement age must be between 40 and 80.";
  }
  if (h.retire_age < h.age) {
    return "Retirement age must be at least current age.";
  }
  if (h.service_start_age > h.retire_age) {
    return "Service start age cannot be after retirement age.";
  }
  if (
    h.income < 0 ||
    h.partner_income < 0 ||
    h.wealth < 0 ||
    h.spending_need < 0 ||
    h.need_per_child < 0
  ) {
    return "Income, savings, and spending need cannot be negative.";
  }
  if (!Number.isInteger(h.children) || h.children < 0 || h.children > 8) {
    return "Number of children must be a whole number between 0 and 8.";
  }
  return null;
}

async function postJson<T>(path: string, req: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
    signal,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const detail =
      typeof body?.detail === "string"
        ? body.detail
        : body?.detail
          ? JSON.stringify(body.detail)
          : `Simulator returned HTTP ${res.status}`;
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export function runSimulation(req: SimulateRequest, signal?: AbortSignal): Promise<SimulateResponse> {
  return postJson<SimulateResponse>("/simulate", req, signal);
}

/** Searches rules for this household and returns this year's plan (save, spend, stocks, bonds). */
export function fetchRecommendation(
  req: RecommendRequest,
  signal?: AbortSignal
): Promise<RecommendResponse> {
  return postJson<RecommendResponse>("/recommend", req, signal);
}

/** The steps behind the advice: pay path, pension, theory, tested rules, one future by year. */
export function fetchExplain(
  req: RecommendRequest & { path: number },
  signal?: AbortSignal
): Promise<ExplainResponse> {
  return postJson<ExplainResponse>("/explain", req, signal);
}

/** The same search with one assumption changed at a time. */
export function fetchSensitivity(
  req: RecommendRequest,
  signal?: AbortSignal
): Promise<{ rows: SensitivityRow[] }> {
  return postJson("/sensitivity", req, signal);
}

export async function fetchEvidence(): Promise<EvidenceResponse> {
  const res = await fetch(`${API_BASE}/evidence`);
  if (!res.ok) throw new Error(`Simulator returned HTTP ${res.status}`);
  return (await res.json()) as EvidenceResponse;
}

export async function fetchExampleHouseholds(): Promise<ExampleHousehold[]> {
  try {
    const res = await fetch(`${API_BASE}/households`);
    if (!res.ok) {
      return [FALLBACK_EXAMPLE];
    }
    const raw = (await res.json()) as Record<
      string,
      { name: string; description: string; household: Household; pay_scenario: PayScenarioId }
    >;
    const list = Object.entries(raw).map(([key, item]) => ({
      key,
      name: item.name,
      description: item.description,
      household: item.household,
      pay_scenario: item.pay_scenario,
    }));
    return list.length > 0 ? list : [FALLBACK_EXAMPLE];
  } catch {
    return [FALLBACK_EXAMPLE];
  }
}
