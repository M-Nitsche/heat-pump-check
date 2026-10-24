import { MODERN_U_VALUE } from "./constants";
import type { BuildingInput, OtherHeatSource } from "./types";

// Deterministic keyword/regex extraction from the free-text fields. Works offline and
// keeps the engine testable.

export interface UValues {
  wall?: number;
  windows?: number;
}

export interface Signals {
  otherHeatSource: string | null;
  solarThermal: boolean;
  goodEnvelopeFromUValues: boolean;
  attachedHouse: boolean;
  noAdditionalInsulation: boolean;
  valvesNeedReplacement: number | null;
  /** Total number of radiators stated in radiator_info, if any. */
  radiatorCount: number | null;
  lpg: boolean;
}

const NEGATION = /\b(no|not|without|kein|keine|keinen|ohne)\b[^.;,]{0,25}$/i;
const num = (s: string) => Number(s.replace(",", "."));

/** First match of `re` in `text` that isn't negated just before it ("no wood stove"). */
function affirmed(text: string, re: RegExp): string | null {
  for (const m of text.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))) {
    if (!NEGATION.test(text.slice(0, m.index))) return m[0];
  }
  return null;
}

function parseUValues(text: string): UValues | null {
  if (!/u-?value|w\/\(m²k\)|w\/m2k/i.test(text)) return null;
  const grab = (re: RegExp) => {
    const m = text.match(re);
    return m ? num(m[1]) : undefined;
  };
  const u: UValues = {
    wall: grab(/(?:external |outer )?wall\s*(?:approx\.\s*)?(\d+[.,]\d+)/i),
    windows: grab(/windows?\s*(?:approx\.\s*)?(\d+[.,]\d+)/i),
  };
  return u.wall || u.windows ? u : null;
}

const OTHER_HEAT_TEXT: Record<OtherHeatSource, string> = { wood_stove: "wood stove", solar_thermal: "solar thermal" };

export function extractSignals(b: BuildingInput): Signals {
  const notes = b.building_notes ?? "";
  const radiators = b.radiator_info ?? "";
  const carrier = b.energy_carrier_detail ?? "";
  // Structured answers (wizard, chat) read like notes; the full stop keeps a "no" in the notes from negating them.
  const extra = (b.other_heat_sources ?? []).map((x) => `. ${OTHER_HEAT_TEXT[x]}`).join("");
  const all = `${notes} ${radiators} ${carrier}${extra}`;

  const stove = affirmed(all, /wood stove|tiled stove|fireplace|pellet stove|kaminofen|kachelofen|schwedenofen/i);
  const u = parseUValues(notes);
  const valves = radiators.match(/(\d+)\s+valves?\s+(?:would\s+)?need\s+replac/i);
  const count = radiators.match(/(\d+)\s+radiators?\b/i);

  return {
    otherHeatSource: stove ? stove.toLowerCase() : null,
    solarThermal: affirmed(all, /solar thermal|solarthermie/i) != null,
    goodEnvelopeFromUValues: !!u && (u.wall ?? Infinity) <= MODERN_U_VALUE.wall && (u.windows ?? Infinity) <= MODERN_U_VALUE.windows,
    attachedHouse: affirmed(notes, /semi-detached|terraced|row house|doppelhaus|reihenhaus/i) != null,
    noAdditionalInsulation: /no (additional )?insulation/i.test(notes),
    valvesNeedReplacement: valves ? Number(valves[1]) : null,
    radiatorCount: count ? Number(count[1]) : null,
    lpg: /\bLPG\b|flüssiggas|liquefied petroleum/i.test(carrier),
  };
}
