import { describe, expect, it } from "vitest";
import { assess } from "../engine/assess";
import type { BuildingInput } from "../engine/types";
import { areaOf, briefUrl, decodeBrief, encodeBrief } from "./encode";

const home: BuildingInput = {
  building_id: "example",
  construction_year: 1968,
  floor_area_m2: 132,
  renovation_status: null,
  heat_distribution: "radiators",
  annual_consumption_kwh: 22400,
  energy_carrier: "gas",
  energy_carrier_detail: "natural gas",
  radiator_info: "9 radiators, old valves",
  pipe_system: "single-pipe",
  flow_temperature_c: null,
  persons_in_household: 2,
  hot_water_via_heating: true,
  building_notes: "Terraced house.",
};
const payload = {
  made: "2026-10-24",
  input: home,
  sources: { construction_year: "you", annual_consumption_kwh: "bill" } as const,
  place: { area: "10115 Berlin", street: null },
  outdoor: null,
};

describe("installer brief link", () => {
  it("round-trips the answers, and the engine gives the same result from them", async () => {
    const decoded = await decodeBrief(await encodeBrief(payload));
    expect(decoded).not.toBeNull();
    const { building_id: _id, ...expected } = home;
    expect(decoded!.input).toMatchObject(expected);
    expect(decoded!.place).toEqual(payload.place);
    expect(assess(decoded!.input).verdict).toBe(assess(home).verdict);
    expect(assess(decoded!.input).heatLoad.best).toBe(assess(home).heatLoad.best);
  });
  it("stays short enough for a reliable QR code", async () => {
    const url = briefUrl("https://example.com", await encodeBrief(payload));
    expect(url.length).toBeLessThan(700);
  });
  it("rejects broken, truncated or foreign links instead of crashing", async () => {
    const good = await encodeBrief(payload);
    expect(await decodeBrief("garbage")).toBeNull();
    expect(await decodeBrief(good.slice(0, 20))).toBeNull();
    expect(await decodeBrief(`2.${good.slice(2)}`)).toBeNull();
  });
  it("never puts the example id or empty answers into the link", async () => {
    const decoded = await decodeBrief(await encodeBrief(payload));
    expect(decoded!.input.building_id).toBeUndefined();
  });
});

describe("area", () => {
  it("keeps postcode and town, never the street", () => {
    const area = areaOf({ label: "Marienplatz 1, 80331 München", main: "Marienplatz 1", context: "80331 München", lat: 48.1, lon: 11.5, city: "München", precise: true });
    expect(area).toBe("80331 München");
  });
});
