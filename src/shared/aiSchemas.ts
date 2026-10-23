import { z } from "zod";
import { IMAGE_TYPES, MAX_DATA_CHARS } from "./limits";

// Single definition of what the AI extracts. The Pages Function uses the schemas for
// structured output; the browser only imports the inferred types.

const Confidence = z.enum(["low", "medium", "high"]);

export const BillResult = z.object({
  is_energy_bill: z.boolean(),
  consumption_kwh: z.number().nullable().describe("Heating fuel consumption for the billing period, converted to kWh"),
  energy_carrier: z.enum(["gas", "oil", "district", "electric"]).nullable(),
  energy_carrier_detail: z.string().nullable().describe("e.g. natural gas, LPG, heating oil"),
  billing_period_days: z.number().nullable(),
  total_cost_eur: z.number().nullable().describe("Cost of the heating fuel for the billing period"),
  confidence: Confidence,
  notes: z.string().describe("What was read, and anything unclear, in one or two short sentences"),
});

export const RadiatorResult = z.object({
  is_radiator_photo: z.boolean(),
  radiator_type: z.enum(["10", "11", "20", "21", "22", "33", "unknown"]).describe("Panels + fin layers, e.g. 22"),
  estimated_height_mm: z.number().nullable(),
  estimated_length_mm: z.number().nullable(),
  pipe_system_guess: z.enum(["two-pipe", "single-pipe", "unknown"]),
  pipe_system_confidence: Confidence,
  cues: z.array(z.string()).describe("Visual cues behind the guesses"),
  photo_tips: z.string().nullable().describe("What photo would resolve remaining uncertainty"),
});

export const OutdoorResult = z.object({
  is_outdoor_photo: z.boolean(),
  candidate_locations: z.array(z.string()),
  risks: z.array(z.object({ risk: z.string(), severity: z.enum(["low", "medium", "high"]) })),
  needs_technician: z.array(z.string()),
});

export const AnalyzeRequest = z.discriminatedUnion("task", [
  z.object({ task: z.literal("bill"), mediaType: z.enum([...IMAGE_TYPES, "application/pdf"]), data: z.string().min(1).max(MAX_DATA_CHARS) }),
  z.object({ task: z.literal("radiator"), mediaType: z.enum(IMAGE_TYPES), data: z.string().min(1).max(MAX_DATA_CHARS) }),
  z.object({ task: z.literal("outdoor"), mediaType: z.enum(IMAGE_TYPES), data: z.string().min(1).max(MAX_DATA_CHARS) }),
]);

export type AnalyzeTask = z.infer<typeof AnalyzeRequest>["task"];
export interface AnalyzeResultMap {
  bill: z.infer<typeof BillResult>;
  radiator: z.infer<typeof RadiatorResult>;
  outdoor: z.infer<typeof OutdoorResult>;
}
