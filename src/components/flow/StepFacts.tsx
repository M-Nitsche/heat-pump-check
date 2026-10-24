import type { BuildingInput } from "../../engine/types";
import { applies, type Progress } from "../../questions/flow";
import { QUESTIONS, SECTIONS } from "../../questions/tree";
import { QuestionField } from "./QuestionField";
import { StepFrame, type StepProps } from "./Wizard";

/** Asked on the bill step instead; uploads live on the photo step. */
const ON_BILL_STEP = new Set(["carrier", "consumption"]);

// The questionnaire's remaining questions, section by section, straight from src/questions/tree.ts.
export function StepFacts(props: StepProps & { progress: Progress; onProgress: (p: Progress) => void; openDetails: () => void }) {
  const { input, progress, edit } = props;
  const onAnswer = (patch: Partial<BuildingInput>, p: Progress) => {
    edit(patch, "you");
    props.onProgress(p);
  };
  return (
    <StepFrame
      step={2}
      kicker="Step 3 · Quick questions"
      title="A few facts about your home"
      intro={`"Don't know" is a fine answer. It lowers our confidence, never the result.`}
      go={props.go}
    >
      {SECTIONS.map((s) => {
        const qs = QUESTIONS.filter((q) => q.section === s.id && q.kind !== "upload" && !ON_BILL_STEP.has(q.id) && applies(q, input));
        if (!qs.length) return null;
        return (
          <div key={s.id} className="q-section">
            <h3>{s.title}</h3>
            {qs.map((q) => (
              <QuestionField key={q.id} q={q} input={input} progress={progress} sources={props.sources} assumed={props.assumed} onAnswer={onAnswer} />
            ))}
          </div>
        );
      })}
      <p className="small">
        <button type="button" className="link" onClick={props.openDetails}>
          Edit everything, including notes (insulation, valves, anything else)
        </button>
      </p>
    </StepFrame>
  );
}
