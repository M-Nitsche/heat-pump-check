import type { BuildingInput } from "../../engine/types";
import { SourceBadge } from "../SourceBadge";
import { Seg } from "../ui";
import { StepFrame, type StepProps } from "./Wizard";

const num = (v: string) => (v === "" ? null : Number(v));

export function StepFacts(props: StepProps & { openDetails: () => void }) {
  const { input: b, sources, assumed, edit } = props;
  const badge = (k: keyof BuildingInput) => <SourceBadge source={sources[k]} assumed={assumed[k]} />;
  return (
    <StepFrame
      step={2}
      kicker="Step 3 · Quick questions"
      title="A few facts about your home"
      intro={`"Don't know" is a fine answer. It lowers our confidence, never the result.`}
      go={props.go}
    >
      <div className="q-row">
        <div className="q">
          <label htmlFor="year">When was the house built? {badge("construction_year")}</label>
          <input id="year" type="number" inputMode="numeric" placeholder="e.g. 1975" value={b.construction_year ?? ""} onChange={(e) => edit({ construction_year: num(e.target.value) }, "you")} />
        </div>
        <div className="q">
          <label htmlFor="area">Heated living space (m²) {badge("floor_area_m2")}</label>
          <input id="area" type="number" inputMode="numeric" placeholder="e.g. 140" value={b.floor_area_m2 ?? ""} onChange={(e) => edit({ floor_area_m2: num(e.target.value) }, "you")} />
        </div>
      </div>
      <div className="q">
        <span className="label">How is the house heated? {badge("heat_distribution")}</span>
        <Seg
          label="Heating"
          value={b.heat_distribution}
          options={[
            ["radiators", "Radiators"],
            ["underfloor", "Underfloor"],
            ["mixed", "Both"],
            [null, "Don't know"],
          ]}
          onChange={(v) => edit({ heat_distribution: v }, "you")}
        />
      </div>
      {b.heat_distribution !== "underfloor" && (
        <div className="q">
          <span className="label">Pipe system, if you know it {badge("pipe_system")}</span>
          <Seg
            label="Pipe system"
            value={b.pipe_system === "unknown" ? null : b.pipe_system}
            options={[
              ["two-pipe", "Two-pipe"],
              ["single-pipe", "Single-pipe"],
              [null, "Don't know"],
            ]}
            onChange={(v) => edit({ pipe_system: v }, "you")}
          />
          <div className="small muted">Single-pipe: one pipe runs from radiator to radiator. Most homeowners don't know, and that's fine.</div>
        </div>
      )}
      <div className="q">
        <span className="label">People in the household {badge("persons_in_household")}</span>
        <Seg
          label="People"
          value={b.persons_in_household}
          options={[
            [1, "1"],
            [2, "2"],
            [3, "3"],
            [4, "4"],
            [5, "5+"],
          ]}
          onChange={(v) => edit({ persons_in_household: v }, "you")}
        />
      </div>
      <div className="q">
        <span className="label">Does the boiler also heat your water? {badge("hot_water_via_heating")}</span>
        <Seg
          label="Hot water"
          value={b.hot_water_via_heating}
          options={[
            [true, "Yes"],
            [false, "No"],
            [null, "Don't know"],
          ]}
          onChange={(v) => edit({ hot_water_via_heating: v }, "you")}
        />
      </div>
      <p className="small">
        <button type="button" className="link" onClick={props.openDetails}>
          More details (renovation, flow temperature, wood stove, insulation…)
        </button>
      </p>
    </StepFrame>
  );
}
