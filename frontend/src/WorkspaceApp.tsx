import { useEffect, useMemo, useRef, useState } from "react";
import { AdvisorExperience, AdvisorStage } from "./advisor/AdvisorExperience";
import { WizardStep } from "./advisor/AdvisorWizard";
import "./advisor/advisor.css";
import {
  fetchExampleHouseholds,
  fetchMonteCarlo,
  fetchRecommendation,
  runSimulation,
  validateHousehold,
} from "./api";
import { ExplainDrawer } from "./components/ExplainDrawer";
import { ExplainTopicId, ResearchSectionId } from "./explainTopics";
import { householdsMatch } from "./format";
import {
  modelToWizardProfile,
  wizardProfileToModel,
} from "./lib/wizardProfile";
import { ResearchView } from "./research/ResearchView";
import {
  CustomRuleParams,
  DEFAULT_HOUSEHOLD,
  DEFAULT_MAX_SHORT_SHARE,
  DEFAULT_SCORE_CONFIG,
  ExampleHousehold,
  FALLBACK_EXAMPLE,
  Household,
  ModelOverrides,
  MonteCarloResponse,
  PayScenarioId,
  RecommendResponse,
  RuleId,
  SimulateResponse,
  WizardProfile,
} from "./types";
import "./workspace.css";

export type WorkspaceMode = "planner" | "research";

const INITIAL_CUSTOM_RULE: CustomRuleParams = {
  saving_rate: 0.2,
  equity_share: 0.7,
  withdrawal_rate: 0.05,
};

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
  const [dark, setDark] = useState<boolean>(false); // light by default
  const [examples, setExamples] = useState<ExampleHousehold[]>([FALLBACK_EXAMPLE]);
  const [presetKey, setPresetKey] = useState<string>("teacher");
  const [household, setHousehold] = useState<Household>(DEFAULT_HOUSEHOLD);
  const [selectedRule] = useState<RuleId>("age");
  const [customRule] = useState<CustomRuleParams>(INITIAL_CUSTOM_RULE);
  const [payScenario, setPayScenario] = useState<PayScenarioId>("career");
  const [seed, setSeed] = useState<number>(2026);
  const [nPaths, setNPaths] = useState<number>(1000);
  const [maxShortShare, setMaxShortShare] = useState<number>(DEFAULT_MAX_SHORT_SHARE);
  const [overrides, setOverrides] = useState<ModelOverrides>({});
  const [selectedPath, setSelectedPath] = useState<number | null>(null);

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

  const [mc, setMc] = useState<MonteCarloResponse | null>(null);
  const [mcLoading, setMcLoading] = useState(false);
  const mcAbortRef = useRef<AbortController | null>(null);

  // Kept here, not in AdvisorExperience, so a visit to the Research Workbench does not restart the wizard
  const [advisorStage, setAdvisorStage] = useState<AdvisorStage>("wizard");
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [wizardDone, setWizardDone] = useState(false);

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

  // Once the wizard has been completed, coming back from Research always lands on the plan
  useEffect(() => {
    if (mode === "research" && wizardDone && !validationError) setAdvisorStage("plan");
  }, [mode, wizardDone, validationError]);

  const sanitizedOverrides = useMemo(() => cleanOverrides(overrides), [overrides]);
  const hasOverrides =
    sanitizedOverrides !== undefined ||
    Math.abs(maxShortShare - DEFAULT_MAX_SHORT_SHARE) > 1e-9;

  // Keep Wizard personality seamlessly synced with active score overrides & shortfall cap
  const wizardProfile: WizardProfile = useMemo(() => {
    const activeScore = {
      ...DEFAULT_SCORE_CONFIG,
      ...(overrides.score ?? {}),
    };
    return modelToWizardProfile(activeScore, maxShortShare);
  }, [overrides.score, maxShortShare]);

  // Reset selected stochastic path index whenever the underlying future draw changes
  useEffect(() => {
    setSelectedPath(null);
  }, [seed, nPaths, presetKey]);

  // Keep baseline recommendation fresh for delta comparison in Research Workbench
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
          // Non-fatal
        });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [household, payScenario, seed, nPaths, hasOverrides, rec, validationError]);

  // Run /simulate for fixed baseline trajectories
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

  // Run /recommend (lean & fast for both Customer Advisor and Research Workbench)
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
    }, 170);
    return () => window.clearTimeout(timer);
  }, [household, payScenario, seed, nPaths, maxShortShare, sanitizedOverrides, validationError]);

  // Run /monte-carlo (only when Research Workbench is open so Customer Advisor stays snappy)
  useEffect(() => {
    if (mode !== "research" || validationError || !rec) return;
    const timer = window.setTimeout(() => {
      mcAbortRef.current?.abort();
      const controller = new AbortController();
      mcAbortRef.current = controller;
      setMcLoading(true);
      fetchMonteCarlo(
        {
          household,
          pay_scenario: payScenario,
          seed,
          n_paths: nPaths,
          max_short_share: maxShortShare,
          overrides: sanitizedOverrides,
          path: selectedPath,
          n_sample_paths: 25,
        },
        rec,
        controller.signal
      )
        .then((res) => {
          setMc(res);
          setMcLoading(false);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setMcLoading(false);
        });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [
    mode,
    household,
    payScenario,
    seed,
    nPaths,
    maxShortShare,
    sanitizedOverrides,
    selectedPath,
    rec,
    validationError,
  ]);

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
    if (overrides.pay) {
      const { pay: _removed, ...rest } = overrides;
      setOverrides(rest);
    }
  }

  function handleWizardProfileChange(next: WizardProfile) {
    const mapped = wizardProfileToModel(next, overrides);
    setOverrides(mapped.overrides);
    setMaxShortShare(mapped.maxShortShare);
  }

  function handleResetOverrides() {
    setOverrides({});
    setMaxShortShare(DEFAULT_MAX_SHORT_SHARE);
  }

  function handleAdvisorStage(next: AdvisorStage) {
    setAdvisorStage(next);
    if (next === "plan") setWizardDone(true);
  }

  function handleOpenResearch(section?: ResearchSectionId) {
    if (section) setTargetResearchSection(section);
    onChangeMode("research");
  }

  // An example counts as selected only while its values are unchanged
  const activePreset = examples.find(
    (e) =>
      e.key === presetKey &&
      householdsMatch(household, e.household) &&
      (!e.pay_scenario || e.pay_scenario === payScenario)
  );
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

        <nav className="lp-mode-switch" role="tablist" aria-label="Application experience">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "planner"}
            className={mode === "planner" ? "is-active" : ""}
            onClick={() => onChangeMode("planner")}
          >
            <span className="lp-mode-label">Customer Advisor</span>
            <span className="lp-mode-hint">Guided plan</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "research"}
            className={mode === "research" ? "is-active" : ""}
            onClick={() => onChangeMode("research")}
          >
            <span className="lp-mode-label">Research Workbench</span>
            <span className="lp-mode-hint">Monte Carlo &amp; theory</span>
          </button>
        </nav>

        <div className="lp-top-actions">
          {hasOverrides && (
            <button
              type="button"
              className="lp-override-pill"
              onClick={handleResetOverrides}
              title="Reset custom preferences and model assumptions back to defaults"
            >
              Custom profile · Reset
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
        <AdvisorExperience
          stage={advisorStage}
          step={wizardStep}
          onChangeStage={handleAdvisorStage}
          onChangeStep={setWizardStep}
          dark={dark}
          examples={examples}
          presetKey={activePreset?.key ?? ""}
          household={household}
          payScenario={payScenario}
          wizardProfile={wizardProfile}
          rec={rec}
          sim={sim}
          recLoading={recLoading}
          validationError={validationError}
          error={recError ?? error}
          onSelectPreset={handleSelectPreset}
          onChangeHousehold={setHousehold}
          onChangePayScenario={handlePayScenarioChange}
          onChangeProfile={handleWizardProfileChange}
          onInspect={setExplainTopic}
          onOpenResearch={handleOpenResearch}
        />
      ) : (
        <ResearchView
          dark={dark}
          examples={examples}
          presetKey={activePreset?.key ?? ""}
          household={household}
          presetName={presetName}
          payScenario={payScenario}
          wizardProfile={wizardProfile}
          seed={seed}
          nPaths={nPaths}
          maxShortShare={maxShortShare}
          overrides={overrides}
          sim={sim}
          rec={rec}
          baselineRec={hasOverrides ? baselineRec : null}
          mc={mc}
          mcLoading={mcLoading}
          selectedPath={selectedPath}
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
          onSelectPath={setSelectedPath}
          onResetOverrides={handleResetOverrides}
          onSwitchToPlanner={() => {
            // "Open Wizard" asks for the form itself, even after it was completed
            setAdvisorStage("wizard");
            setWizardStep(1);
            onChangeMode("planner");
          }}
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
