import { useEffect } from "react";
import {
  buildExplainContent,
  ExplainContext,
  ExplainTopicId,
  ResearchSectionId,
  SOURCE_BADGE_LABELS,
} from "../explainTopics";
import { StandardFormula } from "./MathFormula";

interface ExplainDrawerProps {
  topic: ExplainTopicId | null;
  context: ExplainContext;
  onClose: () => void;
  onOpenResearch: (section: ResearchSectionId) => void;
}

export function ExplainDrawer({
  topic,
  context,
  onClose,
  onOpenResearch,
}: ExplainDrawerProps) {
  useEffect(() => {
    if (!topic) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [topic, onClose]);

  if (!topic) return null;

  const content = buildExplainContent(topic, context);

  return (
    <div
      className="ex-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ex-drawer-title"
      onClick={onClose}
    >
      <aside className="ex-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="ex-head">
          <div>
            <span className="ex-kicker">{content.kicker}</span>
            <h2 id="ex-drawer-title">{content.title}</h2>
          </div>
          <button
            type="button"
            className="ex-close"
            onClick={onClose}
            aria-label="Close formula inspector"
          >
            &times;
          </button>
        </div>

        <div className="ex-body">
          <p className="ex-summary">{content.plainSummary}</p>

          <section className="ex-sec">
            <h3>Mathematical formula</h3>
            <StandardFormula id={content.formulaId} />
          </section>

          <section className="ex-sec">
            <h3>Live calculation for this household</h3>
            <div className="ex-steps">
              {content.liveSteps.map((step) => (
                <div key={step.label} className="ex-step">
                  <div className="ex-step-main">
                    <span className="ex-step-label">{step.label}</span>
                    <span className="ex-step-expr">{step.expression}</span>
                  </div>
                  <strong className="ex-step-res">{step.result}</strong>
                </div>
              ))}
            </div>
          </section>

          <section className="ex-sec">
            <h3>Where do these rules &amp; values come from?</h3>
            <div className="ex-prov-list">
              {content.provenance.map((p) => (
                <div key={p.item} className="ex-prov">
                  <div className="ex-prov-top">
                    <strong>{p.item}</strong>
                    <span className={`lp-tag lp-tag-${p.source}`}>
                      {SOURCE_BADGE_LABELS[p.source]}
                    </span>
                  </div>
                  <p>{p.detail}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="ex-sec ex-theory">
            <h3>Economic theory connection</h3>
            <p>{content.theoryNote}</p>
          </section>
        </div>

        <div className="ex-foot">
          <button
            type="button"
            className="ex-jump-btn"
            onClick={() => {
              onClose();
              onOpenResearch(content.researchSection);
            }}
          >
            Open full audit in Research &amp; Model Lab &rarr;
          </button>
        </div>
      </aside>
    </div>
  );
}
