import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Assessment, BuildingInput } from "../../engine/types";
import type { BillEvidence, OutdoorEvidence, RadiatorEvidence } from "../../lib/evidence";
import { isSet, type Sources } from "../../lib/sources";
import { annualize, describeBill } from "../../lib/uploads";
import { Icon, type IconName } from "../ui";

// "Where your answers come from": every input, grouped by where it came from, with the bill
// and photos as thumbnails next to what was read from them. Tap a thumbnail to see it large.

type Key = keyof BuildingInput;
type Group = "bill" | "photo" | "chat" | "you" | "range" | "example" | "assumed" | "missing";

const HEATING = { radiators: "Radiators", underfloor: "Underfloor heating", mixed: "Radiators + underfloor", none: "No water-based heating" } as const;
const OUTDOOR = { yes: "Space for the outdoor unit", unsure: "Outdoor spot: not sure yet", no: "No space for an outdoor unit" } as const;
const OTHER_HEAT = { wood_stove: "Wood stove", solar_thermal: "Solar thermal" } as const;
const FUEL = { gas: "Gas", oil: "Heating oil", district: "District heating", electric: "Electric" } as const;
const RENOVATION = { unrenovated: "Not renovated", partially: "Partly renovated", fully: "Fully renovated" } as const;
const PIPES = { "two-pipe": "Two-pipe system", "single-pipe": "Single-pipe system" } as const;
const NOTE_CHARS = 40;

const GROUPS: [Group, IconName, string, string?][] = [
  ["bill", "bill", "From your bill"],
  ["photo", "camera", "From your photos"],
  ["chat", "mic", "From the chat"],
  ["you", "pencil", "From you"],
  ["range", "pencil", "Picked from a range", "Your best guess where you didn't know the exact value."],
  ["example", "home", "Example data"],
  ["assumed", "info", "Assumed by us", "We calculate with these until you tell us."],
  ["missing", "question", "Still unknown", "Adding these makes the result more reliable."],
];

/** Fields shown as chips, in this order. Radiator photos have their own rows. */
const ORDER: Key[] = [
  "construction_year",
  "floor_area_m2",
  "renovation_status",
  "rooms",
  "heat_distribution",
  "pipe_system",
  "flow_temperature_c",
  "energy_carrier",
  "annual_consumption_kwh",
  "persons_in_household",
  "hot_water_via_heating",
  "boiler_age_years",
  "other_heat_sources",
  "all_rooms_heated",
  "floor_area_heated_only",
  "outdoor_space",
  "outdoor_near_neighbours",
  "building_notes",
];
/** Fields worth asking for when they are missing. */
const ASK: Partial<Record<Key, string>> = {
  construction_year: "Year built",
  floor_area_m2: "Floor area",
  heat_distribution: "Heating type",
  pipe_system: "Pipe system",
  energy_carrier: "Fuel",
  annual_consumption_kwh: "Yearly use",
  persons_in_household: "People",
  hot_water_via_heating: "Hot water from the boiler",
  outdoor_space: "Space for the outdoor unit",
};

function known(key: Key, b: BuildingInput): string | null {
  if (!isSet(b[key])) return null;
  switch (key) {
    case "construction_year":
      return `Built ${b.construction_year}`;
    case "floor_area_m2":
      return `${b.floor_area_m2!.toLocaleString("en")} m²`;
    case "renovation_status":
      return RENOVATION[b.renovation_status!];
    case "rooms":
      return `${b.rooms} rooms`;
    case "heat_distribution":
      return HEATING[b.heat_distribution!];
    case "pipe_system":
      return b.pipe_system === "unknown" ? null : PIPES[b.pipe_system!];
    case "flow_temperature_c":
      return `Water ${b.flow_temperature_c} °C`;
    case "energy_carrier":
      return FUEL[b.energy_carrier!];
    case "annual_consumption_kwh":
      return `${b.annual_consumption_kwh!.toLocaleString("en")} kWh/yr`;
    case "persons_in_household":
      return `${b.persons_in_household} ${b.persons_in_household === 1 ? "person" : "people"}`;
    case "hot_water_via_heating":
      return b.hot_water_via_heating ? "Hot water from the boiler" : "Separate water heater";
    case "boiler_age_years":
      return `Boiler ${b.boiler_age_years} years old`;
    case "other_heat_sources":
      return b.other_heat_sources!.length ? b.other_heat_sources!.map((x) => OTHER_HEAT[x]).join(" + ") : "No other heat sources";
    case "all_rooms_heated":
      return b.all_rooms_heated ? "All rooms heated" : "Some rooms not heated";
    case "floor_area_heated_only":
      return b.floor_area_heated_only ? "Area counts heated rooms only" : null;
    case "outdoor_space":
      return OUTDOOR[b.outdoor_space!];
    case "outdoor_near_neighbours":
      return b.outdoor_near_neighbours ? "Spot close to the neighbours" : "Spot not close to the neighbours";
    case "building_notes": {
      const t = b.building_notes!;
      return `“${t.length > NOTE_CHARS ? `${t.slice(0, NOTE_CHARS).trimEnd()}…` : t}”`;
    }
    default:
      return null;
  }
}

const Chip = ({ children, muted }: { children: ReactNode; muted?: boolean }) => <li className={`ans${muted ? " ans-muted" : ""}`}>{children}</li>;

type Viewing = { kind: "bill" } | { kind: "radiator"; id: number } | { kind: "outdoor" };

interface Props {
  a: Assessment;
  input: BuildingInput;
  sources: Sources;
  bill: BillEvidence | null;
  radiatorPhotos: RadiatorEvidence[];
  outdoor: OutdoorEvidence | null;
  onEdit: () => void;
}

export function YourAnswers({ a, input: b, sources, bill, radiatorPhotos, outdoor, onEdit }: Props) {
  const [viewing, setViewing] = useState<Viewing | null>(null);

  // A photo "owns" the fields it filled in, as long as nobody changed them since.
  const ownedByPhotos = new Set(radiatorPhotos.flatMap((p) => p.usedFor.filter((k) => sources[k] === "photo")));
  const chips: Record<Group, string[]> = { bill: [], photo: [], chat: [], you: [], range: [], example: [], assumed: [], missing: [] };
  for (const key of ORDER) {
    if (key === "pipe_system" && (b.heat_distribution === "underfloor" || b.heat_distribution === "none")) continue;
    const text = known(key, b);
    const assumed = a.assumedInputs[key];
    if (text != null) {
      if (ownedByPhotos.has(key)) continue;
      chips[sources[key] ?? "you"].push(text);
    } else if (assumed?.kind === "assumed") {
      chips.assumed.push(`${ASK[key] ?? key}: ${assumed.value}`);
    } else if (ASK[key]) {
      chips.missing.push(ASK[key]!);
    }
  }
  if (b.radiators?.length && !ownedByPhotos.has("radiators")) {
    const n = b.radiators.reduce((s, r) => s + r.count, 0);
    chips[sources.radiators ?? "photo"].push(`${n} radiator${n > 1 ? "s" : ""} measured`);
  }

  const billRow = bill && (
    <EvidenceRow
      thumb={<Thumb preview={bill.preview} icon="bill" label="your bill" onOpen={() => setViewing({ kind: "bill" })} />}
      chips={
        chips.bill.length ? (
          chips.bill.map((t) => <Chip key={t}>{t}</Chip>)
        ) : (
          <Chip muted>We couldn't use this reading, so you typed in the values</Chip>
        )
      }
      note={billPeriodNote(bill)}
    />
  );
  const radiatorRows = radiatorPhotos.map((p) => (
    <EvidenceRow
      key={p.id}
      thumb={<Thumb preview={p.preview} icon="camera" label="your radiator photo" onOpen={() => setViewing({ kind: "radiator", id: p.id })} />}
      chips={radiatorChips(p, b, sources)}
    />
  ));
  const outdoorRow = outdoor?.r.is_outdoor_photo && (
    <EvidenceRow
      thumb={<Thumb preview={outdoor.preview} icon="unit" label="your garden photo" onOpen={() => setViewing({ kind: "outdoor" })} />}
      chips={
        <>
          <Chip>
            {outdoor.r.candidate_locations.length} possible spot{outdoor.r.candidate_locations.length === 1 ? "" : "s"} for the outdoor unit
          </Chip>
          {!!outdoor.r.risks.length && (
            <Chip muted>
              {outdoor.r.risks.length} thing{outdoor.r.risks.length === 1 ? "" : "s"} to check there
            </Chip>
          )}
        </>
      }
    />
  );

  const rows: Record<Group, ReactNode> = {
    bill: billRow || (chips.bill.length ? <ChipList items={chips.bill} /> : null),
    photo:
      radiatorRows.length || outdoorRow || chips.photo.length ? (
        <>
          {radiatorRows}
          {outdoorRow}
          {!!chips.photo.length && <ChipList items={chips.photo} />}
        </>
      ) : null,
    chat: chips.chat.length ? <ChipList items={chips.chat} /> : null,
    you: chips.you.length ? <ChipList items={chips.you} /> : null,
    range: chips.range.length ? <ChipList items={chips.range} /> : null,
    example: chips.example.length ? <ChipList items={chips.example} /> : null,
    assumed: chips.assumed.length ? <ChipList items={chips.assumed} dashed /> : null,
    missing: chips.missing.length ? <ChipList items={chips.missing} dashed /> : null,
  };

  return (
    <section className="answers-strip" aria-label="Where your answers come from">
      <div className="answers-head">
        <b>Where your answers come from</b>
        <button type="button" className="link small" onClick={onEdit}>
          Edit
        </button>
      </div>
      {GROUPS.filter(([g]) => rows[g]).map(([g, icon, label, hint]) => (
        <div className={`src-group src-${g}`} key={g}>
          <div className="src-label">
            <span className="src-title">
              <Icon name={icon} />
              {label}
            </span>
            {hint && <span className="src-hint">{hint}</span>}
          </div>
          <div className="src-items">{rows[g]}</div>
        </div>
      ))}
      <EvidenceViewer viewing={viewing} onClose={() => setViewing(null)} bill={bill} radiatorPhotos={radiatorPhotos} outdoor={outdoor} />
    </section>
  );
}

function billPeriodNote(bill: BillEvidence): string | null {
  const { r } = bill;
  const yearly = annualize(r);
  if (yearly == null || yearly === r.consumption_kwh || r.consumption_kwh == null) return null;
  return `${r.consumption_kwh.toLocaleString("en")} kWh over ${r.billing_period_days} days, scaled to one year`;
}

function radiatorChips(p: RadiatorEvidence, b: BuildingInput, sources: Sources): ReactNode {
  const { r } = p;
  if (!r.is_radiator_photo) return <Chip muted>No radiator recognised</Chip>;
  const out: ReactNode[] = [];
  if (p.usedFor.includes("radiators")) {
    out.push(
      <Chip key="size">
        {p.count}× type {r.radiator_type}, about {r.estimated_height_mm}×{r.estimated_length_mm} mm
      </Chip>,
    );
  } else {
    out.push(
      <Chip key="size" muted>
        Size unclear, not used
      </Chip>,
    );
  }
  if (p.usedFor.includes("pipe_system") && sources.pipe_system === "photo" && b.pipe_system && b.pipe_system !== "unknown") {
    out.push(<Chip key="pipe">{PIPES[b.pipe_system]}</Chip>);
  } else if (r.pipe_system_guess === "unknown" || r.pipe_system_confidence === "low") {
    out.push(
      <Chip key="pipe" muted>
        Pipe system: can't tell from this photo
      </Chip>,
    );
  } else {
    out.push(
      <Chip key="pipe" muted>
        Looks {r.pipe_system_guess}, but your answer counts
      </Chip>,
    );
  }
  return out;
}

const ChipList = ({ items, dashed }: { items: string[]; dashed?: boolean }) => (
  <ul className={`answer-chips${dashed ? " dashed" : ""}`}>
    {items.map((t) => (
      <Chip key={t}>{t}</Chip>
    ))}
  </ul>
);

function EvidenceRow({ thumb, chips, note }: { thumb: ReactNode; chips: ReactNode; note?: string | null }) {
  return (
    <div className="evidence-row">
      {thumb}
      <div>
        <ul className="answer-chips">{chips}</ul>
        {note && <div className="src-hint">{note}</div>}
      </div>
    </div>
  );
}

function Thumb({ preview, icon, label, onOpen }: { preview?: string; icon: IconName; label: string; onOpen: () => void }) {
  return (
    <button type="button" className="thumb" onClick={onOpen} aria-label={`Show ${label} and what we read from it`}>
      {preview ? <img src={preview} alt="" /> : <Icon name={icon} />}
    </button>
  );
}

/** Large view of one upload with everything the AI read from it. */
function EvidenceViewer(props: {
  viewing: Viewing | null;
  onClose: () => void;
  bill: BillEvidence | null;
  radiatorPhotos: RadiatorEvidence[];
  outdoor: OutdoorEvidence | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { viewing, bill, outdoor } = props;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (viewing && !d.open) d.showModal();
    if (!viewing && d.open) d.close();
  }, [viewing]);

  const radiator = viewing?.kind === "radiator" ? props.radiatorPhotos.find((p) => p.id === viewing.id) : undefined;
  let title = "";
  let image: string | undefined;
  let body: ReactNode = null;
  if (viewing?.kind === "bill" && bill) {
    title = `Your bill (${bill.fileName})`;
    image = bill.preview;
    body = (
      <>
        <p>
          <b>What we read:</b> {describeBill(bill.r)}
        </p>
        <p className="small muted">Reading confidence: {bill.r.confidence}.</p>
        {bill.pdfUrl && (
          <p>
            <a href={bill.pdfUrl} target="_blank" rel="noreferrer">
              Open the PDF
            </a>
          </p>
        )}
      </>
    );
  } else if (radiator) {
    const r = radiator.r;
    title = "Your radiator photo";
    image = radiator.preview;
    body = (
      <>
        <p>
          <b>What we read:</b> type {r.radiator_type}
          {r.estimated_height_mm && r.estimated_length_mm ? `, about ${r.estimated_height_mm} × ${r.estimated_length_mm} mm` : ""}. Pipe system:{" "}
          {r.pipe_system_guess === "unknown" ? "can't tell" : r.pipe_system_guess} ({r.pipe_system_confidence} confidence).
        </p>
        {!!r.cues.length && (
          <>
            <b>What we saw</b>
            <ul>
              {r.cues.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </>
        )}
        {r.photo_tips && <p className="small muted">{r.photo_tips}</p>}
      </>
    );
  } else if (viewing?.kind === "outdoor" && outdoor) {
    title = "Your garden or wall photo";
    image = outdoor.preview;
    body = (
      <>
        <b>Possible spots for the outdoor unit</b>
        <ul>
          {outdoor.r.candidate_locations.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        {!!outdoor.r.risks.length && (
          <>
            <b>Things to check there</b>
            <ul>
              {outdoor.r.risks.map((x) => (
                <li key={x.risk}>
                  {x.risk} <span className="muted">({x.severity})</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </>
    );
  }

  return (
    <dialog ref={ref} className="viewer" onClose={props.onClose} onClick={(e) => e.target === ref.current && props.onClose()} aria-label={title}>
      {viewing && (
        <div className="viewer-body">
          <div className="viewer-head">
            <b>{title}</b>
            <button type="button" className="link" onClick={props.onClose}>
              Close
            </button>
          </div>
          {image && <img src={image} alt={title} />}
          {body}
          <p className="small muted">
            The AI only reads the file; our rules calculate the result. Your files are not saved: they were sent once to the AI service to be read and are kept only in this browser tab.
          </p>
        </div>
      )}
    </dialog>
  );
}
