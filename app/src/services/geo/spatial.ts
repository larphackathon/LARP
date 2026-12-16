import { haversineKm, inBBox, pointInGeometry, type BBox, type Geometry } from "./geometry";

/**
 * Sachet spatial checks (ARCHITECTURE D4, Prompt 4). Pure functions on WGS 84 longitude/latitude, no I/O, so
 * every rule here is unit-tested (test/sachet/spatial.test.ts).
 *
 * What this module does: validate a user-drawn route, measure it, find which districts it passes through,
 * and classify how far each mapped record is from it, taking the record's location precision into account.
 *
 * What it does not do: route along roads, know whether a road is open, or decide that a route is safe. A
 * "manual route" is the straight lines between the points a person placed. Distances to a line use a local
 * equirectangular projection around each segment (error well under 1% over the few tens of kilometres
 * that matter here); lengths along the route use the haversine distance.
 */

export type LonLat = [lon: number, lat: number];

/** Nepal's extent with a small margin. A coarse first filter only: district polygons decide coverage. */
export const NEPAL_BBOX: BBox = [80.0, 26.3, 88.25, 30.5];

export const ROUTE_LIMITS = {
  minPoints: 2,
  maxPoints: 200,
  /** Shorter than this is a point, not a route */
  minLengthKm: 0.05,
  maxLengthKm: 1200,
  /** Buffer around the route in which a record counts as "along the route" */
  minBufferKm: 0.1,
  maxBufferKm: 10,
  defaultBufferKm: 1,
} as const;

export type RouteValidation = { ok: true; coordinates: LonLat[]; lengthKm: number; removedDuplicates: number } | { ok: false; reason: string };

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Checks a route given as [lon, lat] pairs. Consecutive repeated points are dropped (a double click), but
 * nothing else is changed: the route is never snapped, smoothed or "corrected".
 */
export function validateRoute(input: unknown): RouteValidation {
  if (!Array.isArray(input) || input.length === 0) return { ok: false, reason: "The route is empty. Place at least two points." };
  const coords: LonLat[] = [];
  for (const [i, p] of input.entries()) {
    if (!Array.isArray(p) || p.length < 2 || !isNum(p[0]) || !isNum(p[1])) return { ok: false, reason: `Point ${i + 1} is not a [longitude, latitude] pair of numbers.` };
    const [lon, lat] = p as [number, number];
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return { ok: false, reason: `Point ${i + 1} is not a valid coordinate.` };
    if (!inBBox({ lat, lon }, NEPAL_BBOX)) return { ok: false, reason: `Point ${i + 1} (${lat.toFixed(3)}, ${lon.toFixed(3)}) is outside Nepal. Sachet covers Nepal only.` };
    const prev = coords.at(-1);
    if (prev && prev[0] === lon && prev[1] === lat) continue;
    coords.push([lon, lat]);
  }
  const removedDuplicates = input.length - coords.length;
  if (coords.length < ROUTE_LIMITS.minPoints) return { ok: false, reason: "A route needs at least two different points." };
  if (coords.length > ROUTE_LIMITS.maxPoints) return { ok: false, reason: `A route can have at most ${ROUTE_LIMITS.maxPoints} points.` };
  const lengthKm = lineLengthKm(coords);
  if (lengthKm < ROUTE_LIMITS.minLengthKm) return { ok: false, reason: "The route is shorter than 50 m. Use the place check for a single spot." };
  if (lengthKm > ROUTE_LIMITS.maxLengthKm) return { ok: false, reason: `The route is longer than ${ROUTE_LIMITS.maxLengthKm} km.` };
  return { ok: true, coordinates: coords, lengthKm, removedDuplicates };
}

/** Length of a line in km (sum of great-circle segment lengths). */
export function lineLengthKm(line: LonLat[]): number {
  let km = 0;
  for (let i = 1; i < line.length; i++) km += haversineKm({ lon: line[i - 1][0], lat: line[i - 1][1] }, { lon: line[i][0], lat: line[i][1] });
  return km;
}

const KM_PER_DEG_LAT = 110.574;
const kmPerDegLon = (lat: number) => 111.32 * Math.cos((lat * Math.PI) / 180);

export interface NearestOnRoute {
  /** Shortest distance from the point to the route line, km */
  distanceKm: number;
  /** Index of the nearest segment (0 = between the first and second point) */
  segmentIndex: number;
  /** Distance along the route from its start to the nearest spot, km */
  alongKm: number;
}

/** Nearest spot on the route to a point: distance, segment and position along the route. */
export function nearestOnRoute(p: { lat: number; lon: number }, route: LonLat[]): NearestOnRoute {
  let best: NearestOnRoute = { distanceKm: Infinity, segmentIndex: 0, alongKm: 0 };
  let cum = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const [aLon, aLat] = route[i];
    const [bLon, bLat] = route[i + 1];
    const segKm = haversineKm({ lon: aLon, lat: aLat }, { lon: bLon, lat: bLat });
    // Local planar frame centred on the segment's first point
    const kx = kmPerDegLon((aLat + bLat) / 2);
    const bx = (bLon - aLon) * kx;
    const by = (bLat - aLat) * KM_PER_DEG_LAT;
    const px = (p.lon - aLon) * kx;
    const py = (p.lat - aLat) * KM_PER_DEG_LAT;
    const len2 = bx * bx + by * by;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
    const d = Math.hypot(px - t * bx, py - t * by);
    if (d < best.distanceKm) best = { distanceKm: d, segmentIndex: i, alongKm: cum + t * segKm };
    cum += segKm;
  }
  return best;
}

/**
 * How a record relates to the route buffer, given its location precision:
 * - within: even the far edge of the record's uncertainty circle is inside the buffer
 * - possibly_within: the uncertainty circle overlaps the buffer, so it may or may not be on the route
 * - nearby: outside the buffer but within `nearbyKm`; shown as context, never counted as on the route
 * - outside: not listed
 * A record with an approximate location is never dropped because of it: the uncertainty is widened, not ignored.
 */
export type ExposureClass = "within" | "possibly_within" | "nearby" | "outside";

export function classifyExposure(distanceKm: number, bufferKm: number, precisionKm: number, nearbyKm: number): ExposureClass {
  const pr = Math.max(0, precisionKm);
  if (distanceKm + pr <= bufferKm) return "within";
  if (distanceKm - pr <= bufferKm) return "possibly_within";
  if (distanceKm - pr <= nearbyKm) return "nearby";
  return "outside";
}

/** Points every `stepKm` along the route (always including both ends), with their distance from the start. */
export function sampleRoute(route: LonLat[], stepKm: number): { lat: number; lon: number; alongKm: number }[] {
  const out: { lat: number; lon: number; alongKm: number }[] = [{ lon: route[0][0], lat: route[0][1], alongKm: 0 }];
  let cum = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const a = { lon: route[i][0], lat: route[i][1] };
    const b = { lon: route[i + 1][0], lat: route[i + 1][1] };
    const seg = haversineKm(a, b);
    const n = Math.max(1, Math.ceil(seg / stepKm));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      out.push({ lon: a.lon + (b.lon - a.lon) * t, lat: a.lat + (b.lat - a.lat) * t, alongKm: cum + seg * t });
    }
    cum += seg;
  }
  return out;
}

export interface AreaShape {
  id: string;
  name: string;
  geometry: Geometry;
  bbox: BBox;
}

export interface RouteAreaRun {
  /** null: the stretch is outside every area Sachet knows */
  id: string | null;
  name: string | null;
  fromKm: number;
  toKm: number;
}

/**
 * Areas the route passes through, in order, as runs along the route (a district entered twice appears
 * twice). Sampled every `stepKm`, so a district clipped for less than about one step can be missed; the
 * response says so.
 */
export function routeAreas(route: LonLat[], areas: AreaShape[], stepKm = 0.5): RouteAreaRun[] {
  const runs: RouteAreaRun[] = [];
  let last: AreaShape | undefined;
  for (const s of sampleRoute(route, stepKm)) {
    const hit =
      last && inBBox(s, last.bbox) && pointInGeometry(s, last.geometry) ? last : areas.find((a) => inBBox(s, a.bbox) && pointInGeometry(s, a.geometry));
    last = hit;
    const id = hit?.id ?? null;
    const cur = runs.at(-1);
    if (cur && cur.id === id) cur.toKm = s.alongKm;
    else {
      if (cur) cur.toKm = s.alongKm;
      runs.push({ id, name: hit?.name ?? null, fromKm: s.alongKm, toKm: s.alongKm });
    }
  }
  return runs.map((r) => ({ ...r, fromKm: round2(r.fromKm), toKm: round2(r.toKm) }));
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** Bounding box of a line, grown by `km` on every side (for a cheap database pre-filter). */
export function lineBBox(line: LonLat[], km = 0): BBox {
  let w = Infinity,
    s = Infinity,
    e = -Infinity,
    n = -Infinity;
  for (const [x, y] of line) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  const dLat = km / KM_PER_DEG_LAT;
  const dLon = km / Math.max(1e-6, kmPerDegLon(Math.max(Math.abs(s), Math.abs(n))));
  return [w - dLon, s - dLat, e + dLon, n + dLat];
}

/** Parses "lat, lon" lines (one point per line, the order people read coordinates in) into [lon, lat] pairs. */
export function parseRouteText(text: string): { ok: true; coordinates: LonLat[] } | { ok: false; reason: string } {
  const lines = text
    .split(/\r?\n|;/)
    .map((l) => l.trim())
    .filter(Boolean);
  const coords: LonLat[] = [];
  for (const [i, l] of lines.entries()) {
    const m = l.match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
    if (!m) return { ok: false, reason: `Line ${i + 1} is not "latitude, longitude".` };
    coords.push([Number(m[2]), Number(m[1])]);
  }
  return { ok: true, coordinates: coords };
}

/** True when a route has two or more points but they are all the same place (within about 10 m). */
export function routeIsOnePlace(route: readonly LonLat[]): boolean {
  if (route.length < 2) return false;
  const [lon0, lat0] = route[0];
  return route.every(([lon, lat]) => Math.abs(lon - lon0) < 1e-4 && Math.abs(lat - lat0) < 1e-4);
}
