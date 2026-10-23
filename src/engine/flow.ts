import {
  JAZ,
  RADIATOR_OUTPUT_FACTOR_55C,
  RADIATOR_W_PER_M2_FACE,
  RADIATORS_HOT_W_PER_M2,
  RADIATORS_OK_W_PER_M2,
} from "./constants";
import type { BuildingInput, FlowClass, FlowResult, HeatLoadResult } from "./types";

/** Our assumption: at ~60 °C flow a radiator delivers ~60 % of its rated output. */
export const RADIATOR_OUTPUT_FACTOR_60C = 0.6;

const result = (flowClass: FlowClass, reason: string, confidence: FlowResult["confidence"]): FlowResult => ({
  flowClass,
  jaz: JAZ[flowClass],
  reason,
  confidence,
});

export function ratedRadiatorOutputW(b: BuildingInput): number | null {
  if (!b.radiators?.length) return null;
  return b.radiators.reduce(
    (sum, r) => sum + RADIATOR_W_PER_M2_FACE[r.type] * (r.heightMm / 1000) * (r.lengthMm / 1000) * r.count,
    0,
  );
}

export function estimateFlow(b: BuildingInput, load: HeatLoadResult): FlowResult {
  const t = b.flow_temperature_c;
  if (t != null) {
    if (t <= 40 && b.heat_distribution === "underfloor") return result("underfloor", `measured flow temperature ${t} °C`, "high");
    if (t <= 55) return result("le55", `measured flow temperature ${t} °C`, "high");
    if (t <= 60) return result("55to60", `measured flow temperature ${t} °C`, "high");
    return result("gt60", `measured flow temperature ${t} °C is above what heat pumps run economically`, "high");
  }

  if (b.heat_distribution === "underfloor") {
    return result("underfloor", "underfloor heating runs at ~35 °C", "high");
  }

  const rated = ratedRadiatorOutputW(b);
  if (rated != null && load.best != null) {
    const needW = load.best * 1000;
    const at55 = rated * RADIATOR_OUTPUT_FACTOR_55C;
    const at60 = rated * RADIATOR_OUTPUT_FACTOR_60C;
    const detail = `radiators rated ~${(rated / 1000).toFixed(1)} kW deliver ~${(at55 / 1000).toFixed(1)} kW at 55 °C vs ~${load.best.toFixed(1)} kW needed`;
    if (at55 >= needW) return result("le55", detail, "medium");
    if (at60 >= needW) return result("55to60", detail, "medium");
    return result("gt60", `${detail}: some radiators would need to be replaced`, "medium");
  }

  const circuit = b.heat_distribution === "mixed" ? "the radiator circuit sets the flow temperature; " : "";
  if (b.pipe_system === "single-pipe") {
    return result("55to60", `${circuit}single-pipe loops usually need a higher flow temperature for the last radiators`, "medium");
  }

  const w = load.wPerM2;
  if (w == null) {
    return result("55to60", `${circuit}radiator sizes and heat load unknown, so we assume 55–60 °C to be safe`, "low");
  }
  if (w <= RADIATORS_OK_W_PER_M2) {
    return result("le55", `${circuit}at ~${Math.round(w)} W/m² typical panel radiators manage with ≤ 55 °C`, "medium");
  }
  if (w <= RADIATORS_HOT_W_PER_M2) {
    return result(
      "55to60",
      `${circuit}at ~${Math.round(w)} W/m² the existing radiators may need 55–60 °C, so we calculate conservatively`,
      "low",
    );
  }
  return result(
    "55to60",
    `${circuit}at ~${Math.round(w)} W/m² radiators likely need > 55 °C; some may need upgrading`,
    "low",
  );
}
