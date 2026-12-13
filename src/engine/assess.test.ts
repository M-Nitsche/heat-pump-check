import { describe, expect, it } from "vitest";
import { EXAMPLE_HOMES, toInput } from "../exampleHomes";
import { assess } from "./assess";
import { PRICE_HP_ELECTRICITY_EUR_PER_KWH } from "./constants";
import type { BuildingInput, Verdict } from "./types";

// Made-up homes, so there is no measured heat load to compare with. These tests pin what the
// rules say about each kind of home.
describe("example homes", () => {
  const expected: Record<string, Verdict> = { bungalow: "green", terrace: "yellow", farmhouse: "red", lpg: "yellow", gaps: "yellow" };
  for (const h of EXAMPLE_HOMES) {
    it(`${h.building_id} is ${expected[h.building_id]}`, () => {
      expect(assess(toInput(h)).verdict).toBe(expected[h.building_id]);
    });
    it(`${h.building_id}: the best estimate lies inside the range`, () => {
      const { best, range } = assess(toInput(h)).heatLoad;
      expect(best!).toBeGreaterThanOrEqual(range!.low);
      expect(best!).toBeLessThanOrEqual(range!.high);
    });
  }
  it("a home with few facts gets a wide range and low confidence", () => {
    const a = assess(toInput(EXAMPLE_HOMES.find((h) => h.building_id === "gaps")!));
    expect(a.heatLoad.method).toBe("area");
    expect(a.confidence).toBe("low");
  });
});

const base: BuildingInput = {
  construction_year: 1995,
  floor_area_m2: 150,
  renovation_status: null,
  heat_distribution: "radiators",
  annual_consumption_kwh: 20000,
  energy_carrier: "gas",
  pipe_system: "two-pipe",
  flow_temperature_c: null,
  persons_in_household: 3,
  hot_water_via_heating: true,
};

describe("uncertainty handling", () => {
  it("missing data lowers confidence but never makes a building red", () => {
    const a = assess({ ...base, annual_consumption_kwh: null, floor_area_m2: null, construction_year: null, pipe_system: null });
    expect(a.verdict).toBe("yellow");
    expect(a.confidence).toBe("low");
    expect(a.heatLoad.best).toBeNull();
  });
  it("a measured flow temperature above 60 °C is an obstacle", () => {
    expect(assess({ ...base, flow_temperature_c: 70 }).verdict).toBe("red");
  });
  it("underfloor heating in a modern house is green", () => {
    expect(assess({ ...base, construction_year: 2010, heat_distribution: "underfloor", annual_consumption_kwh: 12000 }).verdict).toBe("green");
  });
  it("uses photo-derived radiator sizes for the 55 °C check", () => {
    const a = assess({
      ...base,
      radiator_info: "10 radiators",
      radiators: [{ type: "22", heightMm: 600, lengthMm: 1400, count: 10 }],
    });
    expect(a.flow.flowClass).toBe("le55");
  });
  it("always lists the three technician checks", () => {
    expect(assess(base).technicianChecklist.slice(0, 3)).toHaveLength(3);
  });
});

describe("review regressions", () => {
  it("a photo of some radiators never turns the result red", () => {
    const a = assess({
      ...base,
      radiator_info: "12 radiators",
      radiators: [{ type: "11", heightMm: 300, lengthMm: 400, count: 1 }],
    });
    expect(a.verdict).not.toBe("red");
    expect(a.checks.some((c) => c.id === "radiators-partial")).toBe(true);
  });
  it("hot water larger than the bill is not read as a 0 kW house", () => {
    const a = assess({ ...base, floor_area_m2: null, heat_distribution: "underfloor", annual_consumption_kwh: 2000, persons_in_household: 4 });
    expect(a.heatLoad.best).toBeNull();
    expect(a.verdict).toBe("yellow");
  });
  it("keeps low ≤ best ≤ high when a lower-bound consumption exceeds the age table", () => {
    const a = assess({ ...base, construction_year: 2010, annual_consumption_kwh: 60000, building_notes: "Wood stove used all winter." });
    const { low, high } = a.heatLoad.range!;
    expect(low).toBeLessThanOrEqual(a.heatLoad.best!);
    expect(a.heatLoad.best!).toBeLessThanOrEqual(high);
  });
  it("reads 'no wood stove' as no wood stove", () => {
    const a = assess({ ...base, building_notes: "No wood stove, no solar thermal." });
    expect(a.checks.some((c) => c.id === "other-heat" || c.id === "solar-thermal")).toBe(false);
  });
  it("ignores impossible values instead of computing with them", () => {
    const a = assess({ ...base, floor_area_m2: -150, annual_consumption_kwh: -5 });
    expect(a.checks.some((c) => c.id === "ignored")).toBe(true);
    expect(a.costs?.todayEur ?? 0).toBeGreaterThanOrEqual(0);
  });
  it("shows no running costs above 60 °C, where the challenge gives no JAZ", () => {
    expect(assess({ ...base, flow_temperature_c: 70 }).costs).toBeNull();
  });
  it("treats unknown hot water as yes but lists it as missing", () => {
    const a = assess({ ...base, hot_water_via_heating: null });
    expect(a.checks.find((c) => c.id === "missing")?.detail).toContain("hot water");
  });
});

describe("next steps and assumed inputs", () => {
  for (const b of EXAMPLE_HOMES) {
    it(`${b.building_id}: every warning or obstacle tells the homeowner what to do`, () => {
      for (const c of assess(b).checks.filter((c) => c.status === "warning" || c.status === "obstacle")) {
        expect(c.action, c.id).toBeTruthy();
      }
    });
  }
  it("puts warnings before unknowns", () => {
    const a = assess({ ...base, pipe_system: "single-pipe", persons_in_household: null });
    const pipes = a.nextSteps.indexOf(a.checks.find((c) => c.id === "pipes")!.action!);
    const missing = a.nextSteps.indexOf(a.checks.find((c) => c.id === "missing")!.action!);
    expect(pipes).toBeGreaterThanOrEqual(0);
    expect(pipes).toBeLessThan(missing);
  });
  it("suggests the 55 °C test only when the flow temperature isn't known", () => {
    const flowAction = (b: BuildingInput) => assess(b).checks.find((c) => c.id === "flow")?.action ?? "";
    expect(flowAction({ ...base, pipe_system: "single-pipe" })).toContain("55 °C test");
    expect(flowAction({ ...base, flow_temperature_c: 58 })).not.toContain("55 °C test");
  });
  it("marks defaults the engine filled in as assumed", () => {
    const a = assess({ ...base, persons_in_household: null, hot_water_via_heating: null });
    expect(a.assumedInputs.persons_in_household).toEqual({ value: "2", kind: "assumed" });
    expect(a.assumedInputs.hot_water_via_heating?.kind).toBe("assumed");
    expect(a.assumedInputs.flow_temperature_c?.kind).toBe("estimated");
  });
  it("doesn't mark entered values as assumed", () => {
    expect(assess({ ...base, flow_temperature_c: 50 }).assumedInputs).toEqual({});
  });
});

describe("cost steps shown in the explanation", () => {
  for (const b of EXAMPLE_HOMES.filter((h) => assess(h).costs)) {
    it(`${b.building_id}: the steps add up to the costs shown`, () => {
      const c = assess(b).costs!;
      expect(c.heatPumpElectricityKwh * PRICE_HP_ELECTRICITY_EUR_PER_KWH).toBeCloseTo(c.heatPumpEur, 6);
      if (c.todayEur != null) expect(c.fuelKwh * c.fuelPriceEurPerKwh!).toBeCloseTo(c.todayEur, 6);
      expect(c.fuelFromBill).toBe(b.annual_consumption_kwh != null);
    });
  }
  it("without a bill, fuel is estimated from the heat load", () => {
    expect(assess({ ...base, annual_consumption_kwh: null }).costs?.fuelFromBill).toBe(false);
  });
});

describe("screening questionnaire gates", () => {
  const modern: BuildingInput = { ...base, construction_year: 2010, heat_distribution: "underfloor", annual_consumption_kwh: 12000 };
  it("no water-based heating is an obstacle and shows no running costs", () => {
    const a = assess({ ...base, heat_distribution: "none" });
    expect(a.verdict).toBe("red");
    expect(a.checks.find((c) => c.id === "flow")?.status).toBe("obstacle");
    expect(a.costs).toBeNull();
  });
  it("no spot for the outdoor unit is an obstacle", () => {
    const a = assess({ ...modern, outdoor_space: "no" });
    expect(a.verdict).toBe("red");
    expect(a.checks.find((c) => c.id === "outdoor-space")?.status).toBe("obstacle");
  });
  it("'not sure' about the outdoor spot never changes the colour", () => {
    expect(assess({ ...modern, outdoor_space: "unsure" }).verdict).toBe("green");
    expect(assess({ ...modern, outdoor_space: "yes" }).verdict).toBe("green");
    expect(assess({ ...modern, outdoor_space: null }).checks.find((c) => c.id === "missing")?.detail).toContain("outdoor unit");
  });
  it("a spot close to the neighbours needs a check first", () => {
    const a = assess({ ...modern, outdoor_space: "yes", outdoor_near_neighbours: true });
    expect(a.verdict).toBe("yellow");
    expect(a.checks.find((c) => c.id === "outdoor-neighbours")?.technician).toBe(true);
  });
  it("an unrenovated house from before 1979 hits the insulation gate, a partially renovated one doesn't", () => {
    const old: BuildingInput = { ...base, construction_year: 1965, flow_temperature_c: 50 };
    expect(assess({ ...old, renovation_status: "unrenovated" }).checks.find((c) => c.id === "insulation-gate")?.status).toBe("warning");
    expect(assess({ ...old, renovation_status: "partially" }).checks.some((c) => c.id === "insulation-gate")).toBe(false);
    expect(assess({ ...old, renovation_status: null }).checks.some((c) => c.id === "insulation-gate")).toBe(false);
  });
  it("a wood stove answered in the questionnaire makes the bill a lower bound, like one in the notes", () => {
    const a = assess({ ...base, other_heat_sources: ["wood_stove"] });
    expect(a.heatLoad.consumption?.reliability).toBe("lowerBound");
    expect(assess({ ...base, other_heat_sources: [] }).heatLoad.consumption?.reliability).toBe("good");
  });
  it("an old boiler is context, not a verdict change", () => {
    const a = assess({ ...modern, boiler_age_years: 24 });
    expect(a.verdict).toBe("green");
    expect(a.checks.find((c) => c.id === "boiler-age")?.status).toBe("info");
  });
  it("asks to check the floor area when some rooms aren't heated, until it's confirmed", () => {
    expect(assess({ ...base, all_rooms_heated: false }).checks.some((c) => c.id === "unheated-rooms")).toBe(true);
    expect(assess({ ...base, all_rooms_heated: false, floor_area_heated_only: true }).checks.some((c) => c.id === "unheated-rooms")).toBe(false);
  });
  it("every new warning or obstacle tells the homeowner what to do", () => {
    const cases: BuildingInput[] = [
      { ...base, heat_distribution: "none" },
      { ...modern, outdoor_space: "no" },
      { ...modern, outdoor_space: "yes", outdoor_near_neighbours: true },
      { ...base, construction_year: 1965, renovation_status: "unrenovated" },
    ];
    for (const b of cases) {
      for (const c of assess(b).checks.filter((c) => c.status === "warning" || c.status === "obstacle")) expect(c.action, c.id).toBeTruthy();
    }
  });
});

describe("re-review regressions", () => {
  it("unknown heating type can't be green", () => {
    const a = assess({ ...base, construction_year: 2010, annual_consumption_kwh: 12000, heat_distribution: null });
    expect(a.verdict).toBe("yellow");
    expect(a.checks.find((c) => c.id === "flow")?.status).toBe("unknown");
  });
  it("lists a missing energy carrier when consumption is given", () => {
    const a = assess({ ...base, energy_carrier: null });
    expect(a.checks.find((c) => c.id === "missing")?.detail).toContain("energy carrier");
  });
});

describe("answers from the later questions", () => {
  it("district heating adds a technician item but never a warning", () => {
    const c = assess({ ...base, energy_carrier: "district" }).checks.find((c) => c.id === "district");
    expect(c?.status).toBe("info");
    expect(c?.technician).toBe(true);
  });
  it("lists renovation as missing only where it can change the age band", () => {
    const missing = (b: BuildingInput) => assess(b).checks.find((c) => c.id === "missing")?.detail ?? "";
    expect(missing({ ...base, construction_year: 1970, renovation_status: null })).toContain("renovation status");
    expect(missing({ ...base, construction_year: 2010, renovation_status: null })).not.toContain("renovation status");
    expect(missing({ ...base, construction_year: 1970, renovation_status: "partially" })).not.toContain("renovation status");
  });
  it("always asks the technician about indoor space", () => {
    expect(assess(base).technicianChecklist.join(" ")).toContain("indoor unit");
  });
});

describe("solar panels", () => {
  it("adds a note for existing or planned PV but never changes the colour or the costs", () => {
    const without = assess(base);
    for (const pv of ["yes", "planned"] as const) {
      const a = assess({ ...base, solar_pv: pv });
      expect(a.checks.find((c) => c.id === "pv")?.status).toBe("info");
      expect(a.verdict).toBe(without.verdict);
      expect(a.costs).toEqual(without.costs);
    }
    expect(assess({ ...base, solar_pv: "no" }).checks.some((c) => c.id === "pv")).toBe(false);
  });
});
