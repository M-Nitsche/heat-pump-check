import { useState } from "react";
import { SendToInstaller } from "../../brief/SendToInstaller";
import type { Assessment, BuildingInput, WhatIfResult } from "../../engine/types";
import type { Scenario } from "../../engine/whatIf";
import type { Place } from "../../lib/geocode";
import type { Sources } from "../../lib/sources";
import type { BillEvidence, OutdoorEvidence, RadiatorEvidence } from "../../lib/evidence";
import { AreaNote } from "../flow/StepAddress";
import { Card } from "../ui";
import { CostBars, FlowScale, LoadStrip } from "./Charts";
import { Details } from "./Details";
import { HouseDiagram } from "./HouseDiagram";
import { Hero, Kpis, NextStep } from "./Summary";
import { WhatIfSwitches } from "./WhatIfSwitches";
import { YourAnswers } from "./YourAnswers";

interface Props {
  title: string;
  /** The real result, and the one currently shown (differs while what-if switches are on). */
  base: Assessment;
  shown: Assessment;
  input: BuildingInput;
  shownInput: BuildingInput;
  sources: Sources;
  options: Scenario[];
  active: string[];
  onToggle: (id: string) => void;
  onResetWhatIf: () => void;
  outcomes: WhatIfResult;
  bill: BillEvidence | null;
  radiatorPhotos: RadiatorEvidence[];
  outdoor: OutdoorEvidence | null;
  address: Place | null;
  /** Questions still without an answer, and the way back to them. */
  open: number;
  onAnswers: () => void;
  onEdit: () => void;
}

export function Report(p: Props) {
  const [stepsOpen, setStepsOpen] = useState(false);
  const a = p.shown;
  const activeTitles = p.options.filter((o) => p.active.includes(o.id)).map((o) => o.title);
  return (
    <>
      {!!activeTitles.length && (
        <div className="whatif-banner" role="status">
          <span>What-if: {activeTitles.join(" + ")}</span>
          <button type="button" className="link" onClick={p.onResetWhatIf}>
            Back to the real result
          </button>
        </div>
      )}
      <Hero a={a} input={p.shownInput} title={p.title} hasWhatIf={p.options.length > 0} />
      {p.address && <AreaNote address={p.address} compact />}
      <YourAnswers a={p.base} input={p.input} sources={p.sources} bill={p.bill} radiatorPhotos={p.radiatorPhotos} outdoor={p.outdoor} onEdit={p.onAnswers} />
      <Kpis a={a} input={p.shownInput} />
      <NextStep
        a={a}
        onMore={() => {
          setStepsOpen(true);
          requestAnimationFrame(() => document.getElementById("next-steps")?.scrollIntoView({ behavior: "smooth", block: "start" }));
        }}
      />

      <section className="card answers-cta">
        <div>
          <b>Your answers</b>
          <p className="flush small">
            {p.open
              ? `${p.open} question${p.open > 1 ? "s" : ""} still open. Each answer makes this result more precise.`
              : "Check or change what you told us."}
          </p>
        </div>
        <button type="button" className={`btn${p.open ? "" : " ghost"}`} onClick={p.onAnswers}>
          {p.open ? `Answer ${p.open} more` : "See your answers"}
        </button>
      </section>

      <SendToInstaller input={p.input} sources={p.sources} address={p.address} outdoor={p.outdoor} />

      <h2 className="section-title">Why we think so</h2>
      <WhatIfSwitches options={p.options} active={p.active} onToggle={p.onToggle} outcomes={p.outcomes} base={p.base} />
      <Card title="Your home at a glance" aside="Tap a part for details">
        <HouseDiagram a={a} input={p.shownInput} outdoor={p.outdoor} />
      </Card>
      <Card title="How big does the heat pump need to be?">
        <LoadStrip a={a} />
      </Card>
      <Card title="Running costs per year">
        <CostBars a={a} carrier={p.input.energy_carrier} />
      </Card>
      <Card title="Water temperature your radiators need">
        <FlowScale a={a} measured={p.shownInput.flow_temperature_c != null} />
      </Card>

      <h2 className="section-title">Details</h2>
      <Details a={a} input={p.input} sources={p.sources} stepsOpen={stepsOpen} onStepsToggle={setStepsOpen} onEdit={p.onEdit} />
    </>
  );
}
