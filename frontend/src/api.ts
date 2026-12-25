import { buildMonteCarloPreview } from "./lib/mcFallback";
import {
  ExampleHousehold,
  ExplainRequest,
  ExplainResponse,
  FALLBACK_EXAMPLE,
  Household,
  MonteCarloRequest,
  MonteCarloResponse,
  RecommendRequest,
  RecommendResponse,
  SensitivityResponse,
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
    h.need_per_child < 0 ||
    h.rent < 0 ||
    h.mortgage_payment < 0
  ) {
    return "Income, savings, rent, loan and spending need cannot be negative.";
  }
  if (!Number.isInteger(h.mortgage_years) || h.mortgage_years < 0 || h.mortgage_years > 40) {
    return "Loan years left must be a whole number between 0 and 40.";
  }
  if (!Number.isInteger(h.children) || h.children < 0 || h.children > 8) {
    return "Number of children must be a whole number between 0 and 8.";
  }
  return null;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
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
    throw new HttpError(res.status, detail);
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

/** Returns one real simulated future year-by-year from the Python engine. */
export function fetchExplain(
  req: ExplainRequest,
  signal?: AbortSignal
): Promise<ExplainResponse> {
  return postJson<ExplainResponse>("/explain", req, signal);
}

/** One-at-a-time sensitivity analysis from the Python engine. */
export function fetchSensitivity(
  req: RecommendRequest,
  signal?: AbortSignal
): Promise<SensitivityResponse> {
  return postJson<SensitivityResponse>("/sensitivity", req, signal);
}

/**
 * Fetches Top 3 trajectories, sample spaghetti paths, histograms, and single-path trace.
 * Calls Bekir's finalized `POST /monte-carlo` first; if the backend hasn't deployed it yet (404/405),
 * transparently falls back to real `POST /explain` + deterministic seeded preview from `rec`.
 */
export async function fetchMonteCarlo(
  req: MonteCarloRequest,
  rec: RecommendResponse | null,
  signal?: AbortSignal
): Promise<MonteCarloResponse> {
  try {
    const live = await postJson<MonteCarloResponse>("/monte-carlo", req, signal);
    return { ...live, source: "backend" };
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    const isNotFound = err instanceof HttpError && (err.status === 404 || err.status === 405);
    if (!isNotFound || !rec) throw err;

    // Fetch real stochastic path from existing Python POST /explain
    const explainPath =
      req.path !== null && req.path !== undefined
        ? Math.min(Math.max(0, req.path), Math.max(0, req.n_paths - 1))
        : 0;
    let explainData: ExplainResponse | null = null;
    try {
      explainData = await fetchExplain(
        {
          household: req.household,
          pay_scenario: req.pay_scenario,
          seed: req.seed,
          n_paths: req.n_paths,
          max_short_share: req.max_short_share,
          overrides: req.overrides,
          path: explainPath,
        },
        signal
      );
    } catch (exErr) {
      if (exErr instanceof DOMException && exErr.name === "AbortError") throw exErr;
    }

    return buildMonteCarloPreview({
      household: req.household,
      rec,
      explain: explainData,
      requestedPath: req.path ?? null,
      nSamplePaths: req.n_sample_paths ?? 25,
    });
  }
}

export async function fetchExampleHouseholds(): Promise<ExampleHousehold[]> {
  try {
    const res = await fetch(`${API_BASE}/households`);
    if (!res.ok) {
      return [FALLBACK_EXAMPLE];
    }
    const raw = (await res.json()) as Record<
      string,
      { name: string; description: string; household: Household; pay_scenario?: ExampleHousehold["pay_scenario"] }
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
