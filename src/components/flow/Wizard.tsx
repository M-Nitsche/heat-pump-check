import type { ReactNode } from "react";
import heroRender from "../../assets/heat-pump-hero.webp";
import portraitRender from "../../assets/heat-pump-portrait.webp";
import type { AssumedInputs, BuildingInput } from "../../engine/types";
import type { FieldSource, Sources } from "../../lib/sources";
import { Icon } from "../ui";

export type Screen = "intro" | "address" | "questions" | "answers" | "talk" | "report";
// The questions have their own progress bar (Questions.tsx); this bar only frames the address step.
export const STEPS: Screen[] = ["address", "questions"];
const STEP_NAMES = ["Address", "Questions"];

export interface StepProps {
  input: BuildingInput;
  sources: Sources;
  assumed: AssumedInputs;
  edit: (patch: Partial<BuildingInput>, source: FieldSource) => void;
  go: (s: Screen) => void;
}

const TIME_LEFT = ["≈ 3 min left", "≈ 2½ min left"];

export function StepFrame(props: { step: Screen; title: string; intro: ReactNode; go: (s: Screen) => void; children: ReactNode }) {
  const { go } = props;
  const step = STEPS.indexOf(props.step);
  const last = step === STEPS.length - 1;
  return (
    <>
      <div className="progress">
        <ol aria-label={`Step ${step + 1} of ${STEPS.length}`}>
          {STEP_NAMES.map((name, i) => (
            <li key={name} className={i < step ? "done" : i === step ? "now" : undefined} aria-current={i === step ? "step" : undefined}>
              <span className="track" aria-hidden>
                <i />
              </span>
              {name}
            </li>
          ))}
        </ol>
        <span className="left">{TIME_LEFT[step]}</span>
      </div>
      <section className="step-body">
        <h2>{props.title}</h2>
        <div className="small muted">{props.intro}</div>
        {props.children}
        <div className="nav">
          <button type="button" className="btn ghost" onClick={() => go(step ? STEPS[step - 1] : "intro")}>
            <Icon name="back" />
            Back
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

// The same order the guided check walks through, ending where the homeowner lands.
const HOW: [string, string][] = [
  ["Your address", "We check whether you live in the service area. In this prototype that is Munich and Hamburg, and everywhere else the check works the same."],
  ["Your heating", `What it runs on, radiators or underfloor heating, where an outdoor unit could go. One question per screen, and "Don't know" is always a fine answer.`],
  ["Your home", "When it was built, how big it is, what has been renovated."],
  ["Your energy bill", "Your yearly consumption is the best clue to your home's real heat demand. Upload the bill or type in the number. Not sure about the radiators? Take a photo."],
  ["Your answer", "Green, yellow or red, the heat pump size you'd need, and what a technician still has to check."],
];

export function Intro({ onStart, onExample, onTalk }: { onStart: () => void; onExample: () => void; onTalk?: () => void }) {
  return (
    <>
      <section className="intro-hero">
        <img className="render" src={heroRender} alt="" width={1536} height={864} />
        <div className="inner">
          <h1>
            Would a heat pump work in <span className="u">your home</span>?
          </h1>
          <p className="lead">Get an honest first answer from a few quick taps about your home, your energy bill and a photo or two.{onTalk && " Or just talk it through with our assistant."}</p>
          <div className="row">
            <button type="button" className="btn big accent" onClick={onStart}>
              Start the check
            </button>
            {onTalk && (
              <button type="button" className="btn big on-dark" onClick={onTalk}>
                <Icon name="mic" />
                Talk it through
              </button>
            )}
            <button type="button" className="btn big on-dark" onClick={onExample}>
              See an example result
            </button>
          </div>
          <ul className="reassure">
            {["Free", "Takes about 3 minutes", "No sign-up"].map((t) => (
              <li key={t}>
                <Icon name="check" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="how inner" aria-labelledby="how-title">
        <div>
          <h2 id="how-title">How the check works</h2>
          <ol>
            {HOW.map(([title, text], i) => (
              <li key={title}>
                <span className="dot" aria-hidden>
                  {i < HOW.length - 1 ? i + 1 : <Icon name="check" />}
                </span>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
        <img className="portrait" src={portraitRender} alt="" width={800} height={1000} loading="lazy" />
      </section>
    </>
  );
}

export const PRIVACY_HINT =
  "Uploads are read by an external AI service and not stored by us. Location data is removed from photos, but anything visible stays visible: cover names, addresses and account numbers you don't want to share.";
