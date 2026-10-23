import type { BuildingInput } from "./types";

// Deterministic keyword/regex extraction from the free-text fields. Works offline and
// keeps the engine testable; an LLM pass can add signals on top but never replaces these.

export interface UValues {
  wall?: number;
  windows?: number;
  roof?: number;
}

export interface Signals {
  otherHeatSource: string | null;
  solarThermal: boolean;
  uValues: UValues | null;
  goodEnvelopeFromUValues: boolean;
  unusedArea: boolean;
  attachedHouse: boolean;
  noAdditionalInsulation: boolean;
  valvesNeedReplacement: number | null;
  lpg: boolean;
  statedOilLitres: number | null;
  evidence: string[];
}

const num = (s: string) => Number(s.replace(",", "."));

function parseUValues(text: string): UValues | null {
  if (!/u-?value|w\/\(m²k\)|w\/m2k/i.test(text)) return null;
  const grab = (re: RegExp) => {
    const m = text.match(re);
    return m ? num(m[1]) : undefined;
  };
  const u: UValues = {
    wall: grab(/(?:external |outer )?wall\s*(?:approx\.\s*)?(\d+[.,]\d+)/i),
    windows: grab(/windows?\s*(?:approx\.\s*)?(\d+[.,]\d+)/i),
    roof: grab(/roof\s*(?:approx\.\s*)?(\d+[.,]\d+)/i),
  };
  return u.wall || u.windows || u.roof ? u : null;
}

export function extractSignals(b: BuildingInput): Signals {
  const notes = b.building_notes ?? "";
  const radiators = b.radiator_info ?? "";
  const carrier = b.energy_carrier_detail ?? "";
  const all = `${notes} ${radiators} ${carrier}`;
  const evidence: string[] = [];

  const stove = all.match(/wood stove|tiled stove|fireplace|pellet stove|kaminofen|kachelofen|schwedenofen/i);
  const otherHeatSource = stove ? stove[0].toLowerCase() : null;
  if (otherHeatSource) evidence.push(`Other heat source mentioned: "${otherHeatSource}"`);

  const solarThermal = /solar thermal|solarthermie/i.test(all);
  if (solarThermal) evidence.push("Solar thermal system present");

  const uValues = parseUValues(notes);
  const goodEnvelopeFromUValues =
    !!uValues && (uValues.wall ?? 1) <= 0.35 && (uValues.windows ?? 2) <= 1.4;
  if (uValues) {
    evidence.push(
      `U-values stated by owner: wall ${uValues.wall ?? "?"}, windows ${uValues.windows ?? "?"}, roof ${uValues.roof ?? "?"} W/(m²K)` +
        (goodEnvelopeFromUValues ? " → close to modern standard" : ""),
    );
  }

  const unusedArea = /not lived in|unused|not heated|unbeheizt/i.test(notes);
  if (unusedArea) evidence.push("Part of the floor area is not lived in / not heated");

  const attachedHouse = /semi-detached|terraced|row house|doppelhaus|reihenhaus/i.test(notes);
  if (attachedHouse) evidence.push("Attached house (shared wall) → less heat loss than a detached house");

  const noAdditionalInsulation = /no (additional )?insulation/i.test(notes);
  if (noAdditionalInsulation) evidence.push("No extra insulation mentioned");

  const valves = radiators.match(/(\d+)\s+valves?\s+(?:would\s+)?need\s+replac/i);
  const valvesNeedReplacement = valves ? Number(valves[1]) : null;
  if (valvesNeedReplacement) evidence.push(`${valvesNeedReplacement} radiator valves need replacement`);

  const lpg = /\bLPG\b|flüssiggas|liquefied petroleum/i.test(carrier);
  if (lpg) evidence.push("Fuel is LPG (Flüssiggas), not natural gas");

  const litres = carrier.match(/(\d[\d.,]*)\s*(?:litres|liters|l)\b/i);
  const statedOilLitres = litres ? Number(litres[1].replace(/[.,]/g, "")) : null;

  return {
    otherHeatSource,
    solarThermal,
    uValues,
    goodEnvelopeFromUValues,
    unusedArea,
    attachedHouse,
    noAdditionalInsulation,
    valvesNeedReplacement,
    lpg,
    statedOilLitres,
    evidence,
  };
}
