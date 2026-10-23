import {
  BOILER_EFFICIENCY,
  CONTRADICTION_RATIO,
  FULL_LOAD_HOURS,
  HOT_WATER_KWH_PER_PERSON,
  INSULATION_HINT_W_PER_M2,
  PRICE_HP_ELECTRICITY_EUR_PER_KWH,
  RADIATOR_OUTPUT_FACTOR_55C,
} from "./constants";
import { estimateCosts } from "./costs";
import { estimateFlow } from "./flow";
import { DEFAULT_PERSONS, estimateHeatLoad, hotWaterKwh, SOLAR_THERMAL_HOT_WATER_SHARE } from "./heatLoad";
import { extractSignals, type Signals } from "./signals";
import type { Assessment, Assumption, BuildingInput, Check, FlowResult, HeatLoadResult, Verdict } from "./types";

const ALWAYS_TECHNICIAN = [
  "Exact room-by-room heat load (DIN EN 12831)",
  "Electrical capacity of the house connection and meter cabinet",
  "Where the outdoor unit can go (distance, noise to neighbours, foundation)",
];

const kw = (v: number) => `${v.toFixed(1)} kW`;

function loadChecks(b: BuildingInput, load: HeatLoadResult, s: Signals): Check[] {
  const checks: Check[] = [];
  if (load.best == null) {
    checks.push({
      id: "load-unknown",
      status: "unknown",
      title: "Heat load can't be estimated yet",
      detail: "Add the floor area and construction year, or the annual consumption from your energy bill.",
    });
    return checks;
  }

  checks.push({
    id: "load",
    status: "ok",
    title: `Estimated heat load ~${kw(load.best)}`,
    detail: `Range ${kw(load.range!.low)}–${kw(load.range!.high)}. Main method: ${load.method === "area" ? "floor area × age" : "consumption"}, because ${load.methodReason}.`,
  });

  const { area, consumption } = load;
  if (area && consumption && load.divergence != null && load.divergence > CONTRADICTION_RATIO) {
    const areaMid = (area.kw.low + area.kw.high) / 2;
    if (consumption.kw > areaMid && consumption.reliability === "good") {
      const causes: string[] = [];
      if (b.rooms && b.floor_area_m2 && b.floor_area_m2 / b.rooms < 12) {
        causes.push(`${b.rooms} rooms on ${b.floor_area_m2} m² is unusual, so the heated area may be larger than stated (e.g. a heated basement)`);
      } else {
        causes.push("the heated area may be larger than stated (heated basement or attic?)");
      }
      if (s.noAdditionalInsulation) causes.push("the envelope has no additional insulation");
      causes.push("the boiler may run with a high flow temperature or poor settings");
      checks.push({
        id: "contradiction-high",
        status: "warning",
        title: "Consumption is much higher than typical for this building",
        detail: `The bill implies ~${kw(consumption.kw)}, but a ${b.construction_year} house of ${b.floor_area_m2} m² typically needs ${kw(area.kw.low)}–${kw(area.kw.high)}. We size with the higher, measured value. Possible causes: ${causes.join("; ")}.`,
        technician: true,
      });
    } else if (consumption.reliability === "lowerBound") {
      checks.push({
        id: "contradiction-low-explained",
        status: "info",
        title: "Consumption understates the real heat demand",
        detail: `The bill implies only ~${kw(consumption.kw)}: ${consumption.reliabilityReason}. We use the floor-area method (${kw(area.kw.low)}–${kw(area.kw.high)}) instead.`,
      });
    } else {
      checks.push({
        id: "contradiction-low",
        status: "info",
        title: "Consumption is lower than typical for this building",
        detail: `The bill implies ~${kw(consumption.kw)} vs ${kw(area.kw.low)}–${kw(area.kw.high)} from the age table. Measured consumption usually wins${s.attachedHouse ? ", and an attached house loses less heat than the table assumes" : ""}.`,
      });
    }
  }

  if (load.wPerM2 != null && load.wPerM2 > INSULATION_HINT_W_PER_M2) {
    checks.push({
      id: "insulation-hint",
      status: "info",
      title: `~${Math.round(load.wPerM2)} W/m²: insulation may pay off`,
      detail: "Above ~75 W/m², better windows or insulation lower the heat pump size, the flow temperature and the running costs.",
    });
  }
  if (load.best > 30) {
    checks.push({
      id: "load-large",
      status: "warning",
      title: "Very high heat load for a single heat pump",
      detail: "Above ~30 kW you need a large unit or a cascade. Envelope improvements first are usually cheaper.",
      technician: true,
    });
  }
  return checks;
}

function distributionChecks(b: BuildingInput, flow: FlowResult, s: Signals): Check[] {
  const checks: Check[] = [];
  const hasRadiators = b.heat_distribution !== "underfloor";

  if (flow.flowClass === "underfloor") {
    checks.push({ id: "flow", status: "ok", title: "Underfloor heating: ideal for a heat pump", detail: `${flow.reason}. JAZ ${flow.jaz}.` });
  } else if (flow.flowClass === "le55") {
    const observed = !!b.radiators?.length || b.flow_temperature_c != null;
    checks.push({
      id: "flow",
      status: observed ? "ok" : "unknown",
      title: "Radiators likely work at ≤ 55 °C",
      detail: `${flow.reason}. JAZ ${flow.jaz}.${observed ? "" : " Radiator type and size are not documented yet: a photo of each radiator type (from the side) would confirm this."}`,
      technician: !observed,
    });
  } else if (flow.flowClass === "55to60") {
    checks.push({
      id: "flow",
      status: "warning",
      title: "Radiators may need 55–60 °C",
      detail: `${flow.reason}. That still works, but at JAZ ${flow.jaz} instead of 3.5, so running costs are higher. Replacing a few small radiators often fixes this.`,
      technician: true,
    });
  } else {
    checks.push({
      id: "flow",
      status: "obstacle",
      title: "Radiators need more than 60 °C",
      detail: `${flow.reason}. A heat pump would run inefficiently. This is fixable: larger radiators in the critical rooms or better insulation.`,
      technician: true,
    });
  }

  if (hasRadiators) {
    const year = b.construction_year;
    if (b.pipe_system === "single-pipe") {
      checks.push({
        id: "pipes",
        status: "warning",
        title: "Single-pipe heating system",
        detail: "The radiators are connected in series, so the last ones get cooler water. This often needs a higher flow temperature, larger end radiators or partial conversion. It can still work, after an on-site check.",
        technician: true,
      });
    } else if (b.pipe_system === "two-pipe") {
      checks.push({ id: "pipes", status: "ok", title: "Two-pipe system", detail: "Each radiator gets water at the same temperature: standard and fine." });
    } else if (year != null && year >= 1960 && year < 1980) {
      checks.push({
        id: "pipes",
        status: "warning",
        title: "Pipe system unknown, and single-pipe was common in this era",
        detail: "Single-pipe systems were common in the 1960s–70s. A technician should check, because it can require a higher flow temperature.",
        technician: true,
      });
    } else {
      checks.push({
        id: "pipes",
        status: "unknown",
        title: "Pipe system not documented",
        detail: `Single-pipe is unlikely for a house built ${year ?? "in an unknown year"}, but we can't confirm it from the data. A photo of the radiator connections can help.`,
        technician: true,
      });
    }
  }

  if (s.valvesNeedReplacement) {
    checks.push({
      id: "valves",
      status: "info",
      title: `${s.valvesNeedReplacement} radiator valves need replacing`,
      detail: "Presettable valves plus hydraulic balancing are needed so every room gets enough water at a low flow temperature. This is routine work.",
      technician: true,
    });
  }
  return checks;
}

function contextChecks(b: BuildingInput, s: Signals): Check[] {
  const checks: Check[] = [];
  if (s.otherHeatSource) {
    checks.push({
      id: "other-heat",
      status: "info",
      title: `${s.otherHeatSource[0].toUpperCase()}${s.otherHeatSource.slice(1)} in use`,
      detail: "It lowers today's bill but not the heat pump size: size the heat pump for the house without it.",
    });
  }
  if (s.solarThermal) {
    checks.push({
      id: "solar-thermal",
      status: "info",
      title: "Solar thermal system",
      detail: `It can keep supporting hot water with a heat pump. We assume it covers ~${SOLAR_THERMAL_HOT_WATER_SHARE * 100} % of the hot water.`,
    });
  }
  if (b.hot_water_via_heating) {
    checks.push({
      id: "hot-water",
      status: "info",
      title: "Hot water comes from the heating today",
      detail: "The heat pump will make hot water too and needs a storage tank of suitable size.",
      technician: true,
    });
  }
  if (s.lpg) {
    checks.push({
      id: "lpg",
      status: "info",
      title: "LPG priced like natural gas",
      detail: "The challenge fixes 11 ct/kWh for gas. Real LPG is usually more expensive, so the savings shown are on the low side.",
    });
  }
  if (b.energy_carrier === "district" || b.energy_carrier === "electric") {
    checks.push({
      id: "carrier",
      status: "unknown",
      title: "No comparison price for this energy carrier",
      detail: "We only have fixed prices for gas and oil, so today's costs can't be compared.",
    });
  }
  const missing: string[] = [];
  if (!b.annual_consumption_kwh) missing.push("annual consumption (energy bill)");
  if (!b.floor_area_m2) missing.push("heated floor area");
  if (!b.construction_year) missing.push("construction year");
  if (!b.heat_distribution) missing.push("heating type (radiators / underfloor)");
  if (b.persons_in_household == null && b.hot_water_via_heating !== false) missing.push("persons in household");
  if (missing.length) {
    checks.push({
      id: "missing",
      status: "unknown",
      title: "Missing information",
      detail: `Not known yet: ${missing.join(", ")}. This lowers our confidence, not the result.`,
    });
  }
  return checks;
}

function confidenceOf(b: BuildingInput, load: HeatLoadResult, flow: FlowResult, checks: Check[]): Assessment["confidence"] {
  let score = 0;
  if (load.area) score++;
  if (load.consumption?.reliability === "good") score++;
  if (load.area && load.consumption && (load.divergence ?? 1) <= CONTRADICTION_RATIO) score++;
  if (b.heat_distribution) score++;
  if (flow.confidence === "high") score += 2;
  else if (flow.confidence === "medium") score++;
  if (b.pipe_system && b.pipe_system !== "unknown") score++;
  if (checks.some((c) => c.id === "contradiction-high")) score--;
  return score >= 5 ? "high" : score >= 3 ? "medium" : "low";
}

function headlineOf(verdict: Verdict, checks: Check[], load: HeatLoadResult): string {
  const lower = (t: string) => t[0].toLowerCase() + t.slice(1);
  const blockers = checks.filter((c) => c.status === "obstacle").map((c) => lower(c.title));
  const warnings = checks.filter((c) => c.status === "warning").map((c) => lower(c.title));
  if (verdict === "red") return `Not ready as is: ${blockers.join("; ")}.`;
  if (verdict === "yellow") {
    if (load.best == null) return "We can't tell yet. A few more facts are needed for a first answer.";
    return `Probably suitable, but check first: ${warnings.join("; ")}.`;
  }
  return "Likely suitable for a heat pump, based on the information available.";
}

export function assess(b: BuildingInput): Assessment {
  const s = extractSignals(b);
  const heatLoad = estimateHeatLoad(b, s);
  const flow = estimateFlow(b, heatLoad);
  const hw = hotWaterKwh(b, s);
  const costs = estimateCosts(b, heatLoad, flow, hw);

  const checks = [...loadChecks(b, heatLoad, s), ...distributionChecks(b, flow, s), ...contextChecks(b, s)];

  const verdict: Verdict = checks.some((c) => c.status === "obstacle")
    ? "red"
    : checks.some((c) => c.status === "warning") || heatLoad.best == null
      ? "yellow"
      : "green";

  const assumptions: Assumption[] = [
    { label: "Boiler efficiency", value: `${BOILER_EFFICIENCY}`, source: "challenge rules of thumb" },
    { label: "Full-load hours", value: `${FULL_LOAD_HOURS} h/yr`, source: "challenge rules of thumb" },
    {
      label: "Hot water",
      value: `${HOT_WATER_KWH_PER_PERSON} kWh/person/yr × ${b.persons_in_household ?? `${DEFAULT_PERSONS} (assumed)`}${s.solarThermal ? `, −${SOLAR_THERMAL_HOT_WATER_SHARE * 100} % for solar thermal` : ""} = ${Math.round(hw)} kWh`,
      source: s.solarThermal || b.persons_in_household == null ? "challenge rules of thumb + our assumption" : "challenge rules of thumb",
    },
    { label: "Heat pump efficiency (JAZ)", value: `${flow.jaz} (${flow.reason})`, source: "challenge fixed values" },
    { label: "Heat pump electricity", value: `${PRICE_HP_ELECTRICITY_EUR_PER_KWH * 100} ct/kWh`, source: "challenge fixed prices" },
    { label: "Radiator output at 55 °C", value: `${RADIATOR_OUTPUT_FACTOR_55C * 100} % of rated output`, source: "challenge rules of thumb" },
  ];
  if (costs?.fuelPriceLabel) assumptions.push({ label: "Fuel price today", value: costs.fuelPriceLabel, source: "challenge fixed prices" });
  if (heatLoad.area) {
    assumptions.push({
      label: "Typical heat load for this building",
      value: `${heatLoad.area.wPerM2.low}–${heatLoad.area.wPerM2.high} W/m² (${heatLoad.area.band}, ${heatLoad.area.bandReason})`,
      source: "challenge rules of thumb",
    });
  }

  const technicianChecklist = [...ALWAYS_TECHNICIAN, ...checks.filter((c) => c.technician).map((c) => c.title)];

  return {
    verdict,
    headline: headlineOf(verdict, checks, heatLoad),
    confidence: confidenceOf(b, heatLoad, flow, checks),
    heatLoad,
    flow,
    costs,
    checks,
    assumptions,
    technicianChecklist,
  };
}
