import { MIN_COST_DELTA_EUR } from "../../engine/constants";
import type { Assessment, WhatIfResult } from "../../engine/types";
import type { Scenario } from "../../engine/whatIf";
import { eur, Pill } from "../ui";

interface Props {
  options: Scenario[];
  active: string[];
  onToggle: (id: string) => void;
  /** Outcome of each scenario on its own, against the real result. */
  outcomes: WhatIfResult;
  base: Assessment;
}

export function WhatIfSwitches({ options, active, onToggle, outcomes, base }: Props) {
  if (!options.length) return null;
  return (
    <section className="card">
      <h3>
        What if…? <span className="aside">Flip a switch and the whole result updates.</span>
      </h3>
      {options.map((o) => {
        const w = outcomes.scenarios.find((s) => s.id === o.id);
        const on = active.includes(o.id);
        return (
          <div className="switch" key={o.id}>
            <div className="txt">
              <div className={`kind ${o.kind}`}>{o.kind === "check" ? "if confirmed" : "if upgraded"}</div>
              <b>{o.title}</b>
              <div className="small muted">
                {o.detail}
                {w && !on && (
                  <>
                    {" · "}
                    {w.verdict !== base.verdict ? (
                      <>
                        turns <Pill v={w.verdict} />
                      </>
                    ) : w.confidence !== base.confidence ? (
                      `confidence ${w.confidence}`
                    ) : null}
                    {w.heatPumpDeltaEur != null && w.heatPumpDeltaEur <= -MIN_COST_DELTA_EUR && ` −${eur(-w.heatPumpDeltaEur)}/yr`}
                  </>
                )}
              </div>
            </div>
            <button type="button" className="tog" role="switch" aria-checked={on} aria-label={o.title} onClick={() => onToggle(o.id)} />
          </div>
        );
      })}
      {!!outcomes.remaining.length && (
        <p className="small muted flush">
          Even with all of these, still open: {outcomes.remaining.join("; ")}.
        </p>
      )}
    </section>
  );
}
