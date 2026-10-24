import type { BuildingInput } from "../engine/types";
import type { Place } from "../lib/geocode";
import type { Sources } from "../lib/sources";

// The installer brief travels entirely in the link's #fragment: browsers never send the
// fragment to a server, so nothing is stored or logged anywhere. The link holds the
// homeowner's answers only; the brief page re-runs the rules engine, so it can never show
// numbers that differ from the app.

const VERSION = 1;

export interface BriefPayload {
  v: typeof VERSION;
  /** ISO date the brief was made. */
  made: string;
  input: BuildingInput;
  sources: Sources;
  /** Postcode and town by default; the street only if the homeowner chose to include it. */
  place: { area: string | null; street: string | null } | null;
  /** The outdoor-spot reading, if a photo was analysed (advice, not a decision). */
  outdoor: { spots: string[]; risks: string[]; technician: string[] } | null;
}

/** "80331 München" from a geocoded place, or null when it carries no postcode or town. */
export function areaOf(place: Place): string | null {
  const postcode = place.label.match(/\b\d{5}\b/)?.[0] ?? null;
  const area = [postcode, place.city].filter(Boolean).join(" ");
  return area || null;
}

/** Drops empty values so the link (and its QR code) stays short. */
function compact<T extends object>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && v.length === 0)),
  ) as T;
}

const toBase64Url = (bytes: Uint8Array) => {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const fromBase64Url = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([new Uint8Array(bytes)]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export async function encodeBrief(p: Omit<BriefPayload, "v">): Promise<string> {
  const { building_id: _id, ...input } = p.input;
  const json = JSON.stringify({ ...p, v: VERSION, input: compact(input), sources: compact(p.sources) });
  return `${VERSION}.${toBase64Url(await pipe(new TextEncoder().encode(json), new CompressionStream("deflate-raw")))}`;
}

/** Null for anything that isn't a brief we made: a broken, truncated or tampered link. */
export async function decodeBrief(token: string): Promise<BriefPayload | null> {
  const [version, data] = token.split(".", 2);
  if (version !== String(VERSION) || !data) return null;
  try {
    const json = new TextDecoder().decode(await pipe(fromBase64Url(data), new DecompressionStream("deflate-raw")));
    const p = JSON.parse(json) as Partial<BriefPayload>;
    if (p.v !== VERSION || typeof p.input !== "object" || p.input === null || Array.isArray(p.input)) return null;
    // Missing fields are unknowns, exactly like an unanswered question in the app.
    const blank: BuildingInput = {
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
    return {
      v: VERSION,
      made: typeof p.made === "string" ? p.made : "",
      input: { ...blank, ...p.input },
      sources: typeof p.sources === "object" && p.sources ? p.sources : {},
      place: p.place ?? null,
      outdoor: p.outdoor ?? null,
    };
  } catch {
    return null;
  }
}

export const briefUrl = (origin: string, token: string) => `${origin}/brief#${token}`;
