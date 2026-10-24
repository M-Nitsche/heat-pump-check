import { describe, expect, it } from "vitest";
import { allBuildings, devBuildings } from "../data";
import { DEMO_HOME } from "../demoHome";
import { assess } from "./assess";
import type { BuildingInput } from "./types";
import { whatIf } from "./whatIf";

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

describe("what would change the result", () => {
  it("a confirmed single-pipe system stays yellow on the flow test alone", () => {
    const r = whatIf({ ...base, pipe_system: "single-pipe" });
    expect(r.scenarios.find((s) => s.id === "flow-test")?.verdict).toBe("yellow");
    expect(r.scenarios.find((s) => s.id === "convert-pipes")?.kind).toBe("upgrade");
  });

  it("a measured flow above 60 °C offers radiator upgrades, not a test", () => {
    const r = whatIf({ ...base, flow_temperature_c: 70 });
    const up = r.scenarios.find((s) => s.id === "upgrade-radiators");
    expect(up?.verdict).not.toBe("red");
    expect(r.scenarios.some((s) => s.id === "flow-test")).toBe(false);
  });

  it("names what still blocks green when no scenario can fix it", () => {
    const r = whatIf({ ...base, construction_year: 2010, annual_consumption_kwh: 38000, pipe_system: null });
    expect(r.remaining).toContain("Consumption is much higher than typical for this building");
  });

  it("with no data it suggests no scenarios and says the heat load is missing", () => {
    const r = whatIf({ ...base, annual_consumption_kwh: null, floor_area_m2: null, construction_year: null, heat_distribution: null });
    expect(r.scenarios).toHaveLength(0);
    expect(r.remaining).toContain("Heat load can't be estimated yet");
  });

  it("underfloor heating needs no radiator or pipe scenarios", () => {
    expect(whatIf({ ...base, heat_distribution: "underfloor", pipe_system: null }).scenarios).toHaveLength(0);
  });

  it("the combined scenario lists what it includes and only appears when it adds something", () => {
    // Single-pipe: converting alone already reaches the combined outcome, so no duplicate row.
    expect(whatIf({ ...base, pipe_system: "single-pipe" }).combined).toBeNull();
  });

  for (const b of allBuildings) {
    it(`${b.building_id}: scenarios never make the result worse`, () => {
      const order = { green: 0, yellow: 1, red: 2 };
      const a = assess(b);
      for (const s of whatIf(b, a).scenarios) expect(order[s.verdict]).toBeLessThanOrEqual(order[a.verdict]);
    });
  }

  it("the public demo home is made up and shows what-if switches", () => {
    const fields = ["construction_year", "floor_area_m2", "annual_consumption_kwh"] as const;
    for (const b of allBuildings) expect(fields.every((f) => b[f] === DEMO_HOME[f])).toBe(false);
    expect(whatIf(DEMO_HOME).scenarios.length).toBeGreaterThan(0);
  });
});
