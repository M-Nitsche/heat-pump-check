import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { SERVICE_AREAS } from "../../lib/serviceArea";

// The home on a map, with the service areas. Loaded lazily, so Leaflet stays out
// of the first page load. Tapping the map or dragging the pin moves the home; the pin then stays
// exactly where it was put, and only the address text is looked up again.

export interface Point {
  lat: number;
  lon: number;
}

// OpenStreetMap's own tiles, greyed out in CSS so the service areas and the pin carry the colour.
// Fine for a prototype under OSM's tile policy; a production site needs its own tile provider.
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const PIN = L.divIcon({
  className: "map-pin",
  html: '<svg viewBox="0 0 32 42" width="32" height="42" aria-hidden="true"><path d="M16 40.5S3 26.6 3 16a13 13 0 0 1 26 0c0 10.6-13 24.5-13 24.5z" fill="#10272c" stroke="#fff" stroke-width="2"/><circle cx="16" cy="16" r="5" fill="#45b8c6"/></svg>',
  iconSize: [32, 42],
  iconAnchor: [16, 41],
});
/** Area names only make sense while both areas are in view. */
const LABEL_MAX_ZOOM = 9;
const KM_PER_DEG_LAT = 111.32;
/** The point `km` east of `[lat, lon]`, where an area's name goes. */
const east = ([lat, lon]: [number, number], km: number): [number, number] => [lat, lon + km / (KM_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180))];
/** Both service areas, edge to edge. */
const OVERVIEW = L.latLngBounds(
  SERVICE_AREAS.flatMap((a) => {
    const dLat = a.radiusKm / KM_PER_DEG_LAT;
    const dLon = east(a.center, a.radiusKm)[1] - a.center[1];
    return [L.latLng(a.center[0] - dLat, a.center[1] - dLon), L.latLng(a.center[0] + dLat, a.center[1] + dLon)];
  }),
).pad(0.2);

const same = (a: Point, b: Point) => Math.abs(a.lat - b.lat) < 1e-9 && Math.abs(a.lon - b.lon) < 1e-9;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function AddressMap({ point, zoom, onPick }: { point: Point | null; zoom: number; onPick: (p: Point) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const pin = useRef<L.Marker | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  // Where the homeowner last put the pin by hand; the view doesn't jump away from it.
  const placed = useRef<Point | null>(null);

  useEffect(() => {
    const m = L.map(el.current!, { scrollWheelZoom: false, zoomSnap: 0.5 });
    L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(m);
    m.attributionControl.setPrefix(false);
    for (const a of SERVICE_AREAS) {
      L.circle(a.center, { radius: a.radiusKm * 1000, className: "service-area", interactive: false }).addTo(m);
      L.marker(east(a.center, a.radiusKm), {
        icon: L.divIcon({ className: "area-label", html: `<span>${a.name} area</span>`, iconSize: [0, 0] }),
        interactive: false,
        keyboard: false,
      }).addTo(m);
    }
    m.fitBounds(OVERVIEW);
    const labels = () => el.current?.classList.toggle("zoomed", m.getZoom() > LABEL_MAX_ZOOM);
    m.on("zoomend", labels);
    labels();
    m.on("click", (e: L.LeafletMouseEvent) => {
      placed.current = { lat: e.latlng.lat, lon: e.latlng.lng };
      pick.current(placed.current);
    });
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      pin.current = null;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!point) {
      // Address cleared: back to the service areas.
      if (pin.current) {
        pin.current.remove();
        pin.current = null;
        placed.current = null;
        if (calm()) m.fitBounds(OVERVIEW);
        else m.flyToBounds(OVERVIEW, { duration: 1 });
      }
      return;
    }
    const at = L.latLng(point.lat, point.lon);
    if (pin.current) pin.current.setLatLng(at);
    else {
      const p = L.marker(at, { icon: PIN, draggable: true, title: "Your home", alt: "Your home" }).addTo(m);
      p.on("dragend", () => {
        const ll = p.getLatLng();
        placed.current = { lat: ll.lat, lon: ll.lng };
        pick.current(placed.current);
      });
      pin.current = p;
    }
    if (placed.current && same(placed.current, point)) return;
    // Flying in shows where the home sits relative to the service areas; reduced motion jumps.
    if (calm()) m.setView(at, zoom);
    else m.flyTo(at, zoom, { duration: 1 });
  }, [point?.lat, point?.lon, zoom]);

  return <div ref={el} className="map" role="application" aria-label="Map of your home. Tap to move the pin." />;
}
