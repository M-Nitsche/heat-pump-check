import { useEffect, useRef, useState } from "react";
import type { BuildingInput, RadiatorType } from "../engine/types";
import { analyze, type AnalyzeResultMap, type AnalyzeTask } from "./api";

export type BillResult = AnalyzeResultMap["bill"];
export type RadiatorResult = AnalyzeResultMap["radiator"];
export type OutdoorResult = AnalyzeResultMap["outdoor"];

/** Bills often cover 11–13 months; scale to 365 days so the engine always gets a yearly value. */
const PERIOD_TOLERANCE_DAYS = 10;
/** Shorter periods depend too much on the season to extrapolate. */
export const MIN_PERIOD_DAYS = 300;
// Plausible panel-radiator sizes; photo estimates outside are not used.
const RADIATOR_HEIGHT_MM = [200, 1000];
const RADIATOR_LENGTH_MM = [300, 3000];

/** Yearly kWh, or null when the bill doesn't show a long enough period to say. */
export function annualize(r: BillResult): number | null {
  const kwh = r.consumption_kwh;
  const days = r.billing_period_days;
  if (kwh == null || !days || days < MIN_PERIOD_DAYS) return null;
  if (Math.abs(days - 365) <= PERIOD_TOLERANCE_DAYS) return kwh;
  return Math.round((kwh * 365) / days);
}

/** Fields to fill in from a bill, or null when the reading isn't trustworthy enough to apply. */
export function billPatch(r: BillResult): Partial<BuildingInput> | null {
  const yearly = annualize(r);
  // Low-confidence readings are shown for the user to type in, not applied.
  if (!r.is_energy_bill || r.confidence === "low" || yearly == null) return null;
  return {
    annual_consumption_kwh: yearly,
    ...(r.energy_carrier ? { energy_carrier: r.energy_carrier } : {}),
    ...(r.energy_carrier_detail ? { energy_carrier_detail: r.energy_carrier_detail } : {}),
  };
}

/** The bill reading in one sentence, for the homeowner. */
export function describeBill(r: BillResult): string {
  if (!r.is_energy_bill) return `This doesn't look like an energy bill. ${r.notes}`;
  const yearly = annualize(r);
  return (
    `${r.consumption_kwh?.toLocaleString("en") ?? "?"} kWh ${r.energy_carrier_detail ?? ""}` +
    (r.billing_period_days ? ` over ${r.billing_period_days} days` : "") +
    (r.total_cost_eur != null ? ` for ${r.total_cost_eur} €` : "") +
    (yearly != null && yearly !== r.consumption_kwh ? ` → ${yearly.toLocaleString("en")} kWh per year` : "") +
    (!r.billing_period_days ? ". No billing period found, so we can't tell if this is a full year" : "") +
    (r.billing_period_days && r.billing_period_days < MIN_PERIOD_DAYS ? ". The period is too short to extrapolate to a year" : "") +
    `. ${r.notes}`
  );
}

const inRange = (v: number | null, [min, max]: number[]) => v != null && v >= min && v <= max;
export const usableSize = (r: RadiatorResult) =>
  r.radiator_type !== "unknown" && inRange(r.estimated_height_mm, RADIATOR_HEIGHT_MM) && inRange(r.estimated_length_mm, RADIATOR_LENGTH_MM);
const pipeKnown = (p: BuildingInput["pipe_system"]) => p != null && p !== "unknown";
const usePipe = (r: RadiatorResult) => r.pipe_system_guess !== "unknown" && r.pipe_system_confidence !== "low";

/** Fields a radiator photo fills in. A photo never overrides a pipe system the user already knows. */
export function radiatorPatch(cur: BuildingInput, r: RadiatorResult, count: number): Partial<BuildingInput> {
  const patch: Partial<BuildingInput> = {};
  if (usePipe(r) && !pipeKnown(cur.pipe_system)) patch.pipe_system = r.pipe_system_guess as BuildingInput["pipe_system"];
  if (usableSize(r)) {
    patch.radiators = [
      ...(cur.radiators ?? []),
      { type: r.radiator_type as RadiatorType, heightMm: r.estimated_height_mm!, lengthMm: r.estimated_length_mm!, count },
    ];
  }
  return patch;
}

export type UploadStatus = { state: "idle" } | { state: "busy" } | { state: "error"; message: string };

/** Runs one AI reading. Answers that arrive after the component unmounted (e.g. another example home) are dropped. */
export function useAnalyze<T extends AnalyzeTask>(task: T) {
  const [status, setStatus] = useState<UploadStatus>({ state: "idle" });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function run(file: File) {
    setStatus({ state: "busy" });
    try {
      const out = await analyze(task, file);
      if (!mounted.current) return null;
      setStatus({ state: "idle" });
      return out;
    } catch (e) {
      if (mounted.current) setStatus({ state: "error", message: (e as Error).message });
      return null;
    }
  }
  return { status, run };
}
