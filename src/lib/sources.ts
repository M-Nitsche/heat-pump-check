import type { BuildingInput } from "../engine/types";

// Where each input value came from, so the result can show what is known vs. read by AI vs. assumed.

export type FieldSource = "example" | "you" | "range" | "bill" | "photo" | "chat";
export type Sources = Partial<Record<keyof BuildingInput, FieldSource>>;

export const SOURCE_LABEL: Record<FieldSource, string> = {
  example: "example data",
  you: "you",
  range: "picked from a range",
  bill: "from bill",
  photo: "from photo",
  chat: "from chat",
};

export const isSet = (v: unknown) => v != null && v !== "" && v !== "unknown" && !(Array.isArray(v) && v.length === 0);

/** Marks every filled-in field of `b` as coming from `source`. */
export function sourcesOf(b: BuildingInput, source: FieldSource): Sources {
  const out: Sources = {};
  for (const [k, v] of Object.entries(b) as [keyof BuildingInput, unknown][]) {
    if (k !== "building_id" && isSet(v)) out[k] = source;
  }
  return out;
}

/** Sets `source` for `fields`, dropping fields that are now empty. */
export function withSource(cur: Sources, b: BuildingInput, fields: (keyof BuildingInput)[], source: FieldSource): Sources {
  const next = { ...cur };
  for (const f of fields) {
    if (isSet(b[f])) next[f] = source;
    else delete next[f];
  }
  return next;
}
