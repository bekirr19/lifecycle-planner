import { useEffect, useMemo, useRef, useState } from "react";
import {
  fetchExampleHouseholds,
  fetchRecommendation,
  runSimulation,
  validateHousehold,
} from "./api";
import { ExplainDrawer } from "./components/ExplainDrawer";
import { ExplainTopicId, ResearchSectionId } from "./explainTopics";
import { EndUserView } from "./planner/EndUserView";
import { ResearchView } from "./research/ResearchView";
import {
  CustomRuleParams,
  DEFAULT_HOUSEHOLD,
  DEFAULT_MAX_SHORT_SHARE,
  ExampleHousehold,
  FALLBACK_EXAMPLE,
  Household,
  ModelOverrides,
  PayScenarioId,
  RecommendResponse,
  RuleId,
  SimulateResponse,
} from "./types";
import "./workspace.css";

export type WorkspaceMode = "planner" | "research";

const INITIAL_CUSTOM_RULE: CustomRuleParams = {
  saving_rate: 0.2,
  equity_share: 0.7,
  withdrawal_rate: 0.05,
};

function readTheme(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

function cleanOverrides(ov: ModelOverrides): ModelOverrides | undefined {
  const out: ModelOverrides = {};
  if (ov.market && Object.keys(ov.market).length > 0) out.market = ov.market;
  if (ov.pay && Object.keys(ov.pay).length > 0) out.pay = ov.pay;
  if (ov.score && Object.keys(ov.score).length > 0) out.score = ov.score;
  return Object.keys(out).length > 0 ? out : undefined;
}

interface WorkspaceAppProps {
  mode: WorkspaceMode;
  onChangeMode: (mode: WorkspaceMode) => void;
}

export function WorkspaceApp({ mode, onChangeMode }: WorkspaceAppProps) {
  const [dark, setDark] = useState<boolean>(readTheme);
  const [examples, setExamples] = useState<ExampleHousehold[]>([FALLBACK_EXAMPLE]);
  const [presetKey, setPresetKey] = useState<string>("teacher");
  const [household, setHousehold] = useState<Household>(DEFAULT_HOUSEHOLD);
  const [selectedRule, setSelectedRule] = useState<RuleId>("age");
  const [customRule, setCustomRule] = useState<CustomRuleParams>(INITIAL_CUSTOM_RULE);
  const [payScenario, setPayScenario] = useState<PayScenarioId>("career");
  const [seed, setSeed] = useState<number>(2026);
  const [nPaths, setNPaths] = useState<number>(1000);
  const [maxShortShare, setMaxShortShare] = useState<number>(DEFAULT_MAX_SHORT_SHARE);
  const [overrides, setOverrides] = useState<ModelOverrides>({});

  const [sim, setSim] = useState<SimulateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const simAbortRef = useRef<AbortController | null>(null);

  const [rec, setRec] = useState<RecommendResponse | null>(null);
  const [baselineRec, setBaselineRec] = useState<RecommendResponse | null>(null);
  const [recLoading, setRecLoading] = useState(false);
  const [recError, setRecError] = useState<string | null>(null);
  const recAbortRef = useRef<AbortController | null>(null);
  const baseAbortRef = useRef<AbortController | null>(null);

  const [explainTopic, setExplainTopic] = useState<ExplainTopicId | null>(null);
  const [targetResearchSection, setTargetResearchSection] = useState<ResearchSectionId | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }, [dark]);

  useEffect(() => {
    document.body.classList.add("lp-body");
    return () => document.body.classList.remove("lp-body");
  }, []);

  useEffect(() => {
    let active = true;
    void fetchExampleHouseholds().then((list) => {
      if (!active) return;
      setExamples(list);
      setPresetKey(list[0].key);
      setHousehold(list[0].household);
      if (list[0].pay_scenario) {
        setPayScenario(list[0].pay_scenario);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const validationError = useMemo(() => validateHousehold(household), [household]);
  const sanitizedOverrides = useMemo(() => cleanOverrides(overrides), [overrides]);
  const hasOverrides =
    sanitizedOverrides !== undefined ||
    Math.abs(maxShortShare - DEFAULT_MAX_SHORT_SHARE) > 1e-9;

  // Keep an always-fresh baseline recommendation for the active household so Research Lab
  // can show exact before-vs-after deltas whenever the professor adjusts a parameter.
  useEffect(() => {
    if (validationError) return;
    if (!hasOverrides) {
      if (rec) setBaselineRec(rec);
      return;
    }
    const timer = window.setTimeout(() => {
      baseAbortRef.current?.abort();
      const controller = new AbortController();
      baseAbortRef.current = controller;
      fetchRecommendation(
        {
          household,
          pay_scenario: payScenario,
          seed,
          n_paths: nPaths,
          max_short_share: DEFAULT_MAX_SHORT_SHARE,
        },
        controller.signal
      )
        .then((res) => setBaselineRec(res))
        .catch(() => {
          // Non-fatal: baseline comparison overlay simply hides if aborted/unavailable
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [household, payScenario, seed, nPaths, hasOverrides, rec, validationError]);

  // Run /simulate for all fixed rules + custom rule
  useEffect(() => {
    if (validationError) {
      setError(validationError);
      setLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      simAbortRef.current?.abort();
      const controller = new AbortController();
      simAbortRef.current = controller;
      setLoading(true);
      setError(null);
      runSimulation(
        {
          household,
          custom_rule: customRule,
          pay_scenario: payScenario,
          seed,
          n_paths: nPaths,
          overrides: sanitizedOverrides,
        },
        controller.signal
      )
        .then((res) => {
          setSim(res);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setLoading(false);
          setError(
            err instanceof TypeError
              ? "Cannot reach the Python simulator. Start it with: uvicorn api.main:app --reload"
              : err instanceof Error
                ? err.message
                : "Simulation request failed."
          );
        });
    }, 160);
    return () => window.clearTimeout(timer);
  }, [household, customRule, payScenario, seed, nPaths, sanitizedOverrides, validationError]);

  // Run /recommend (independent of custom rule slider)
  useEffect(() => {
    if (validationError) {
      setRecLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      recAbortRef.current?.abort();
      const controller = new AbortController();
      recAbortRef.current = controller;
      setRecLoading(true);
      setRecError(null);
      fetchRecommendation(
        {
          household,
          pay_scenario: payScenario,
          seed,
          n_paths: nPaths,
          max_short_share: maxShortShare,
          overrides: sanitizedOverrides,
        },
        controller.signal
      )
        .then((res) => {
          setRec(res);
          setRecLoading(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setRecLoading(false);
          setRecError(
            err instanceof TypeError
              ? "Cannot reach the Python simulator. Start it with: uvicorn api.main:app --reload"
              : err instanceof Error
                ? err.message
                : "Recommendation request failed."
          );
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [household, payScenario, seed, nPaths, maxShortShare, sanitizedOverrides, validationError]);

  function handleSelectPreset(ex: ExampleHousehold) {
    setPresetKey(ex.key);
    setHousehold({ ...ex.household });
    if (ex.pay_scenario) {
      setPayScenario(ex.pay_scenario);
      if (overrides.pay) {
        const { pay: _removed, ...rest } = overrides;
        setOverrides(rest);
      }
    }
  }

  function handlePayScenarioChange(next: PayScenarioId) {
    setPayScenario(next);
    // Clear pay overrides when switching preset scenario so user choice takes effect cleanly
    if (overrides.pay) {
      const { pay: _removed, ...rest } = overrides;
      setOverrides(rest);
    }
  }

  function handleResetOverrides() {
    setOverrides({});
    setMaxShortShare(DEFAULT_MAX_SHORT_SHARE);
  }

  function handleOpenResearch(section?: ResearchSectionId) {
    if (section) setTargetResearchSection(section);
    onChangeMode("research");
  }

  const activePreset = examples.find((e) => e.key === presetKey);
  const presetName = activePreset?.name ?? "Custom household";

  return (
    <div className="lp-app">
      <header className="lp-topbar">
        <div className="lp-brand">
          <span className="lp-logo" aria-hidden="true">
            LP
          </span>
          <div>
            <div className="lp-brand-title">Lifecycle Planner</div>
            <div className="lp-brand-sub">Türkiye · Real TL (Nov 2026 prices)</div>
          </div>
        </div>

        <nav className="lp-mode-switch" role="tablist" aria-label="Application view mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "planner"}
            className={mode === "planner" ? "is-active" : ""}
            onClick={() => onChangeMode("planner")}
          >
            Planner
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "research"}
            className={mode === "research" ? "is-active" : ""}
            onClick={() => onChangeMode("research")}
          >
            Research Lab
          </button>
        </nav>

        <div className="lp-top-actions">
          {hasOverrides && (
            <button
              type="button"
              className="lp-override-pill"
              onClick={handleResetOverrides}
              title="Click to reset custom Research Lab assumptions back to defaults"
            >
              Custom assumptions · Reset
            </button>
          )}
          <a className="lp-btn lp-btn-ghost" href="/docs" target="_blank" rel="noreferrer">
            API /docs
          </a>
          <button
            type="button"
            className="lp-btn lp-btn-outline"
            onClick={() => setDark((d) => !d)}
            aria-label="Toggle color theme"
          >
            {dark ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      {mode === "planner" ? (
        <EndUserView
          dark={dark}
          examples={examples}
          presetKey={presetKey}
          household={household}
          selectedRule={selectedRule}
          customRule={customRule}
          payScenario={payScenario}
          sim={sim}
          rec={rec}
          loading={loading}
          recLoading={recLoading}
          error={error}
          recError={recError}
          hasOverrides={hasOverrides}
          onSelectPreset={handleSelectPreset}
          onChangeHousehold={setHousehold}
          onChangeRule={setSelectedRule}
          onChangeCustomRule={setCustomRule}
          onChangePayScenario={handlePayScenarioChange}
          onInspect={setExplainTopic}
          onOpenResearch={handleOpenResearch}
        />
      ) : (
        <ResearchView
          dark={dark}
          examples={examples}
          presetKey={presetKey}
          household={household}
          presetName={presetName}
          payScenario={payScenario}
          seed={seed}
          nPaths={nPaths}
          maxShortShare={maxShortShare}
          overrides={overrides}
          sim={sim}
          rec={rec}
          baselineRec={hasOverrides ? baselineRec : null}
          loading={loading}
          recLoading={recLoading}
          hasOverrides={hasOverrides}
          targetSection={targetResearchSection}
          onClearTargetSection={() => setTargetResearchSection(null)}
          onSelectPreset={handleSelectPreset}
          onChangePayScenario={handlePayScenarioChange}
          onChangeSeed={setSeed}
          onChangeNPaths={setNPaths}
          onChangeMaxShortShare={setMaxShortShare}
          onChangeOverrides={setOverrides}
          onResetOverrides={handleResetOverrides}
          onSwitchToPlanner={() => onChangeMode("planner")}
        />
      )}

      <ExplainDrawer
        topic={explainTopic}
        context={{ household, selectedRule, sim, rec }}
        onClose={() => setExplainTopic(null)}
        onOpenResearch={(sec) => handleOpenResearch(sec)}
      />
    </div>
  );
}
