import { describe, expect, it } from "vitest";
import { devBuildings, evalBuildings } from "../data";
import { assess } from "./assess";
import { KFW_458, MARKET_TOTAL_EUR } from "./constants";
import type { BuildingInput } from "./types";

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
const inv = (b: BuildingInput) => assess(b).investment!;

describe("upfront investment (German market)", () => {
  for (const b of [...devBuildings, ...evalBuildings]) {
    it(`${b.building_id}: total overlaps what real German offers cost`, () => {
      const { total } = inv(b);
      expect(total.low).toBeGreaterThanOrEqual(MARKET_TOTAL_EUR.low * 0.9);
      expect(total.high).toBeLessThanOrEqual(MARKET_TOTAL_EUR.high * 1.1);
      expect(total.low).toBeLessThan(total.high);
    });
  }

  it("is not estimated without a heat load", () => {
    expect(assess({ ...base, annual_consumption_kwh: null, floor_area_m2: null }).investment).toBeNull();
  });

  it("a bigger heat pump costs more", () => {
    expect(inv({ ...base, annual_consumption_kwh: 38000 }).total.low).toBeGreaterThan(inv(base).total.low);
  });

  it("prices larger radiators only when the water has to be hotter than 55 °C", () => {
    expect(inv(base).items.some((i) => i.id === "radiators")).toBe(false);
    expect(inv({ ...base, flow_temperature_c: 58 }).items.some((i) => i.id === "radiators")).toBe(true);
  });

  it("no hot water tank when the boiler doesn't make hot water", () => {
    expect(inv({ ...base, hot_water_via_heating: false }).items.some((i) => i.id === "dhw")).toBe(false);
  });

  it("oil: tank removal and the climate bonus count; gas: only the base grant is certain", () => {
    const oil = inv({ ...base, energy_carrier: "oil" });
    expect(oil.items.find((i) => i.id === "removal")?.label).toContain("oil");
    expect(oil.netRate).toBeCloseTo(KFW_458.baseRate + KFW_458.climateSpeedBonus);
    const gas = inv(base);
    expect(gas.netRate).toBe(KFW_458.baseRate);
    expect(gas.subsidies.find((s) => s.id === "climate")?.applies).toBe("maybe");
  });

  it("never grants more than the cap allows", () => {
    for (const s of inv({ ...base, annual_consumption_kwh: 60000, flow_temperature_c: 70 }).subsidies) {
      expect(s.grantEur.high).toBeLessThanOrEqual(s.rate * KFW_458.eligibleCostCapEur + 1e-6);
    }
  });

  it("names single-pipe changes as not included instead of guessing a price", () => {
    expect(inv({ ...base, pipe_system: "single-pipe" }).notIncluded.join(" ")).toContain("single-pipe");
  });

  it("without water-based heating, the missing radiators are named, not priced", () => {
    expect(inv({ ...base, heat_distribution: "none" }).notIncluded.join(" ")).toContain("no water-based heating");
  });

  it("describes the income bonus as KfW does: tiers, a one-time child supplement, 80 % for low incomes", () => {
    const text = inv(base).subsidies.find((s) => s.id === "income")!.condition;
    expect(text).toContain("+40 % up to 30,000 €");
    expect(text).toContain("+10 % up to 50,000 €");
    expect(text).toContain("once, not per child");
    expect(text).toContain("80 % up to 30,000 € (40,000 € with a child)");
  });

  it("payback only when the heat pump is cheaper to run", () => {
    expect(inv({ ...base, energy_carrier: "oil" }).paybackYears).not.toBeNull();
    expect(inv({ ...base, energy_carrier: "district" }).paybackYears).toBeNull();
  });
});
