import type { AssumedInputs, BuildingInput } from "../engine/types";
import type { Sources } from "../lib/sources";
import { SourceBadge } from "./SourceBadge";

interface Props {
  value: BuildingInput;
  sources: Sources;
  assumed: AssumedInputs;
  /** `key` is the field the user just edited. */
  onChange: (next: BuildingInput, key: keyof BuildingInput) => void;
}

const numOrNull = (v: string) => (v === "" ? null : Number(v));
const boolOrNull = (v: string) => (v === "" ? null : v === "yes");
const strOrNull = <T extends string>(v: string) => (v === "" ? null : (v as T));

export function InputForm({ value: b, sources, assumed, onChange }: Props) {
  const set = <K extends keyof BuildingInput>(key: K, v: BuildingInput[K]) => onChange({ ...b, [key]: v }, key);
  const lbl = (key: keyof BuildingInput, text: string) => (
    <span className="label-row">
      {text}
      <SourceBadge source={sources[key]} assumed={assumed[key]} />
    </span>
  );

  return (
    <div className="form">
      <fieldset>
        <legend>Building</legend>
        <label>
          {lbl("construction_year", "Construction year")}
          <input type="number" value={b.construction_year ?? ""} onChange={(e) => set("construction_year", numOrNull(e.target.value))} />
        </label>
        <label>
          {lbl("floor_area_m2", "Heated floor area (m²)")}
          <input type="number" value={b.floor_area_m2 ?? ""} onChange={(e) => set("floor_area_m2", numOrNull(e.target.value))} />
        </label>
        <label>
          {lbl("renovation_status", "Renovation")}
          <select value={b.renovation_status ?? ""} onChange={(e) => set("renovation_status", strOrNull(e.target.value))}>
            <option value="">Don't know</option>
            <option value="unrenovated">Not renovated</option>
            <option value="partially">Partially (windows, roof or walls)</option>
            <option value="fully">Fully renovated</option>
          </select>
        </label>
        <label>
          {lbl("rooms", "Rooms")}
          <input type="number" value={b.rooms ?? ""} onChange={(e) => set("rooms", numOrNull(e.target.value))} />
        </label>
      </fieldset>

      <fieldset>
        <legend>Energy bill</legend>
        <label>
          {lbl("annual_consumption_kwh", "Annual consumption (kWh)")}
          <input
            type="number"
            value={b.annual_consumption_kwh ?? ""}
            onChange={(e) => set("annual_consumption_kwh", numOrNull(e.target.value))}
          />
        </label>
        <label>
          {lbl("energy_carrier", "Energy carrier")}
          <select value={b.energy_carrier ?? ""} onChange={(e) => set("energy_carrier", strOrNull(e.target.value))}>
            <option value="">Don't know</option>
            <option value="gas">Gas</option>
            <option value="oil">Heating oil</option>
            <option value="district">District heating</option>
            <option value="electric">Electric</option>
          </select>
        </label>
        <label className="wide">
          {lbl("energy_carrier_detail", "Details")}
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
          {lbl("heat_distribution", "Heat distribution")}
          <select value={b.heat_distribution ?? ""} onChange={(e) => set("heat_distribution", strOrNull(e.target.value))}>
            <option value="">Don't know</option>
            <option value="radiators">Radiators</option>
            <option value="underfloor">Underfloor heating</option>
            <option value="mixed">Both</option>
            <option value="none">No water system (stoves, night storage)</option>
          </select>
        </label>
        <label>
          {lbl("pipe_system", "Pipe system")}
          <select value={b.pipe_system === "unknown" ? "" : (b.pipe_system ?? "")} onChange={(e) => set("pipe_system", strOrNull(e.target.value))}>
            <option value="">Don't know</option>
            <option value="two-pipe">Two-pipe</option>
            <option value="single-pipe">Single-pipe</option>
          </select>
        </label>
        <label>
          {lbl("flow_temperature_c", "Flow temperature on cold days (°C)")}
          <input
            type="number"
            value={b.flow_temperature_c ?? ""}
            placeholder="from the boiler display, if known"
            onChange={(e) => set("flow_temperature_c", numOrNull(e.target.value))}
          />
        </label>
        <label className="wide">
          {lbl("radiator_info", "Radiators")}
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
          {lbl("persons_in_household", "Persons")}
          <input
            type="number"
            value={b.persons_in_household ?? ""}
            onChange={(e) => set("persons_in_household", numOrNull(e.target.value))}
          />
        </label>
        <label>
          {lbl("hot_water_via_heating", "Hot water from the heating?")}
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
          {lbl("building_notes", "Anything else? (insulation, wood stove, solar thermal…)")}
          <textarea rows={3} value={b.building_notes ?? ""} onChange={(e) => set("building_notes", e.target.value || null)} />
        </label>
      </fieldset>
    </div>
  );
}
