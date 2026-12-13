/**
 * Geospatial analysis helpers (Prompt 05). Pure functions on WGS 84 longitude/latitude
 * (EPSG:4326), the coordinate system every provider and our records use. The map displays Web
 * Mercator (EPSG:3857); MapLibre does that projection, so no conversion happens here.
 *
 * Methods are documented in services/methods.ts (geo_* entries) and docs/geospatial.md.
 */

export type Position = [lon: number, lat: number];
export type Ring = Position[];
export type PolygonCoords = Ring[];
export type Geometry = { type: "Polygon"; coordinates: PolygonCoords } | { type: "MultiPolygon"; coordinates: PolygonCoords[] };
export type BBox = [west: number, south: number, east: number, north: number];

const R_EARTH_KM = 6371.0088; // IUGG mean Earth radius

/** Great-circle distance in km (haversine on a sphere; error under 0.5% against the ellipsoid). */
export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Ray casting on one ring, treating lon/lat as planar (fine for 1:110m boundaries away from the poles and the antimeridian). */
function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(lon: number, lat: number, poly: PolygonCoords): boolean {
  if (!poly.length || !inRing(lon, lat, poly[0])) return false;
  for (let k = 1; k < poly.length; k++) if (inRing(lon, lat, poly[k])) return false; // holes
  return true;
}

/** Point-in-region query for Polygon and MultiPolygon geometries. */
export function pointInGeometry(p: { lat: number; lon: number }, g: Geometry): boolean {
  if (g.type === "Polygon") return inPolygon(p.lon, p.lat, g.coordinates);
  return g.coordinates.some((poly) => inPolygon(p.lon, p.lat, poly));
}

export function bboxOf(g: Geometry): BBox {
  let w = Infinity,
    s = Infinity,
    e = -Infinity,
    n = -Infinity;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const poly of polys)
    for (const [x, y] of poly[0] ?? []) {
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    }
  return [w, s, e, n];
}

export function bboxIntersects(a: BBox, b: BBox): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

export function inBBox(p: { lat: number; lon: number }, b: BBox): boolean {
  return p.lon >= b[0] && p.lon <= b[2] && p.lat >= b[1] && p.lat <= b[3];
}

/** Buffer query: items within `km` of a point, nearest first, each with its distance. */
export function withinKm<T extends { lat: number; lon: number }>(center: { lat: number; lon: number }, items: T[], km: number): (T & { distanceKm: number })[] {
  return items
    .map((it) => ({ ...it, distanceKm: haversineKm(center, it) }))
    .filter((it) => it.distanceKm <= km)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/**
 * Area-weighted mean of values on a regular latitude-longitude grid: each value is weighted by
 * cos(latitude), the relative area of its grid cell, so high-latitude points do not count as much
 * as equatorial ones. Null values are skipped and reported. Not valid for station data or for
 * quantities that should be summed (totals), which callers must not pass.
 */
export function areaWeightedMean(points: { lat: number; value: number | null }[]): { mean: number | null; used: number; skipped: number; weightNote: string } {
  let sw = 0,
    swv = 0,
    used = 0,
    skipped = 0;
  for (const p of points) {
    if (p.value === null || !Number.isFinite(p.value)) {
      skipped++;
      continue;
    }
    const w = Math.cos((p.lat * Math.PI) / 180);
    sw += w;
    swv += w * p.value;
    used++;
  }
  return { mean: sw > 0 ? swv / sw : null, used, skipped, weightNote: "Weighted by cos(latitude), the relative area of each grid cell." };
}

/**
 * Single-linkage clustering: points closer than `linkKm` to any member join the same cluster.
 * Used to group adjacent hotspot flags into one region. O(n²), fine for a few hundred points.
 */
export function clusterByDistance<T extends { lat: number; lon: number }>(points: T[], linkKm: number): T[][] {
  const parent = points.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < points.length; i++)
    for (let j = i + 1; j < points.length; j++) if (haversineKm(points[i], points[j]) <= linkKm) parent[find(i)] = find(j);
  const groups = new Map<number, T[]>();
  points.forEach((p, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), p]);
  });
  return [...groups.values()];
}

/** Centroid of a set of points on the sphere (mean of unit vectors), safe across the antimeridian. */
export function sphericalCentroid(points: { lat: number; lon: number }[]): { lat: number; lon: number } | null {
  if (!points.length) return null;
  const rad = Math.PI / 180;
  let x = 0,
    y = 0,
    z = 0;
  for (const p of points) {
    x += Math.cos(p.lat * rad) * Math.cos(p.lon * rad);
    y += Math.cos(p.lat * rad) * Math.sin(p.lon * rad);
    z += Math.sin(p.lat * rad);
  }
  const lon = Math.atan2(y, x) / rad;
  const lat = Math.atan2(z, Math.hypot(x, y)) / rad;
  return { lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 };
}

/** Parses "27.7, 85.3", "27.7 85.3" or "27.7°N 85.3°E" into a point, or null. */
export function parseCoordinates(text: string): { lat: number; lon: number } | null {
  const m = text.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?$/i);
  if (!m) return null;
  let lat = Number(m[1]);
  let lon = Number(m[3]);
  if (m[2]?.toUpperCase() === "S") lat = -Math.abs(lat);
  if (m[4]?.toUpperCase() === "W") lon = -Math.abs(lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}
