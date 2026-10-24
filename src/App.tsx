import { useEffect, useMemo, useState } from "react";
import { AiHelpers } from "./components/AiHelpers";
import { Calibration } from "./components/Calibration";
import { InputForm } from "./components/InputForm";
import { ResultCard } from "./components/ResultCard";
import type { DatasetBuilding } from "./data";
import { assess } from "./engine/assess";
import type { BuildingInput } from "./engine/types";
import { loadExamples } from "./examples";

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
function toInput(examples: DatasetBuilding[], id: string): BuildingInput {
  const b = examples.find((x) => x.building_id === id);
  if (!b) return EMPTY;
  const { reference_heating_load_kw: _ref, expected_verdict: _verdict, ...input } = b;
  return input;
}

export default function App() {
  // Example homes and calibration are optional: without them the app simply starts empty.
  const [examples, setExamples] = useState<DatasetBuilding[] | null>(null);
  const [presetId, setPresetId] = useState("new");
  const [input, setInput] = useState<BuildingInput>(EMPTY);
  const assessment = useMemo(() => assess(input), [input]);

  useEffect(() => {
    loadExamples().then(setExamples);
  }, []);

  return (
    <div className="app">
      <header>
        <h1>Heat Pump Ready?</h1>
        <p className="muted">An honest first answer in under three minutes, from what you already know about your home.</p>
      </header>

      {examples && (
      <div className="toolbar">
        <label>
          Example home
          <select
            value={presetId}
            onChange={(e) => {
              setPresetId(e.target.value);
              setInput(toInput(examples, e.target.value));
            }}
          >
            {examples.map((b) => (
              <option key={b.building_id} value={b.building_id}>
                {b.building_id}: {b.construction_year}, {b.floor_area_m2} m², {b.heat_distribution} ({b.expected_verdict ? "dev" : "eval"})
              </option>
            ))}
            <option value="new">Start empty</option>
          </select>
        </label>
      </div>
      )}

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

      {examples && (
        <section className="panel">
          <h2>Calibration against reference values</h2>
          <Calibration buildings={examples} />
        </section>
      )}
    </div>
  );
}
