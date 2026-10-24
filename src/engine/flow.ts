import {
  JAZ,
  RADIATOR_OUTPUT_FACTOR_55C,
  RADIATOR_OUTPUT_FACTOR_60C,
  RADIATOR_W_PER_M2_FACE,
  RADIATORS_HOT_W_PER_M2,
  RADIATORS_OK_W_PER_M2,
} from "./constants";
import type { Signals } from "./signals";
import type { BuildingInput, FlowClass, FlowResult, HeatLoadResult } from "./types";

const result = (flowClass: FlowClass, reason: string, confidence: FlowResult["confidence"]): FlowResult => ({
  flowClass,
  jaz: flowClass === "gt60" || flowClass === "none" ? null : JAZ[flowClass],
  reason,
  confidence,
});

/** Radiators documented by photo, and whether they are all of them. */
export function radiatorInventory(b: BuildingInput, s: Signals) {
  const observed = b.radiators ?? [];
  const count = observed.reduce((n, r) => n + r.count, 0);
  const ratedW = observed.reduce(
    (sum, r) => sum + RADIATOR_W_PER_M2_FACE[r.type] * (r.heightMm / 1000) * (r.lengthMm / 1000) * r.count,
    0,
  );
  return { count, ratedW, total: s.radiatorCount, complete: s.radiatorCount != null && count >= s.radiatorCount };
}

export function estimateFlow(b: BuildingInput, load: HeatLoadResult, s: Signals): FlowResult {
  if (b.heat_distribution === "none") return result("none", "no water-based heating (stoves or night storage heaters)", "high");
  const t = b.flow_temperature_c;
  if (t != null) {
    const reason = `flow temperature on cold days ${t} °C, as entered`;
    if (t <= 40 && b.heat_distribution === "underfloor") return result("underfloor", reason, "high");
    if (t <= 55) return result("le55", reason, "high");
    if (t <= 60) return result("55to60", reason, "high");
    return result("gt60", `${reason}, above what heat pumps run economically`, "high");
  }

  if (b.heat_distribution === "underfloor") {
    return result("underfloor", "underfloor heating runs at ~35 °C", "high");
  }

  // Photo estimates only decide when every radiator is covered, and never turn the result red.
  const inv = radiatorInventory(b, s);
  if (inv.complete && load.best != null) {
    const needW = load.best * 1000;
    const detail = `the photographed radiators (rated ~${(inv.ratedW / 1000).toFixed(1)} kW) deliver ~${((inv.ratedW * RADIATOR_OUTPUT_FACTOR_55C) / 1000).toFixed(1)} kW at 55 °C vs ~${load.best.toFixed(1)} kW needed`;
    if (inv.ratedW * RADIATOR_OUTPUT_FACTOR_55C >= needW) return result("le55", detail, "medium");
    if (inv.ratedW * RADIATOR_OUTPUT_FACTOR_60C >= needW) return result("55to60", detail, "medium");
    return result("55to60", `${detail}: even at 60 °C some radiators would need upgrading`, "medium");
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
    return result("55to60", `${circuit}at ~${Math.round(w)} W/m² the existing radiators may need 55–60 °C, so we calculate conservatively`, "low");
  }
  return result("55to60", `${circuit}at ~${Math.round(w)} W/m² radiators likely need > 55 °C; some may need upgrading`, "low");
}
