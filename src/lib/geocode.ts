// Address search on OpenStreetMap data through Photon (photon.komoot.io), which allows
// search-as-you-type, unlike Nominatim's public instance. Called from the browser: the typed
// address goes to komoot's server, nothing goes to ours.

const PHOTON = "https://photon.komoot.io";
/** Germany, as minLon,minLat,maxLon,maxLat. */
const GERMANY_BBOX = "5.87,47.27,15.04,55.06";
/** Too coarse to tell whether a home is inside a service area. */
const TOO_COARSE = new Set(["state", "country", "county"]);

export interface Place {
  /** One line, e.g. "Marienplatz 1, 80331 München". */
  label: string;
  /** The two halves of the label, for the suggestion list. */
  main: string;
  context: string;
  lat: number;
  lon: number;
  city: string | null;
  /** A street address with house number, not just a street, postcode or town. */
  precise: boolean;
}

/** The subset of a Photon GeoJSON feature we use. */
export interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
    city?: string;
    district?: string;
    locality?: string;
    state?: string;
    countrycode?: string;
  };
}

const join = (parts: (string | undefined | null)[], sep: string) => parts.filter(Boolean).join(sep);

/** Turns a Photon feature into a place, or null for results outside Germany or too coarse to place a home. */
export function toPlace(f: PhotonFeature): Place | null {
  const p = f.properties;
  if (p.countrycode !== "DE" || TOO_COARSE.has(p.type ?? "")) return null;
  const [lon, lat] = f.geometry.coordinates;
  const city = p.city ?? (p.type === "city" ? p.name : null) ?? p.locality ?? p.district ?? null;
  const precise = p.type === "house" && !!p.street && !!p.housenumber;
  const main = precise ? `${p.street} ${p.housenumber}` : (p.name ?? p.street ?? city ?? "");
  if (!main) return null;
  const town = city && city !== main ? city : null;
  const context = join([join([p.postcode !== main ? p.postcode : null, town], " "), precise ? null : p.state], ", ");
  return { label: join([main, context], ", "), main, context, lat, lon, city, precise };
}

/** Places from a Photon response, without duplicates (the same address often exists as a building and an entrance). */
export function toPlaces(features: PhotonFeature[]): Place[] {
  const seen = new Set<string>();
  const out: Place[] = [];
  for (const f of features) {
    const place = toPlace(f);
    if (!place || seen.has(place.label)) continue;
    seen.add(place.label);
    out.push(place);
  }
  return out;
}

async function photon(path: string, params: Record<string, string>, signal?: AbortSignal): Promise<Place[]> {
  const res = await fetch(`${PHOTON}${path}?${new URLSearchParams({ lang: "de", ...params })}`, { signal });
  if (!res.ok) throw new Error(`Address search failed (${res.status})`);
  const json = (await res.json()) as { features?: PhotonFeature[] };
  return toPlaces(json.features ?? []);
}

export const searchAddress = (q: string, signal?: AbortSignal) => photon("/api/", { q, limit: "8", bbox: GERMANY_BBOX }, signal);

/** The nearest address to a point on the map, if any. */
export const addressAt = async (lat: number, lon: number, signal?: AbortSignal) =>
  (await photon("/reverse", { lat: String(lat), lon: String(lon) }, signal))[0] ?? null;
