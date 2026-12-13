import {
  BOILER_DUE_YEARS,
  CONSUMPTION_UNCERTAINTY,
  CONTRADICTION_RATIO,
  DEFAULT_PERSONS,
  EFFICIENT_FLOW_C,
  FULL_LOAD_HOURS,
  HOT_WATER_KWH_PER_PERSON,
  IMPLAUSIBLY_LOW_W_PER_M2,
  INSULATION_GATE_YEAR,
  INSULATION_HINT_W_PER_M2,
  KFW_458,
  LARGE_LOAD_KW,
  MIN_M2_PER_ROOM,
  MODERN_BUILD_YEAR,
  MODERN_U_VALUE,
  PRICE_HP_ELECTRICITY_EUR_PER_KWH,
  RADIATOR_OUTPUT_FACTOR_55C,
  RADIATOR_OUTPUT_FACTOR_60C,
  RADIATOR_W_PER_M2_FACE,
  RADIATORS_HOT_W_PER_M2,
  RADIATORS_OK_W_PER_M2,
  SOLAR_THERMAL_HOT_WATER_SHARE,
  USEFUL_HEAT_FACTOR,
} from "./constants";
import { estimateCosts } from "./costs";
import { estimateFlow, radiatorInventory } from "./flow";
import { estimateHeatLoad, hotWaterKwh } from "./heatLoad";
import { estimateInvestment } from "./investment";
import { extractSignals, type Signals } from "./signals";
import type {
  Assessment,
  AssumedInputs,
  Assumption,
  BuildingInput,
  Check,
  CheckStatus,
  FlowClass,
  FlowResult,
  HeatLoadResult,
  Verdict,
} from "./types";

const CURRENT_YEAR = new Date().getFullYear();
/** Plausible ranges; values outside are dropped and reported instead of computed with. */
const VALID: { [K in keyof BuildingInput]?: [number, number, string] } = {
  construction_year: [1800, CURRENT_YEAR + 1, "construction year"],
  floor_area_m2: [20, 2000, "floor area"],
  annual_consumption_kwh: [100, 500_000, "annual consumption"],
  persons_in_household: [1, 20, "persons"],
  flow_temperature_c: [25, 90, "flow temperature"],
  rooms: [1, 100, "rooms"],
  boiler_age_years: [0, 80, "boiler age"],
};

function sanitize(raw: BuildingInput): { b: BuildingInput; ignored: string[] } {
  const b = { ...raw };
  const ignored: string[] = [];
  for (const [key, [min, max, label]] of Object.entries(VALID) as [keyof BuildingInput, [number, number, string]][]) {
    const v = b[key];
    if (v == null) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) {
      ignored.push(`${label} ${String(v)}`);
      (b as Record<string, unknown>)[key] = null;
    }
  }
  b.radiators = b.radiators?.filter((r) => r.count > 0 && r.heightMm > 0 && r.lengthMm > 0);
  return { b, ignored };
}

const ALWAYS_TECHNICIAN = [
  "Exact room-by-room heat load (DIN EN 12831)",
  "Electrical capacity of the house connection and meter cabinet",
  "Where the outdoor unit can go (distance, noise to neighbours, foundation)",
  "Space for the indoor unit and a buffer or hot-water tank",
];

const kw = (v: number) => `${v.toFixed(1)} kW`;

// Homeowner actions. Each must be something a homeowner can do without a technician.
const ACTION = {
  enterLoadData: "Upload your last annual energy bill or type in the yearly consumption, and add the floor area and construction year.",
  checkArea: "Check whether the floor area includes every heated room (basement, attic, extension) and correct it if not. Tell the technician about any other large heat users.",
  envelopeFirst: "Ask an energy advisor which insulation measures would lower the heat load before sizing the heat pump.",
  heatingType: "Choose radiators, underfloor heating or both under Heating.",
  flowTest: `Try the ${EFFICIENT_FLOW_C} °C test this winter: set your boiler's flow temperature (or heating curve) to ${EFFICIENT_FLOW_C} °C for a few cold days. If every room stays warm, your radiators most likely suit a heat pump. Note the rooms that don't, so the technician knows which radiators to replace.`,
  confirmLe55: `Photograph each radiator type from the side, or try the ${EFFICIENT_FLOW_C} °C test: set your boiler's flow temperature to ${EFFICIENT_FLOW_C} °C for a few cold days and see if every room stays warm.`,
  coldRooms: `Note which rooms get warm last. Larger radiators there are usually the cheapest way to get down to ${EFFICIENT_FLOW_C} °C.`,
  moreRadiatorPhotos: "Photograph the remaining radiator types and enter the total number of radiators under Radiators.",
  pipePhotos: "Photograph the pipes between two radiators and in the boiler room, so the technician can plan ahead.",
  identifyPipes: "Photograph the pipe between two radiators. One pipe running from radiator to radiator points to a single-pipe system.",
  fillMissing: "Add the missing values in the form. Each one makes the result more reliable.",
  fixIgnored: "Correct these values in the form.",
  newDistribution: "Ask an installer what radiators or underfloor heating would cost in your home. That decides whether a heat pump is worth it.",
  findOutdoorSpot: "Walk around the house once more: a side wall, a flat roof, the carport or the front garden can work. Photograph the best option.",
  photoOutdoorSpot: "Photograph the side of the house or the garden where the outdoor unit could go.",
  measureNeighbours: "Roughly measure how far the spot is from the neighbour's nearest window and from the property line.",
} as const;

function outdoorChecks(b: BuildingInput): Check[] {
  const checks: Check[] = [];
  if (b.outdoor_space === "no") {
    checks.push({
      id: "outdoor-space",
      status: "obstacle",
      title: "No spot for the outdoor unit",
      detail:
        "An air-source heat pump needs about 1 × 1 m outside with free space around it. This is the most common deal-breaker. A technician can check alternatives such as a flat roof, a wall bracket or a ground-source heat pump.",
      technician: true,
      action: ACTION.findOutdoorSpot,
    });
  } else if (b.outdoor_space === "unsure") {
    checks.push({
      id: "outdoor-space",
      status: "unknown",
      title: "Spot for the outdoor unit not confirmed yet",
      detail: "It needs about 1 × 1 m outside with free space around it. Worth checking early, because it is the most common deal-breaker.",
      technician: true,
      action: ACTION.photoOutdoorSpot,
    });
  } else if (b.outdoor_space === "yes") {
    checks.push({
      id: "outdoor-space",
      status: "ok",
      title: "There is a spot for the outdoor unit",
      detail: "A technician still checks the exact place, the noise towards the neighbours and the foundation.",
    });
  }
  if (b.outdoor_space !== "no" && b.outdoor_near_neighbours) {
    checks.push({
      id: "outdoor-neighbours",
      status: "warning",
      title: "Outdoor unit close to the neighbours",
      detail: "Noise limits apply at the neighbour's windows, so the exact spot, a quiet model or a noise calculation matter. Usually solvable, but it needs checking before ordering.",
      technician: true,
      action: ACTION.measureNeighbours,
    });
  }
  return checks;
}

/** The questionnaire's insulation gate: an old house that was never insulated likely needs insulating first. */
function envelopeChecks(b: BuildingInput, s: Signals): Check[] {
  const checks: Check[] = [];
  const year = b.construction_year;
  if (year != null && year < INSULATION_GATE_YEAR && b.renovation_status === "unrenovated" && !s.goodEnvelopeFromUValues) {
    checks.push({
      id: "insulation-gate",
      status: "warning",
      title: `Built before ${INSULATION_GATE_YEAR} and never insulated`,
      detail:
        "Without any insulation (windows, roof or walls), radiators usually need hot water and the heat pump gets large. Some insulation first often makes it smaller and cheaper to run.",
      technician: true,
      action: ACTION.envelopeFirst,
    });
  }
  if (b.all_rooms_heated === false && !b.floor_area_heated_only) {
    checks.push({
      id: "unheated-rooms",
      status: "info",
      title: "Some rooms aren't heated",
      detail: "Only heated rooms count towards the floor area. If your number includes an unheated basement or attic, the heat pump comes out too large.",
      action: ACTION.checkArea,
    });
  }
  return checks;
}

function loadChecks(b: BuildingInput, load: HeatLoadResult, s: Signals): Check[] {
  const checks: Check[] = [];
  if (load.best == null) {
    checks.push({
      id: "load-unknown",
      status: "unknown",
      title: "Heat load can't be estimated yet",
      detail: "Add the floor area and construction year, or the annual consumption from your energy bill.",
      action: ACTION.enterLoadData,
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
    if (consumption.kw > areaMid) {
      const causes: string[] = [];
      if (b.rooms && b.floor_area_m2 && b.floor_area_m2 / b.rooms < MIN_M2_PER_ROOM) {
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
        detail: `The bill implies ~${kw(consumption.kw)}, but a ${b.construction_year} house of ${b.floor_area_m2} m² typically needs ${kw(area.kw.low)}–${kw(area.kw.high)}. We size with the higher value. Possible causes: ${causes.join("; ")}.`,
        technician: true,
        action: ACTION.checkArea,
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
  if (load.best > LARGE_LOAD_KW) {
    checks.push({
      id: "load-large",
      status: "warning",
      title: "Very high heat load for a single heat pump",
      detail: `Above ~${LARGE_LOAD_KW} kW you need a large unit or a cascade. Envelope improvements first are usually cheaper.`,
      technician: true,
      action: ACTION.envelopeFirst,
    });
  }
  return checks;
}

function distributionChecks(b: BuildingInput, flow: FlowResult, s: Signals): Check[] {
  const checks: Check[] = [];
  const hasRadiators = b.heat_distribution !== "underfloor";
  const inv = radiatorInventory(b, s);
  if (!b.heat_distribution) {
    checks.push({
      id: "flow",
      status: "unknown",
      title: "Heating type unknown",
      detail: "Radiators, underfloor heating or both? That decides the flow temperature, so we can't give a first answer without it.",
      action: ACTION.heatingType,
    });
    return checks;
  }
  if (b.heat_distribution === "none") {
    checks.push({
      id: "flow",
      status: "obstacle",
      title: "No water-based heating system",
      detail:
        "Stoves or night storage heaters can't simply be swapped for a heat pump: radiators or underfloor heating would have to be installed first. That makes it a much bigger project, so it needs its own planning.",
      technician: true,
      action: ACTION.newDistribution,
    });
    return checks;
  }

  if (flow.flowClass === "underfloor") {
    checks.push({ id: "flow", status: "ok", title: "Underfloor heating: ideal for a heat pump", detail: `${flow.reason}. JAZ ${flow.jaz}.` });
  } else if (flow.flowClass === "le55") {
    const observed = inv.complete || b.flow_temperature_c != null;
    checks.push({
      id: "flow",
      status: observed ? "ok" : "unknown",
      title: "Radiators likely work at ≤ 55 °C",
      detail: `${flow.reason}. JAZ ${flow.jaz}.${observed ? "" : " Radiator type and size are not documented yet: a photo of each radiator type (from the side) would confirm this."}`,
      technician: !observed,
      action: observed ? undefined : ACTION.confirmLe55,
    });
  } else if (flow.flowClass === "55to60") {
    const observed = inv.complete || b.flow_temperature_c != null;
    checks.push({
      id: "flow",
      status: "warning",
      title: "Radiators may need 55–60 °C",
      detail: `${flow.reason}. That still works, but at JAZ ${flow.jaz} instead of 3.5, so running costs are higher. Replacing a few small radiators often fixes this.`,
      technician: true,
      action: observed ? ACTION.coldRooms : ACTION.flowTest,
    });
  } else {
    checks.push({
      id: "flow",
      status: "obstacle",
      title: "Radiators need more than 60 °C",
      detail: `${flow.reason}. A heat pump would run inefficiently, and the hackathon challenge gave no efficiency value for it, so we show no running costs. This is fixable: larger radiators in the critical rooms or better insulation.`,
      technician: true,
      action: ACTION.coldRooms,
    });
  }

  if (inv.count > 0 && !inv.complete) {
    checks.push({
      id: "radiators-partial",
      status: "info",
      title: `${inv.count} of ${inv.total ?? "?"} radiators documented by photo`,
      detail: `Photos are used for the radiator check once every radiator is covered${inv.total == null ? " and the total number is entered under Radiators (e.g. \"12 radiators\")" : ""}. Until then the estimate uses the heat load per m².`,
      action: ACTION.moreRadiatorPhotos,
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
        action: ACTION.pipePhotos,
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
        action: ACTION.identifyPipes,
      });
    } else {
      checks.push({
        id: "pipes",
        status: "unknown",
        title: "Pipe system not documented",
        detail: `Single-pipe is unlikely for a house built ${year ?? "in an unknown year"}, but we can't confirm it from the data. A photo of the radiator connections can help.`,
        technician: true,
        action: ACTION.identifyPipes,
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

function contextChecks(b: BuildingInput, s: Signals, ignored: string[]): Check[] {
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
  if (b.hot_water_via_heating !== false) {
    checks.push({
      id: "hot-water",
      status: "info",
      title: b.hot_water_via_heating ? "Hot water comes from the heating today" : "Hot water probably comes from the heating today",
      detail: "The heat pump will make hot water too and needs a storage tank of suitable size.",
      technician: true,
    });
  }
  if (s.lpg) {
    checks.push({
      id: "lpg",
      status: "info",
      title: "LPG priced like natural gas",
      detail: "The hackathon challenge fixed 11 ct/kWh for gas. Real LPG is usually more expensive, so the savings shown are on the low side.",
    });
  }
  if (b.boiler_age_years != null && b.boiler_age_years >= BOILER_DUE_YEARS) {
    checks.push({
      id: "boiler-age",
      status: "info",
      title: `Your boiler is ${b.boiler_age_years} years old`,
      detail: "Boilers usually last 20 to 25 years, so yours is due for replacement soon anyway: a good moment to compare a heat pump with a new boiler.",
    });
  }
  if (b.solar_pv === "yes" || b.solar_pv === "planned") {
    checks.push({
      id: "pv",
      status: "info",
      title: b.solar_pv === "yes" ? "Solar panels can power part of the heat pump" : "Planned solar panels can power part of the heat pump",
      detail:
        "Mostly in spring and autumn: in winter, when the heat pump works hardest, there is little sun. We don't count it in the running costs, so yours may come out lower than shown.",
    });
  }
  if (b.energy_carrier === "district") {
    checks.push({
      id: "district",
      status: "info",
      title: "District heating: you may have to stay connected",
      detail: "Some towns require homes to stay connected to the district-heating network. Your supply contract or the town hall can tell you.",
      technician: true,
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
  if (b.annual_consumption_kwh && !b.energy_carrier) missing.push("energy carrier (we assumed gas or oil)");
  if (!b.floor_area_m2) missing.push("heated floor area");
  if (!b.construction_year) missing.push("construction year");
  const renovationMatters = b.construction_year == null || b.construction_year < MODERN_BUILD_YEAR;
  if (b.renovation_status == null && renovationMatters && !s.goodEnvelopeFromUValues) missing.push("renovation status");
  if (!b.heat_distribution) missing.push("heating type (radiators / underfloor)");
  if (b.hot_water_via_heating == null) missing.push("whether hot water comes from the heating (assumed yes)");
  if (b.persons_in_household == null && b.hot_water_via_heating !== false) missing.push("persons in household");
  if (b.outdoor_space == null) missing.push("a spot for the outdoor unit");
  if (missing.length) {
    checks.push({
      id: "missing",
      status: "unknown",
      title: "Missing information",
      detail: `Not known yet: ${missing.join(", ")}. This lowers our confidence, not the result.`,
      action: ACTION.fillMissing,
    });
  }
  if (ignored.length) {
    checks.push({
      id: "ignored",
      status: "unknown",
      title: "Some values look wrong and were ignored",
      detail: `Please check: ${ignored.join(", ")}.`,
      action: ACTION.fixIgnored,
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

function headlineOf(b: BuildingInput, verdict: Verdict, checks: Check[], load: HeatLoadResult): string {
  const lower = (t: string) => t[0].toLowerCase() + t.slice(1);
  const blockers = checks.filter((c) => c.status === "obstacle").map((c) => lower(c.title));
  const warnings = checks.filter((c) => c.status === "warning").map((c) => lower(c.title));
  if (verdict === "red") return `Not ready as is: ${blockers.join("; ")}.`;
  if (verdict === "yellow") {
    if (load.best == null || !b.heat_distribution) return "We can't tell yet. A few more facts are needed for a first answer.";
    return `Probably suitable, but check first: ${warnings.join("; ")}.`;
  }
  return "Likely suitable for a heat pump, based on the information available.";
}

const STEP_ORDER: CheckStatus[] = ["obstacle", "warning", "unknown", "info", "ok"];

function nextStepsOf(checks: Check[]): string[] {
  const steps = [...checks]
    .sort((x, y) => STEP_ORDER.indexOf(x.status) - STEP_ORDER.indexOf(y.status))
    .flatMap((c) => (c.action ? [c.action] : []));
  return [...new Set(steps)];
}

const FLOW_LABEL: Record<FlowClass, string> = {
  underfloor: "~35 °C",
  le55: `≤ ${EFFICIENT_FLOW_C} °C`,
  "55to60": "55–60 °C",
  gt60: "> 60 °C",
  none: "no water system",
};

/** Empty fields the engine filled in itself, so the UI can show them as assumed instead of known. */
function assumedInputsOf(b: BuildingInput, flow: FlowResult): AssumedInputs {
  const out: AssumedInputs = {};
  if (b.hot_water_via_heating == null) out.hot_water_via_heating = { value: "yes", kind: "assumed" };
  if (b.persons_in_household == null && b.hot_water_via_heating !== false) {
    out.persons_in_household = { value: `${DEFAULT_PERSONS}`, kind: "assumed" };
  }
  if (b.energy_carrier == null && b.annual_consumption_kwh) out.energy_carrier = { value: "gas or oil boiler", kind: "assumed" };
  if (b.flow_temperature_c == null && b.heat_distribution && b.heat_distribution !== "none") {
    out.flow_temperature_c = { value: FLOW_LABEL[flow.flowClass], kind: "estimated" };
  }
  return out;
}

export function assess(raw: BuildingInput): Assessment {
  const { b, ignored } = sanitize(raw);
  const s = extractSignals(b);
  const heatLoad = estimateHeatLoad(b, s);
  const flow = estimateFlow(b, heatLoad, s);
  const hw = hotWaterKwh(b, s);
  const usefulHeatFactor = USEFUL_HEAT_FACTOR[b.energy_carrier ?? "gas"];
  const costs = estimateCosts(b, heatLoad, flow, hw, usefulHeatFactor);
  const investment = estimateInvestment(b, heatLoad, flow, costs, b.pipe_system === "single-pipe");

  const checks = [
    ...loadChecks(b, heatLoad, s),
    ...envelopeChecks(b, s),
    ...distributionChecks(b, flow, s),
    ...outdoorChecks(b),
    ...contextChecks(b, s, ignored),
  ];

  const verdict: Verdict = checks.some((c) => c.status === "obstacle")
    ? "red"
    : checks.some((c) => c.status === "warning") || heatLoad.best == null || !b.heat_distribution
      ? "yellow"
      : "green";

  const assumptions: Assumption[] = [
    {
      label: "Useful heat per kWh of fuel",
      value: `${usefulHeatFactor}`,
      source: usefulHeatFactor === 1 ? "our assumption (no boiler losses for district/electric)" : "hackathon challenge, rules of thumb (old boiler)",
    },
    { label: "Full-load hours", value: `${FULL_LOAD_HOURS} h/yr`, source: "hackathon challenge, rules of thumb" },
    {
      label: "Hot water",
      value: `${HOT_WATER_KWH_PER_PERSON} kWh/person/yr × ${b.persons_in_household ?? `${DEFAULT_PERSONS} (assumed)`}${s.solarThermal ? `, −${SOLAR_THERMAL_HOT_WATER_SHARE * 100} % for solar thermal` : ""} = ${Math.round(hw)} kWh`,
      source: s.solarThermal || b.persons_in_household == null ? "hackathon challenge, rules of thumb + our assumption" : "hackathon challenge, rules of thumb",
    },
    {
      label: "Heat pump efficiency (JAZ)",
      value: flow.jaz != null ? `${flow.jaz} (${flow.reason})` : `none above 60 °C (${flow.reason})`,
      source: "hackathon challenge, fixed values",
    },
    { label: "Heat pump electricity", value: `${PRICE_HP_ELECTRICITY_EUR_PER_KWH * 100} ct/kWh`, source: "hackathon challenge, fixed prices" },
    { label: "Radiator output at 55 °C", value: `${RADIATOR_OUTPUT_FACTOR_55C * 100} % of rated output`, source: "hackathon challenge, rules of thumb" },
    {
      label: "Radiators without photos",
      value: `≤ ${RADIATORS_OK_W_PER_M2} W/m² → ≤ 55 °C likely; up to ${RADIATORS_HOT_W_PER_M2} W/m² → 55–60 °C; above → upgrades likely`,
      source: "our assumption",
    },
    {
      label: "Radiator output",
      value: `rated ${Object.entries(RADIATOR_W_PER_M2_FACE).map(([t, w]) => `type ${t} ≈ ${w}`).join(", ")} W per m² of front at 75 °C; ${RADIATOR_OUTPUT_FACTOR_60C * 100} % of it at 60 °C`,
      source: "our assumption (typical manufacturer tables)",
    },
    {
      label: "Consumption too low to trust",
      value: `below ${IMPLAUSIBLY_LOW_W_PER_M2} W/m², or with another heat source, consumption only counts as a lower bound`,
      source: "our assumption",
    },
    {
      label: "Modern envelope from U-values",
      value: `wall ≤ ${MODERN_U_VALUE.wall} and windows ≤ ${MODERN_U_VALUE.windows} W/(m²K) → 40–60 W/m² band; fewer than ${MIN_M2_PER_ROOM} m² per room hints at unlisted heated area`,
      source: "our assumption",
    },
    {
      label: "Contradiction between the two methods",
      value: `flagged above a factor of ${CONTRADICTION_RATIO}; consumption estimate shown ±${CONSUMPTION_UNCERTAINTY * 100} %`,
      source: "our assumption",
    },
  ];
  if (investment) {
    assumptions.push(
      {
        label: "Upfront costs",
        value: "German market prices incl. VAT, per item as a range; real offers 2025/26 ranged 21,099–54,168 €",
        source: "Verbraucherzentrale Rheinland-Pfalz, ADAC, consumer guides (Oct 2026) + our assumptions",
      },
      {
        label: "Subsidy",
        value: `KfW 458: ${KFW_458.baseRate * 100} % base, +${KFW_458.climateSpeedBonus * 100} % climate speed bonus, income bonus; at most ${KFW_458.maxRate * 100} % (${KFW_458.maxRateLowIncome * 100} % for low incomes) of up to ${KFW_458.eligibleCostCapEur.toLocaleString("en")} € (until ${KFW_458.capValidUntil})`,
        source: "kfw.de, rules from 21 Jul 2026",
      },
    );
  }
  if (costs?.fuelPriceLabel) assumptions.push({ label: "Fuel price today", value: costs.fuelPriceLabel, source: "hackathon challenge, fixed prices" });
  if (checks.some((c) => c.id === "insulation-gate")) {
    assumptions.push({
      label: "Insulation gate",
      value: `built before ${INSULATION_GATE_YEAR} and not renovated → insulating first is likely worth it`,
      source: "hackathon challenge, rules of thumb (120–180 W/m² row) + our screening questionnaire",
    });
  }
  if (b.boiler_age_years != null) {
    assumptions.push({ label: "Boiler due for replacement", value: `from about ${BOILER_DUE_YEARS} years`, source: "our assumption (typical boiler lifetime 20–25 years)" });
  }
  if (heatLoad.area) {
    assumptions.push({
      label: "Typical heat load for this building",
      value: `${heatLoad.area.wPerM2.low}–${heatLoad.area.wPerM2.high} W/m² (${heatLoad.area.band}, ${heatLoad.area.bandReason})`,
      source: "hackathon challenge, rules of thumb",
    });
  }

  const technicianChecklist = [...ALWAYS_TECHNICIAN, ...checks.filter((c) => c.technician).map((c) => c.title)];

  return {
    verdict,
    headline: headlineOf(b, verdict, checks, heatLoad),
    confidence: confidenceOf(b, heatLoad, flow, checks),
    heatLoad,
    flow,
    costs,
    investment,
    checks,
    assumptions,
    technicianChecklist,
    nextSteps: nextStepsOf(checks),
    assumedInputs: assumedInputsOf(b, flow),
  };
}
