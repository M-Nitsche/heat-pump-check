import type { BuildingInput } from "../../engine/types";
import { applies, displayValue, isAnswered, type Progress } from "../../questions/flow";
import { QUESTIONS, SECTIONS, type Question } from "../../questions/tree";
import { Icon } from "../ui";

// Every question, section by section, with its answer and a way to answer or change it.
// The way back into the questions from the result, and where "answer later" questions wait.

/** Questions that apply to this home and have no answer yet, including those put aside. */
export const unanswered = (b: BuildingInput, p: Progress): Question[] => QUESTIONS.filter((q) => applies(q, b) && !isAnswered(q, b, p));

export function Answers(props: {
  input: BuildingInput;
  progress: Progress;
  onEdit: (questionId: string) => void;
  onAnswerOpen: () => void;
  onResult: () => void;
  onEditAll: () => void;
}) {
  const { input: b, progress: p } = props;
  const open = unanswered(b, p);
  return (
    <section className="step-body answers">
      <h2>Your answers</h2>
      <p className="muted">
        {open.length
          ? `${open.length} question${open.length > 1 ? "s are" : " is"} still open. Each answer makes your result more precise.`
          : "Every question is answered. Change anything that isn't right."}
      </p>
      <div className="row">
        {!!open.length && (
          <button type="button" className="btn" onClick={props.onAnswerOpen}>
            Answer the {open.length} open question{open.length > 1 ? "s" : ""}
          </button>
        )}
        <button type="button" className={`btn${open.length ? " ghost" : ""}`} onClick={props.onResult}>
          {open.length ? "Back to my result" : "Show my result"}
        </button>
      </div>

      {SECTIONS.map((s) => {
        const qs = QUESTIONS.filter((q) => q.section === s.id && applies(q, b));
        if (!qs.length) return null;
        return (
          <div key={s.id} className="answers-section">
            <h3>{s.title}</h3>
            <ul>
              {qs.map((q) => {
                const value = displayValue(q, b, p);
                const state = value ? null : p.later.includes(q.id) ? "Put aside for later" : "Not answered yet";
                return (
                  <li key={q.id}>
                    <span className="small muted">{q.label}</span>
                    <span className={value ? "" : "open"}>
                      {!value && <Icon name="question" />}
                      {value ?? state}
                    </span>
                    <button type="button" className="link" onClick={() => props.onEdit(q.id)} aria-label={`${value ? "Change" : "Answer"}: ${q.label}`}>
                      {value ? "Change" : "Answer"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      <p className="small">
        <button type="button" className="link" onClick={props.onEditAll}>
          Edit everything, including notes (insulation, valves, anything else)
        </button>
      </p>
    </section>
  );
}
