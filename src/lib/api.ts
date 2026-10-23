import { toBase64, toUploadableImage } from "./image";

export type AnalyzeTask = "bill" | "radiator" | "outdoor";

export interface BillResult {
  is_energy_bill: boolean;
  annual_consumption_kwh: number | null;
  original_value: number | null;
  original_unit: "kWh" | "m3" | "litre" | "other" | null;
  energy_carrier: "gas" | "oil" | "district" | "electric" | null;
  energy_carrier_detail: string | null;
  billing_period_days: number | null;
  total_cost_eur: number | null;
  confidence: "low" | "medium" | "high";
  notes: string;
}

export interface RadiatorResult {
  is_radiator_photo: boolean;
  heating_type: string;
  radiator_type: "10" | "11" | "20" | "21" | "22" | "33" | "unknown";
  estimated_height_mm: number | null;
  estimated_length_mm: number | null;
  pipe_system_guess: "two-pipe" | "single-pipe" | "unknown";
  pipe_system_confidence: "low" | "medium" | "high";
  cues: string[];
  photo_tips: string | null;
}

export interface OutdoorResult {
  is_outdoor_photo: boolean;
  candidate_locations: string[];
  risks: { risk: string; severity: "low" | "medium" | "high" }[];
  needs_technician: string[];
}

export interface AnalyzeResultMap {
  bill: BillResult;
  radiator: RadiatorResult;
  outdoor: OutdoorResult;
}

export async function analyze<T extends AnalyzeTask>(
  task: T,
  file: File,
): Promise<{ result: AnalyzeResultMap[T]; previewUrl?: string }> {
  const isPdf = file.type === "application/pdf";
  const payload = isPdf
    ? { mediaType: "application/pdf", data: await toBase64(file) }
    : await toUploadableImage(file);
  const res = await fetch("/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ task, mediaType: payload.mediaType, data: payload.data }),
  });
  if (res.status === 404) throw new Error("AI service not running. Start it with `npm run dev:api`.");
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return { result: body.result, previewUrl: "previewUrl" in payload ? payload.previewUrl : undefined };
}
