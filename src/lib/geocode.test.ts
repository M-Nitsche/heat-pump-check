import { describe, expect, it } from "vitest";
import { toPlace, toPlaces, type PhotonFeature } from "./geocode";

// Trimmed from real Photon responses (photon.komoot.io, 2026-10-24).
const at = (lon: number, lat: number, properties: PhotonFeature["properties"]): PhotonFeature => ({ geometry: { coordinates: [lon, lat] }, properties });
const MARIENPLATZ = { type: "house", street: "Marienplatz", housenumber: "1", postcode: "80331", city: "München", state: "Bayern", countrycode: "DE" };

describe("toPlace", () => {
  it("formats a street address", () => {
    expect(toPlace(at(11.5747, 48.1375, { ...MARIENPLATZ, name: "Thomass-Eck" }))).toEqual({
      label: "Marienplatz 1, 80331 München",
      main: "Marienplatz 1",
      context: "80331 München",
      lat: 48.1375,
      lon: 11.5747,
      city: "München",
      precise: true,
    });
  });

  it("keeps a postcode or town search coarse, with the state for context", () => {
    const postcode = toPlace(at(11.573, 48.1359, { type: "other", name: "80331", district: "Altstadt", city: "München", state: "Bayern", countrycode: "DE" }));
    expect(postcode).toMatchObject({ label: "80331, München, Bayern", city: "München", precise: false });
    const town = toPlace(at(13.405, 52.52, { type: "city", name: "Berlin", state: "Berlin", countrycode: "DE" }));
    expect(town).toMatchObject({ main: "Berlin", city: "Berlin", precise: false });
  });

  it("drops results outside Germany and whole states", () => {
    expect(toPlace(at(13.04, 47.8, { ...MARIENPLATZ, countrycode: "AT" }))).toBeNull();
    expect(toPlace(at(11.4, 48.9, { type: "state", name: "Bayern", countrycode: "DE" }))).toBeNull();
  });
});

describe("toPlaces", () => {
  it("lists the same address once, even when OSM has it as a building and a shop", () => {
    const places = toPlaces([
      at(11.5747, 48.1375, { ...MARIENPLATZ, name: "Thomass-Eck" }),
      at(11.5747, 48.1376, MARIENPLATZ),
      at(11.5748, 48.1375, { ...MARIENPLATZ, name: "Woerner's" }),
      at(9.992, 53.5502, { type: "street", name: "Rathausmarkt", postcode: "20095", city: "Hamburg", countrycode: "DE" }),
    ]);
    expect(places.map((p) => p.label)).toEqual(["Marienplatz 1, 80331 München", "Rathausmarkt, 20095 Hamburg"]);
  });
});
