import { describe, expect, it } from "vitest";
import { distanceKm, serviceAreaOf } from "./serviceArea";

describe("service area", () => {
  it("measures distances like a map does", () => {
    // Munich to Hamburg is about 612 km as the crow flies.
    expect(distanceKm([48.1374, 11.5755], [53.5503, 9.993])).toBeGreaterThan(600);
    expect(distanceKm([48.1374, 11.5755], [53.5503, 9.993])).toBeLessThan(625);
  });

  it.each([
    ["Munich, Marienplatz", 48.1375, 11.5747, "munich"],
    ["Starnberg (82319)", 47.9973, 11.3406, "munich"],
    ["Freising (85354)", 48.4029, 11.7488, "munich"],
    ["Hamburg, Rathausmarkt", 53.5502, 9.992, "hamburg"],
    ["Lüneburg (21335)", 53.2464, 10.4115, "hamburg"],
    ["Stade (21680)", 53.5997, 9.4758, "hamburg"],
  ])("serves %s", (_, lat, lon, id) => {
    expect(serviceAreaOf(lat, lon)?.id).toBe(id);
  });

  it.each([
    ["Berlin", 52.52, 13.405],
    ["Augsburg", 48.3705, 10.8978],
    ["Ingolstadt", 48.7665, 11.4258],
    ["Bremen", 53.0793, 8.8017],
    ["Cologne", 50.9375, 6.9603],
  ])("doesn't serve %s yet", (_, lat, lon) => {
    expect(serviceAreaOf(lat, lon)).toBeNull();
  });
});
