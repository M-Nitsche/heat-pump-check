// An example service area: about 50 km around two cities, our own assumption. Being outside
// never blocks the check: the homeowner finishes it and it counts as a request for later.

export interface ServiceArea {
  id: "munich" | "hamburg";
  name: string;
  /** [lat, lon] of the city centre. */
  center: [number, number];
  radiusKm: number;
}

export const SERVICE_AREAS: ServiceArea[] = [
  { id: "munich", name: "Munich", center: [48.1374, 11.5755], radiusKm: 50 },
  { id: "hamburg", name: "Hamburg", center: [53.5503, 9.993], radiusKm: 50 },
];

const EARTH_RADIUS_KM = 6371;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in km (haversine). */
export function distanceKm(a: [number, number], b: [number, number]): number {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** The service area a point lies in, or null outside all of them. */
export function serviceAreaOf(lat: number, lon: number): ServiceArea | null {
  return SERVICE_AREAS.find((a) => distanceKm(a.center, [lat, lon]) <= a.radiusKm) ?? null;
}
