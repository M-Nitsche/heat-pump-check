import type { ReactNode } from "react";
import type { AssumedInputs, BuildingInput } from "../../engine/types";
import type { FieldSource, Sources } from "../../lib/sources";

export type Screen = "intro" | "bill" | "photos" | "facts" | "talk" | "report" | "calibration";
export const STEPS: Screen[] = ["bill", "photos", "facts"];

export interface StepProps {
  input: BuildingInput;
  sources: Sources;
  assumed: AssumedInputs;
  edit: (patch: Partial<BuildingInput>, source: FieldSource) => void;
  go: (s: Screen) => void;
}

const TIME_LEFT = ["≈ 3 min left", "≈ 2 min left", "≈ 1 min left"];

export function StepFrame(props: { step: number; kicker: string; title: string; intro: ReactNode; go: (s: Screen) => void; children: ReactNode }) {
  const { step, go } = props;
  const last = step === STEPS.length - 1;
  return (
    <>
      <div className="progress">
        <span className="small muted">
          Step {step + 1} of {STEPS.length}
        </span>
        <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
          <span style={{ width: `${((step + 1) / (STEPS.length + 1)) * 100}%` }} />
        </div>
        <span className="small muted">{TIME_LEFT[step]}</span>
      </div>
      <section className="card">
        <div className="kicker">{props.kicker}</div>
        <h2>{props.title}</h2>
        <div className="small muted">{props.intro}</div>
        {props.children}
        <div className="nav">
          <button type="button" className="btn ghost" onClick={() => go(step ? STEPS[step - 1] : "intro")}>
            ← Back
          </button>
          <span>
            {!last && (
              <button type="button" className="btn ghost" onClick={() => go(STEPS[step + 1])}>
                Skip
              </button>
            )}
            <button type="button" className="btn" onClick={() => go(last ? "report" : STEPS[step + 1])}>
              {last ? "Show my result" : "Continue"}
            </button>
          </span>
        </div>
      </section>
    </>
  );
}

export function Intro({ onStart, onExample, onTalk }: { onStart: () => void; onExample: () => void; onTalk?: () => void }) {
  return (
    <>
      <section className="card intro">
        <div className="kicker">Free · 3 minutes · no sign-up</div>
        <h1>Would a heat pump work in your home?</h1>
        <p className="muted">
          Get an honest first answer from what you already have: your energy bill, a few photos and some quick questions. We tell you
          what we know, what we don't, and what a technician still has to check.
        </p>
        <div className="row">
          <button type="button" className="btn big" onClick={onStart}>
            Start the check
          </button>
          {onTalk && (
            <button type="button" className="btn big ghost-big" onClick={onTalk}>
              🎙 Talk it through instead
            </button>
          )}
          <button type="button" className="btn ghost" onClick={onExample}>
            See an example result →
          </button>
        </div>
      </section>
      <div className="tiles">
        <section className="card">
          <h3>📄 Your energy bill</h3>
          <p className="small muted flush">We read your yearly consumption, the best clue to your home's real heat demand.</p>
        </section>
        <section className="card">
          <h3>📷 A few photos</h3>
          <p className="small muted flush">Radiators and pipes tell us which water temperature your home needs.</p>
        </section>
      </div>
    </>
  );
}

export const PRIVACY_HINT =
  "Uploads are read by an external AI service and not stored by us. Location data is removed from photos, but anything visible stays visible: cover names, addresses and account numbers you don't want to share.";
