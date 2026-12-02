import type { Building } from "@/lib/api";

/** A rectangle on the map, in degrees. */
export type Zone = {
  west: number;
  south: number;
  east: number;
  north: number;
};

/** A place on campus chosen for a report. */
export type Pin = {
  latitude: number;
  longitude: number;
  /** The closest building, or null if the building list hasn't loaded. */
  building: Building | null;
  /** The distance to that building, or null if there isn't one. */
  meters: number | null;
};

/** OpenStreetMap's boundary for the main campus, rounded outward. */
const MAIN_CAMPUS: Zone = { west: -121.80947, south: 36.64632, east: -121.78564, north: 36.66136 };

/**
 * OpenStreetMap's boundary for CSUMB's East Campus housing in Marina, rounded outward. The server mirrors
 * this in api/src/main/kotlin/edu/csumb/otterfind/api/service/CampusBounds.kt.
 */
const EAST_CAMPUS: Zone = { west: -121.7748, south: 36.655, east: -121.753, north: 36.6668 };

/** Everywhere a pin may go. To allow another area, add a zone here and to the server's CampusBounds.kt. */
export const CAMPUS_ZONES: Zone[] = [MAIN_CAMPUS, EAST_CAMPUS];

/** The default map view and the "Show whole campus" button frame the main campus; East Campus has its own button. */
export const CAMPUS_BOUNDS: Zone = MAIN_CAMPUS;

/** The "East Campus" button frames the East Campus housing area. */
export const EAST_CAMPUS_BOUNDS: Zone = EAST_CAMPUS;

/** The smallest rectangle around every zone, so the map's pan limit can reach any of them. */
export const ALL_CAMPUS_BOUNDS: Zone = {
  west: Math.min(...CAMPUS_ZONES.map((zone) => zone.west)),
  south: Math.min(...CAMPUS_ZONES.map((zone) => zone.south)),
  east: Math.max(...CAMPUS_ZONES.map((zone) => zone.east)),
  north: Math.max(...CAMPUS_ZONES.map((zone) => zone.north)),
};

/**
 * The camera limit on web.
 *
 * On web, `maxBounds` limits the whole visible area, so at the exact campus limits a phone-sized
 * browser could only see about a third of a campus at once. This padding lets every screen shape
 * fit a campus, and the shaded mask shows the real edge. Android limits only the map's center, so
 * it uses {@link ALL_CAMPUS_BOUNDS} directly.
 */
export const WEB_CAMERA_BOUNDS: Zone = {
  west: ALL_CAMPUS_BOUNDS.west - 0.006,
  south: ALL_CAMPUS_BOUNDS.south - 0.0132,
  east: ALL_CAMPUS_BOUNDS.east + 0.006,
  north: ALL_CAMPUS_BOUNDS.north + 0.0132,
};

/** Whether a point is inside a campus zone. */
export function isOnCampus(latitude: number, longitude: number): boolean {
  return CAMPUS_ZONES.some(
    (zone) => latitude >= zone.south && latitude <= zone.north && longitude >= zone.west && longitude <= zone.east,
  );
}

const EARTH_RADIUS_METERS = 6_371_000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** The distance between two points in meters, using the haversine formula. */
export function distanceMeters(latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number): number {
  const latitudeChange = toRadians(latitudeB - latitudeA);
  const longitudeChange = toRadians(longitudeB - longitudeA);
  const a =
    Math.sin(latitudeChange / 2) ** 2 +
    Math.cos(toRadians(latitudeA)) * Math.cos(toRadians(latitudeB)) * Math.sin(longitudeChange / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(a));
}

/** The two parts of campus, each with its own list of places. */
export type CampusArea = "main" | "east";

/** Which part of campus a point is in, or closest to if it's between them. */
export function areaNear(latitude: number, longitude: number): CampusArea {
  const metersTo = ({ west, south, east, north }: Zone) =>
    distanceMeters(latitude, longitude, (south + north) / 2, (west + east) / 2);
  return metersTo(EAST_CAMPUS) < metersTo(MAIN_CAMPUS) ? "east" : "main";
}

/** The buildings, or East Campus streets and parks, in one part of campus. */
export function buildingsIn(buildings: Building[], area: CampusArea): Building[] {
  return buildings.filter((building) => areaNear(building.latitude, building.longitude) === area);
}

/** Finds the building closest to a point, or null if the list is empty. */
export function nearestBuilding(
  buildings: Building[],
  latitude: number,
  longitude: number,
): { building: Building; meters: number } | null {
  let nearest: { building: Building; meters: number } | null = null;
  for (const building of buildings) {
    const meters = distanceMeters(latitude, longitude, building.latitude, building.longitude);
    if (!nearest || meters < nearest.meters) nearest = { building, meters };
  }
  return nearest;
}

/** Turns a tap on the map into a pin, or explains why it can't go there. */
export function pinFromTap(
  latitude: number,
  longitude: number,
  buildings: Building[],
): { ok: true; pin: Pin } | { ok: false; message: string } {
  if (!isOnCampus(latitude, longitude)) {
    return { ok: false, message: "That spot is off campus. Pins must be on the CSUMB campus." };
  }
  const nearest = nearestBuilding(buildingsIn(buildings, areaNear(latitude, longitude)), latitude, longitude);
  return { ok: true, pin: { latitude, longitude, building: nearest?.building ?? null, meters: nearest?.meters ?? null } };
}

/** Puts a pin exactly on a building. */
export function pinFromBuilding(building: Building): Pin {
  return { latitude: building.latitude, longitude: building.longitude, building, meters: 0 };
}

/** Describes where a pin is, for the summary shown beside the map. */
export function describePin({ building, meters }: Pin): string {
  if (!building || meters === null) return "On campus";
  return meters === 0 ? `At ${building.name}` : `Near ${building.name}, ${Math.round(meters)} m away`;
}

/** Filters buildings by name, ignoring case and surrounding spaces. */
export function filterBuildings(buildings: Building[], search: string): Building[] {
  const query = search.trim().toLowerCase();
  return query ? buildings.filter((building) => building.name.toLowerCase().includes(query)) : buildings;
}
