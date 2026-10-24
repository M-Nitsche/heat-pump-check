import type { Assessment, BuildingInput } from "../../engine/types";
import { isSet, SOURCE_LABEL, type FieldSource, type Sources } from "../../lib/sources";

// One line of chips with what the result is based on, so nobody has to open a form to check it.

const HEATING = { radiators: "Radiators", underfloor: "Underfloor heating", mixed: "Radiators + underfloor" } as const;
const FUEL = { gas: "Gas", oil: "Heating oil", district: "District heating", electric: "Electric" } as const;
const RENOVATION = { unrenovated: "Not renovated", partially: "Partly renovated", fully: "Fully renovated" } as const;
const PIPES = { "two-pipe": "Two-pipe system", "single-pipe": "Single-pipe system" } as const;
const NOTE_CHARS = 40;
const LEGEND: [Chip["state"][], string][] = [
  [["bill", "photo"], "from bill or photo"],
  [["you"], "from you"],
  [["example"], "example data"],
  [["assumed"], "assumed"],
  [["missing"], "not known yet"],
];

interface Chip {
  key: keyof BuildingInput;
  text: string;
  state: FieldSource | "assumed" | "missing";
  title: string;
}

function chips(b: BuildingInput, a: Assessment, sources: Sources): Chip[] {
  const out: Chip[] = [];
  const add = (key: keyof BuildingInput, known: string | null, unknown: string | null) => {
    const assumed = a.assumedInputs[key];
    if (known != null && isSet(b[key])) {
      const src = sources[key];
      out.push({ key, text: known, state: src ?? "you", title: src ? SOURCE_LABEL[src] : "you" });
    } else if (assumed && assumed.kind === "assumed") {
      out.push({ key, text: `${unknown ?? key}: ${assumed.value}`, state: "assumed", title: "Not given: we assumed this" });
    } else if (unknown != null) {
      out.push({ key, text: `${unknown} ?`, state: "missing", title: "Not known yet" });
    }
  };
  const year = b.construction_year, area = b.floor_area_m2, kwh = b.annual_consumption_kwh, people = b.persons_in_household;
  add("construction_year", year != null ? `Built ${year}` : null, "Year built");
  add("floor_area_m2", area != null ? `${area.toLocaleString("en")} m²` : null, "Floor area");
  add("renovation_status", b.renovation_status ? RENOVATION[b.renovation_status] : null, null);
  add("heat_distribution", b.heat_distribution ? HEATING[b.heat_distribution] : null, "Heating type");
  if (b.heat_distribution !== "underfloor") {
    add("pipe_system", b.pipe_system && b.pipe_system !== "unknown" ? PIPES[b.pipe_system] : null, "Pipe system");
  }
  add("flow_temperature_c", b.flow_temperature_c != null ? `Water ${b.flow_temperature_c} °C` : null, null);
  add("energy_carrier", b.energy_carrier ? FUEL[b.energy_carrier] : null, "Fuel");
  add("annual_consumption_kwh", kwh != null ? `${kwh.toLocaleString("en")} kWh/yr` : null, "Yearly use");
  add("persons_in_household", people != null ? `${people} ${people === 1 ? "person" : "people"}` : null, "People");
  add(
    "hot_water_via_heating",
    b.hot_water_via_heating == null ? null : b.hot_water_via_heating ? "Hot water from the boiler" : "Separate water heater",
    "Hot water from the boiler",
  );
  if (b.radiators?.length) {
    const count = b.radiators.reduce((s, r) => s + r.count, 0);
    add("radiators", `${count} radiator${count > 1 ? "s" : ""} from photos`, null);
  }
  if (b.building_notes) {
    const note = b.building_notes.length > NOTE_CHARS ? `${b.building_notes.slice(0, NOTE_CHARS).trimEnd()}…` : b.building_notes;
    add("building_notes", `“${note}”`, null);
  }
  return out;
}

export function YourAnswers({ a, input, sources, onEdit }: { a: Assessment; input: BuildingInput; sources: Sources; onEdit: () => void }) {
  const list = chips(input, a, sources);
  return (
    <section className="answers-strip" aria-label="Your answers">
      <div className="answers-head">
        <b>Based on your answers</b>
        <button type="button" className="link small" onClick={onEdit}>
          Edit
        </button>
      </div>
      <ul className="answer-chips">
        {list.map((c) => (
          <li key={c.key} className={`ans ans-${c.state}`} title={c.title}>
            {c.text}
          </li>
        ))}
      </ul>
      <p className="legend-line">
        {LEGEND.filter(([states]) => list.some((c) => states.includes(c.state))).map(([states, label]) => (
          <span key={label} className={`ans ans-${states[0]}`}>
            {label}
          </span>
        ))}
      </p>
    </section>
  );
}
