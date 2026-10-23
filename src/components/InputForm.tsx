import type { BuildingInput } from "../engine/types";

interface Props {
  value: BuildingInput;
  onChange: (next: BuildingInput) => void;
}

const numOrNull = (v: string) => (v === "" ? null : Number(v));
const boolOrNull = (v: string) => (v === "" ? null : v === "yes");
const strOrNull = <T extends string>(v: string) => (v === "" ? null : (v as T));

export function InputForm({ value: b, onChange }: Props) {
  const set = <K extends keyof BuildingInput>(key: K, v: BuildingInput[K]) => onChange({ ...b, [key]: v });

  return (
    <div className="form">
      <fieldset>
        <legend>Building</legend>
        <label>
          Construction year
          <input type="number" value={b.construction_year ?? ""} onChange={(e) => set("construction_year", numOrNull(e.target.value))} />
        </label>
        <label>
          Heated floor area (m²)
          <input type="number" value={b.floor_area_m2 ?? ""} onChange={(e) => set("floor_area_m2", numOrNull(e.target.value))} />
        </label>
        <label>
          Renovation
          <select value={b.renovation_status ?? ""} onChange={(e) => set("renovation_status", strOrNull(e.target.value))}>
            <option value="">Don't know</option>
            <option value="unrenovated">Not renovated</option>
            <option value="partially">Partially (windows, roof or walls)</option>
            <option value="fully">Fully renovated</option>
          </select>
        </label>
        <label>
          Rooms
          <input type="number" value={b.rooms ?? ""} onChange={(e) => set("rooms", numOrNull(e.target.value))} />
        </label>
      </fieldset>

      <fieldset>
        <legend>Energy bill</legend>
        <label>
          Annual consumption (kWh)
          <input
            type="number"
            value={b.annual_consumption_kwh ?? ""}
            onChange={(e) => set("annual_consumption_kwh", numOrNull(e.target.value))}
          />
        </label>
        <label>
          Energy carrier
          <select value={b.energy_carrier ?? ""} onChange={(e) => set("energy_carrier", strOrNull(e.target.value))}>
            <option value="">Don't know</option>
            <option value="gas">Gas</option>
            <option value="oil">Heating oil</option>
            <option value="district">District heating</option>
            <option value="electric">Electric</option>
          </select>
        </label>
        <label className="wide">
          Details
          <input
            value={b.energy_carrier_detail ?? ""}
            placeholder="e.g. natural gas, LPG, heating oil"
            onChange={(e) => set("energy_carrier_detail", e.target.value || null)}
          />
        </label>
      </fieldset>

      <fieldset>
        <legend>Heating</legend>
        <label>
          Heat distribution
          <select value={b.heat_distribution ?? ""} onChange={(e) => set("heat_distribution", strOrNull(e.target.value))}>
            <option value="">Don't know</option>
            <option value="radiators">Radiators</option>
            <option value="underfloor">Underfloor heating</option>
            <option value="mixed">Both</option>
          </select>
        </label>
        <label>
          Pipe system
          <select value={b.pipe_system === "unknown" ? "" : (b.pipe_system ?? "")} onChange={(e) => set("pipe_system", strOrNull(e.target.value))}>
            <option value="">Don't know</option>
            <option value="two-pipe">Two-pipe</option>
            <option value="single-pipe">Single-pipe</option>
          </select>
        </label>
        <label>
          Flow temperature on cold days (°C)
          <input
            type="number"
            value={b.flow_temperature_c ?? ""}
            placeholder="from the boiler display, if known"
            onChange={(e) => set("flow_temperature_c", numOrNull(e.target.value))}
          />
        </label>
        <label className="wide">
          Radiators
          <input
            value={b.radiator_info ?? ""}
            placeholder="e.g. 9 radiators, old valves"
            onChange={(e) => set("radiator_info", e.target.value || null)}
          />
        </label>
      </fieldset>

      <fieldset>
        <legend>Household</legend>
        <label>
          Persons
          <input
            type="number"
            value={b.persons_in_household ?? ""}
            onChange={(e) => set("persons_in_household", numOrNull(e.target.value))}
          />
        </label>
        <label>
          Hot water from the heating?
          <select
            value={b.hot_water_via_heating == null ? "" : b.hot_water_via_heating ? "yes" : "no"}
            onChange={(e) => set("hot_water_via_heating", boolOrNull(e.target.value))}
          >
            <option value="">Don't know</option>
            <option value="yes">Yes</option>
            <option value="no">No (separate water heater)</option>
          </select>
        </label>
        <label className="wide">
          Anything else? (insulation, wood stove, solar thermal…)
          <textarea rows={3} value={b.building_notes ?? ""} onChange={(e) => set("building_notes", e.target.value || null)} />
        </label>
      </fieldset>
    </div>
  );
}
