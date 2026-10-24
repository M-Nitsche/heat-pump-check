import type { Assessment, BuildingInput, Check } from "../../engine/types";
import type { Sources } from "../../lib/sources";
import { SourceBadge } from "../SourceBadge";
import { Icon, kw, STATUS_ICON } from "../ui";

export function CheckRow({ c }: { c: Check }) {
  return (
    <div className="check">
      <span className={`ic s-${c.status}`} role="img" aria-label={c.status}>
        <Icon name={STATUS_ICON[c.status]} />
      </span>
      <div>
        <b>{c.title}</b>
        {c.detail && <p>{c.detail}</p>}
        {c.action && (
          <p className="act">
            <Icon name="arrow" />
            {c.action}
          </p>
        )}
      </div>
    </div>
  );
}

export const ANSWERS: [string, keyof BuildingInput, string?][] = [
  ["Construction year", "construction_year"],
  ["Heated floor area", "floor_area_m2", " m²"],
  ["Renovation", "renovation_status"],
  ["Yearly consumption", "annual_consumption_kwh", " kWh"],
  ["Fuel", "energy_carrier"],
  ["Fuel details", "energy_carrier_detail"],
  ["Heating", "heat_distribution"],
  ["Pipe system", "pipe_system"],
  ["Flow temperature", "flow_temperature_c", " °C"],
  ["Radiators", "radiator_info"],
  ["Persons", "persons_in_household"],
  ["Hot water via heating", "hot_water_via_heating"],
  ["Rooms", "rooms"],
  ["All rooms heated", "all_rooms_heated"],
  ["Other heat sources", "other_heat_sources"],
  ["Spot for the outdoor unit", "outdoor_space"],
  ["Close to the neighbours", "outdoor_near_neighbours"],
  ["Boiler age", "boiler_age_years", " years"],
  ["Solar panels (PV)", "solar_pv"],
  ["Notes", "building_notes"],
];

export function show(v: BuildingInput[keyof BuildingInput], unit = ""): string | null {
  if (v == null || v === "" || v === "unknown") return null;
  if (typeof v === "boolean") return v ? "yes" : "no";
  // Quantities get separators ("21,000 kWh"); bare numbers like a year or a count don't ("1976").
  if (typeof v === "number") return unit ? v.toLocaleString("en") + unit : String(v);
  if (Array.isArray(v)) {
    if (!v.length) return null;
    return v.map((r) => (typeof r === "string" ? r.replace("_", " ") : `${r.count}× type ${r.type}`)).join(", ");
  }
  return String(v);
}

export function AnswersTable({ input, sources, a }: { input: BuildingInput; sources: Sources; a: Assessment }) {
  const rows: [string, keyof BuildingInput, string?][] = input.radiators?.length ? [...ANSWERS, ["Radiator photos", "radiators"]] : ANSWERS;
  return (
    <table className="answers">
      <tbody>
        {rows.map(([label, key, unit]) => {
          const v = show(input[key], unit);
          return (
            <tr key={key}>
              <th>{label}</th>
              <td>
                {v ?? <span className="muted">not known</span>} <SourceBadge source={v ? sources[key] : undefined} assumed={v ? undefined : a.assumedInputs[key]} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

interface Props {
  a: Assessment;
  input: BuildingInput;
  sources: Sources;
  stepsOpen: boolean;
  onStepsToggle: (open: boolean) => void;
  onEdit: () => void;
}

export function Details({ a, input, sources, stepsOpen, onStepsToggle, onEdit }: Props) {
  const { heatLoad: L } = a;
  return (
    <>
      <details className="acc" id="next-steps" open={stepsOpen} onToggle={(e) => onStepsToggle(e.currentTarget.open)}>
        <summary>What you can do now ({a.nextSteps.length})</summary>
        <div className="body">
          {a.nextSteps.length ? (
            <ol>
              {a.nextSteps.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          ) : (
            <p className="muted flush">Nothing for now: you're ready for an installer visit.</p>
          )}
        </div>
      </details>
      <details className="acc">
        <summary>For your technician ({a.technicianChecklist.length} checks)</summary>
        <div className="body">
          <ol>
            {a.technicianChecklist.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
        </div>
      </details>
      <details className="acc">
        <summary>Everything we found ({a.checks.length})</summary>
        <div className="body">
          {a.checks.map((c) => (
            <CheckRow key={c.id} c={c} />
          ))}
        </div>
      </details>
      <details className="acc">
        <summary>Show the math</summary>
        <div className="body">
          <h4>Both heat-load estimates</h4>
          <table>
            <tbody>
              <tr>
                <th>Floor area × age</th>
                <td>{L.area ? `${kw(L.area.kw.low)}–${kw(L.area.kw.high)} (${L.area.wPerM2.low}–${L.area.wPerM2.high} W/m², ${L.area.bandReason})` : "not enough data"}</td>
              </tr>
              <tr>
                <th>From consumption</th>
                <td>
                  {L.consumption
                    ? `${kw(L.consumption.kw)} = (${L.consumption.consumptionKwh.toLocaleString("en")} kWh × ${L.consumption.usefulHeatFactor} − ${Math.round(L.consumption.hotWaterKwh).toLocaleString("en")} kWh hot water) ÷ 2,000 h${L.consumption.reliability === "lowerBound" ? ` (lower bound only: ${L.consumption.reliabilityReason})` : ""}`
                    : "no consumption data"}
                </td>
              </tr>
              <tr>
                <th>Used</th>
                <td>{L.best != null ? `~${kw(L.best)}, because ${L.methodReason}` : L.methodReason}</td>
              </tr>
            </tbody>
          </table>
          <h4>Assumptions</h4>
          <div className="scroll-x">
            <table>
              <tbody>
                {a.assumptions.map((x) => (
                  <tr key={x.label}>
                    <th>{x.label}</th>
                    <td>
                      {x.value}
                      <div className="small muted">{x.source}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
      <details className="acc">
        <summary>Your answers and where they came from</summary>
        <div className="body">
          <AnswersTable input={input} sources={sources} a={a} />
          <button type="button" className="btn ghost" onClick={onEdit}>
            Edit answers
          </button>
        </div>
      </details>
    </>
  );
}
