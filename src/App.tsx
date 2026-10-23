import { useMemo, useState } from "react";
import { AiHelpers } from "./components/AiHelpers";
import { Calibration } from "./components/Calibration";
import { InputForm } from "./components/InputForm";
import { ResultCard } from "./components/ResultCard";
import { allBuildings } from "./data";
import { assess } from "./engine/assess";
import type { BuildingInput } from "./engine/types";

const EMPTY: BuildingInput = {
  construction_year: null,
  floor_area_m2: null,
  renovation_status: null,
  heat_distribution: null,
  annual_consumption_kwh: null,
  energy_carrier: null,
  pipe_system: null,
  flow_temperature_c: null,
  persons_in_household: null,
  hot_water_via_heating: null,
};

// Strip the dataset's reference answers so the engine only sees homeowner inputs.
function toInput(id: string): BuildingInput {
  const b = allBuildings.find((x) => x.building_id === id);
  if (!b) return EMPTY;
  const { reference_heating_load_kw: _ref, expected_verdict: _verdict, ...input } = b;
  return input;
}

export default function App() {
  const [presetId, setPresetId] = useState("example");
  const [input, setInput] = useState<BuildingInput>(() => toInput("example"));
  const assessment = useMemo(() => assess(input), [input]);

  return (
    <div className="app">
      <header>
        <h1>Heat Pump Ready?</h1>
        <p className="muted">An honest first answer in under three minutes, from what you already know about your home.</p>
      </header>

      <div className="toolbar">
        <label>
          Example home
          <select
            value={presetId}
            onChange={(e) => {
              setPresetId(e.target.value);
              setInput(toInput(e.target.value));
            }}
          >
            {allBuildings.map((b) => (
              <option key={b.building_id} value={b.building_id}>
                {b.building_id}: {b.construction_year}, {b.floor_area_m2} m², {b.heat_distribution} ({b.expected_verdict ? "dev" : "eval"})
              </option>
            ))}
            <option value="new">Start empty</option>
          </select>
        </label>
      </div>

      <main>
        <section className="panel">
          <h2>Your home</h2>
          {/* Remount per example home so results from the previous home don't linger. */}
          <AiHelpers key={presetId} value={input} onChange={setInput} />
          <InputForm value={input} onChange={setInput} />
        </section>
        <section className="panel">
          <ResultCard a={assessment} />
        </section>
      </main>

      <section className="panel">
        <h2>Calibration against reference values</h2>
        <Calibration />
      </section>
    </div>
  );
}
