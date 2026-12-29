import { useState } from "react";
import { ExplainTopicId, ResearchSectionId } from "../explainTopics";
import {
  ExampleHousehold,
  Household,
  PayScenarioId,
  RecommendResponse,
  SimulateResponse,
  WizardProfile,
} from "../types";
import { AdvisorPlanView } from "./AdvisorPlanView";
import { AdvisorWizard, WizardStep } from "./AdvisorWizard";

interface AdvisorExperienceProps {
  dark: boolean;
  examples: ExampleHousehold[];
  presetKey: string;
  household: Household;
  payScenario: PayScenarioId;
  wizardProfile: WizardProfile;
  rec: RecommendResponse | null;
  sim: SimulateResponse | null;
  recLoading: boolean;
  validationError: string | null;
  error: string | null;
  onSelectPreset: (ex: ExampleHousehold) => void;
  onChangeHousehold: (next: Household) => void;
  onChangePayScenario: (id: PayScenarioId) => void;
  onChangeProfile: (next: WizardProfile) => void;
  onInspect: (topic: ExplainTopicId) => void;
  onOpenResearch: (section?: ResearchSectionId) => void;
}

export function AdvisorExperience({
  dark,
  examples,
  presetKey,
  household,
  payScenario,
  wizardProfile,
  rec,
  sim,
  recLoading,
  validationError,
  error,
  onSelectPreset,
  onChangeHousehold,
  onChangePayScenario,
  onChangeProfile,
  onInspect,
  onOpenResearch,
}: AdvisorExperienceProps) {
  const [stage, setStage] = useState<"wizard" | "plan">("wizard");
  const [step, setStep] = useState<WizardStep>(1);

  if (stage === "wizard") {
    return (
      <AdvisorWizard
        step={step}
        examples={examples}
        presetKey={presetKey}
        household={household}
        payScenario={payScenario}
        wizardProfile={wizardProfile}
        rec={rec}
        validationError={validationError}
        onChangeStep={setStep}
        onSelectPreset={onSelectPreset}
        onChangeHousehold={onChangeHousehold}
        onChangePayScenario={onChangePayScenario}
        onChangeProfile={onChangeProfile}
        onComplete={() => {
          setStage("plan");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    );
  }

  return (
    <AdvisorPlanView
      dark={dark}
      household={household}
      payScenario={payScenario}
      wizardProfile={wizardProfile}
      rec={rec}
      sim={sim}
      recLoading={recLoading}
      error={error}
      onEditStep={(targetStep) => {
        setStep(targetStep);
        setStage("wizard");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }}
      onChangeHousehold={onChangeHousehold}
      onChangeProfile={onChangeProfile}
      onInspect={onInspect}
      onOpenResearch={onOpenResearch}
    />
  );
}
