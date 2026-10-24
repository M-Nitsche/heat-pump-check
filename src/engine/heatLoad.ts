import {
  AREA_BANDS,
  CONSUMPTION_UNCERTAINTY,
  DEFAULT_PERSONS,
  FULL_LOAD_HOURS,
  HOT_WATER_KWH_PER_PERSON,
  IMPLAUSIBLY_LOW_W_PER_M2,
  MODERN_BUILD_YEAR,
  SOLAR_THERMAL_HOT_WATER_SHARE,
  USEFUL_HEAT_FACTOR,
  type AreaBandKey,
} from "./constants";
import type { Signals } from "./signals";
import type { AreaEstimate, BuildingInput, ConsumptionEstimate, HeatLoadResult } from "./types";

export function pickAreaBand(b: BuildingInput, s: Signals): { key: AreaBandKey; reason: string } | null {
  const year = b.construction_year;
  if (b.renovation_status === "fully") return { key: "renovated_2002plus", reason: "fully renovated" };
  if (s.goodEnvelopeFromUValues) {
    return { key: "renovated_2002plus", reason: "the owner's U-values are close to modern standard" };
  }
  if (year == null) return null;
  if (year >= MODERN_BUILD_YEAR) return { key: "renovated_2002plus", reason: `built ${year}` };
  if (year >= 1979) return { key: "y1980s_1990s", reason: `built ${year}` };
  if (b.renovation_status === "partially") {
    return { key: "y1980s_1990s", reason: `built ${year}, partially renovated` };
  }
  return {
    key: "unrenovated_pre1979",
    reason: b.renovation_status === "unrenovated" ? `built ${year}, unrenovated` : `built ${year}, no renovation documented`,
  };
}

export function areaEstimate(b: BuildingInput, s: Signals): AreaEstimate | null {
  if (!b.floor_area_m2) return null;
  const band = pickAreaBand(b, s);
  if (!band) return null;
  const { label, low, high } = AREA_BANDS[band.key];
  return {
    band: label,
    wPerM2: { low, high },
    kw: { low: (b.floor_area_m2 * low) / 1000, high: (b.floor_area_m2 * high) / 1000 },
    bandReason: band.reason,
  };
}

/** Unknown "hot water via heating" is treated as yes (the common case) and listed as missing. */
export function hotWaterKwh(b: BuildingInput, s: Signals): number {
  if (b.hot_water_via_heating === false) return 0;
  const persons = b.persons_in_household ?? DEFAULT_PERSONS;
  const share = s.solarThermal ? 1 - SOLAR_THERMAL_HOT_WATER_SHARE : 1;
  return persons * HOT_WATER_KWH_PER_PERSON * share;
}

export function consumptionEstimate(b: BuildingInput, s: Signals): ConsumptionEstimate | null {
  if (!b.annual_consumption_kwh) return null;
  const usefulHeatFactor = USEFUL_HEAT_FACTOR[b.energy_carrier ?? "gas"];
  const hw = hotWaterKwh(b, s);
  const spaceHeatKwh = b.annual_consumption_kwh * usefulHeatFactor - hw;
  const kw = Math.max(0, spaceHeatKwh) / FULL_LOAD_HOURS;
  const wPerM2 = b.floor_area_m2 ? (kw * 1000) / b.floor_area_m2 : null;

  let reliability: ConsumptionEstimate["reliability"] = "good";
  let reliabilityReason: string | undefined;
  if (spaceHeatKwh <= 0) {
    reliability = "lowerBound";
    reliabilityReason = `the estimated hot water (${Math.round(hw)} kWh) uses up the whole bill, so it says nothing about heating`;
  } else if (s.otherHeatSource) {
    reliability = "lowerBound";
    reliabilityReason = `a ${s.otherHeatSource} covers part of the heat, so the bill understates the real demand`;
  } else if (wPerM2 != null && wPerM2 < IMPLAUSIBLY_LOW_W_PER_M2) {
    reliability = "lowerBound";
    reliabilityReason = `${Math.round(wPerM2)} W/m² is implausibly low for this house (partial occupancy, a short billing period or a missing fuel delivery?)`;
  }
  return { consumptionKwh: b.annual_consumption_kwh, usefulHeatFactor, hotWaterKwh: hw, kw, wPerM2, reliability, reliabilityReason };
}

export function estimateHeatLoad(b: BuildingInput, s: Signals): HeatLoadResult {
  const area = areaEstimate(b, s);
  const consumption = consumptionEstimate(b, s);
  const areaMid = area ? (area.kw.low + area.kw.high) / 2 : null;
  const divergence =
    area && consumption && consumption.kw > 0
      ? Math.max(consumption.kw, areaMid!) / Math.min(consumption.kw, areaMid!)
      : null;
  const perM2 = (kw: number) => (b.floor_area_m2 ? (kw * 1000) / b.floor_area_m2 : null);
  const none = (methodReason: string): HeatLoadResult => ({
    area,
    consumption,
    best: null,
    range: null,
    method: "none",
    methodReason,
    wPerM2: null,
    divergence,
  });

  if (consumption?.reliability === "good") {
    const lo = consumption.kw * (1 - CONSUMPTION_UNCERTAINTY);
    const hi = consumption.kw * (1 + CONSUMPTION_UNCERTAINTY);
    return {
      area,
      consumption,
      best: consumption.kw,
      range: area ? { low: Math.min(lo, area.kw.low), high: Math.max(hi, area.kw.high) } : { low: lo, high: hi },
      method: "consumption",
      methodReason: "measured consumption reflects this house better than a table value for its age",
      wPerM2: perM2(consumption.kw),
      divergence,
    };
  }

  if (area) {
    // Consumption, if any, is only a lower bound here: take whichever is higher.
    const floor = consumption?.kw ?? 0;
    const best = Math.max(areaMid!, floor);
    return {
      area,
      consumption,
      best,
      range: { low: Math.max(area.kw.low, floor), high: Math.max(area.kw.high, floor) },
      method: "area",
      methodReason: consumption
        ? `consumption is only a lower bound (${consumption.reliabilityReason}), so we take the higher of the two`
        : "no consumption data, so only the floor area × age method is available",
      wPerM2: perM2(best),
      divergence,
    };
  }

  if (consumption && consumption.kw > 0) {
    return {
      area,
      consumption,
      best: consumption.kw,
      range: { low: consumption.kw, high: consumption.kw * 1.5 },
      method: "consumption",
      methodReason: `only consumption is available and it is a lower bound: ${consumption.reliabilityReason}`,
      wPerM2: perM2(consumption.kw),
      divergence,
    };
  }

  return none(
    consumption
      ? `consumption can't be used (${consumption.reliabilityReason}) and floor area or construction year is missing`
      : "neither floor area + construction year nor annual consumption are known",
  );
}
