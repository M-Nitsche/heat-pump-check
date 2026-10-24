import { describe, expect, it } from "vitest";
import { devBuildings, evalBuildings } from "../data";
import { assess } from "./assess";
import { PRICE_HP_ELECTRICITY_EUR_PER_KWH } from "./constants";
import type { BuildingInput } from "./types";

describe("calibration against reference values", () => {
  for (const b of devBuildings) {
    describe(b.building_id, () => {
      const a = assess(b);
      it(`verdict is ${b.expected_verdict}`, () => {
        expect(a.verdict).toBe(b.expected_verdict);
      });
      it("reference heat load lies inside our range", () => {
        expect(a.heatLoad.range!.low).toBeLessThanOrEqual(b.reference_heating_load_kw!);
        expect(a.heatLoad.range!.high).toBeGreaterThanOrEqual(b.reference_heating_load_kw!);
      });
      it("best estimate is within 20 % of the reference", () => {
        const err = Math.abs(a.heatLoad.best! - b.reference_heating_load_kw!) / b.reference_heating_load_kw!;
        expect(err).toBeLessThan(0.2);
      });
    });
  }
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
  for (const b of [...devBuildings, ...evalBuildings]) {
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
  for (const b of [...devBuildings, ...evalBuildings]) {
    it(`${b.building_id}: the steps add up to the costs shown`, () => {
      const c = assess(b).costs!;
      expect(c.heatPumpElectricityKwh * PRICE_HP_ELECTRICITY_EUR_PER_KWH).toBeCloseTo(c.heatPumpEur, 6);
      if (c.todayEur != null) expect(c.fuelKwh * c.fuelPriceEurPerKwh!).toBeCloseTo(c.todayEur, 6);
      expect(c.fuelFromBill).toBe(true);
    });
  }
  it("without a bill, fuel is estimated from the heat load", () => {
    expect(assess({ ...base, annual_consumption_kwh: null }).costs?.fuelFromBill).toBe(false);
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
