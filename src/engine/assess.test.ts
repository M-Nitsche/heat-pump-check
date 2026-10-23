import { describe, expect, it } from "vitest";
import { devBuildings, evalBuildings } from "../data";
import { assess } from "./assess";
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
      radiators: [{ type: "22", heightMm: 600, lengthMm: 1400, count: 10, source: "photo" }],
    });
    expect(a.flow.flowClass).toBe("le55");
  });
  it("always lists the three technician checks", () => {
    expect(assess(base).technicianChecklist.slice(0, 3)).toHaveLength(3);
  });
});
