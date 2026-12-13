import { pointInGeometry, type Geometry } from "@/services/geo/geometry";

/**
 * Geofence validation for alert targets (docs/sachet/ALERT_GOVERNANCE.md §6). Pure: the caller passes the area
 * index from the database. Boundaries are the indicative nepal-geojson districts (decision 033); local levels
 * and wards are not loaded, so a district is the finest target that exists. That limit is reported on every
 * alert instead of being hidden.
 */

export interface AreaLike {
  id: string;
  name: string;
  level: string;
  parentId: string | null;
  geometry: unknown;
}

export interface EvidenceLocation {
  kind: "incident" | "assessment";
  id: string;
  label: string;
  areaId: string | null;
  point: { lat: number; lon: number } | null;
  /** Stated location uncertainty in metres (incidents) */
  precisionM: number | null;
}

export interface GeoIssue {
  code: string;
  severity: "block" | "warn";
  message: string;
}

export interface SpatialRelation {
  evidenceKind: EvidenceLocation["kind"];
  evidenceId: string;
  label: string;
  point: { lat: number; lon: number } | null;
  precisionM: number | null;
  evidenceArea: string | null;
  /** Names of the targets that contain this evidence */
  insideTargets: string[];
  note: string;
}

export interface GeofenceResult {
  issues: GeoIssue[];
  relations: SpatialRelation[];
  targets: { id: string; name: string; level: string; known: boolean; geometryValid: boolean }[];
}

const MAX_TARGETS = 5;

function ringValid(ring: unknown): boolean {
  if (!Array.isArray(ring) || ring.length < 4) return false;
  for (const p of ring) {
    if (!Array.isArray(p) || p.length < 2) return false;
    const [x, y] = p as number[];
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < -180 || x > 180 || y < -90 || y > 90) return false;
  }
  const a = ring[0] as number[];
  const b = ring[ring.length - 1] as number[];
  return a[0] === b[0] && a[1] === b[1];
}

/** GeoJSON Polygon or MultiPolygon with closed rings of at least four valid WGS84 positions. */
export function validGeometry(g: unknown): g is Geometry {
  if (!g || typeof g !== "object") return false;
  const { type, coordinates } = g as { type?: string; coordinates?: unknown };
  if (!Array.isArray(coordinates) || coordinates.length === 0) return false;
  const polyValid = (poly: unknown) => Array.isArray(poly) && poly.length > 0 && poly.every(ringValid);
  if (type === "Polygon") return polyValid(coordinates);
  if (type === "MultiPolygon") return coordinates.every(polyValid);
  return false;
}

function ancestors(index: Map<string, AreaLike>, id: string): string[] {
  const out: string[] = [];
  let cur = index.get(id)?.parentId ?? null;
  while (cur && !out.includes(cur) && out.length < 10) {
    out.push(cur);
    cur = index.get(cur)?.parentId ?? null;
  }
  return out;
}

/** Eight points on a circle of `m` metres around p (planar approximation, fine at this scale). */
function circle(p: { lat: number; lon: number }, m: number) {
  const dLat = m / 111_320;
  const dLon = m / (111_320 * Math.cos((p.lat * Math.PI) / 180));
  return Array.from({ length: 8 }, (_, k) => {
    const a = (k * Math.PI) / 4;
    return { lat: p.lat + dLat * Math.sin(a), lon: p.lon + dLon * Math.cos(a) };
  });
}

function contains(index: Map<string, AreaLike>, target: AreaLike, e: EvidenceLocation): boolean {
  if (e.point && validGeometry(target.geometry)) return pointInGeometry(e.point, target.geometry);
  if (e.areaId) return e.areaId === target.id || ancestors(index, e.areaId).includes(target.id);
  return false;
}

export function checkGeofence(targetIds: string[], index: Map<string, AreaLike>, evidence: EvidenceLocation[]): GeofenceResult {
  const issues: GeoIssue[] = [];
  const block = (code: string, message: string) => issues.push({ code, severity: "block", message });
  const warn = (code: string, message: string) => issues.push({ code, severity: "warn", message });
  const ids = [...new Set(targetIds)];

  if (ids.length === 0) block("missing_target", "The alert has no target area.");
  if (ids.length > MAX_TARGETS) block("too_many_targets", `At most ${MAX_TARGETS} target areas are allowed.`);

  const targets: GeofenceResult["targets"] = [];
  const usable: AreaLike[] = [];
  for (const id of ids) {
    const a = index.get(id);
    if (!a) {
      block("unknown_area", "A target area does not exist in Sachet's area list.");
      targets.push({ id, name: "Unknown area", level: "unknown", known: false, geometryValid: false });
      continue;
    }
    const geometryValid = validGeometry(a.geometry);
    targets.push({ id, name: a.name, level: a.level, known: true, geometryValid });
    if (a.geometry === null || a.geometry === undefined) block("missing_geometry", `${a.name} has no boundary geometry, so it cannot be a target.`);
    else if (!geometryValid) block("invalid_geometry", `${a.name} has an invalid boundary geometry, so it cannot be a target.`);
    if (a.level === "country") block("target_too_broad", "A whole-country target is not allowed in this prototype. Choose the district(s) the evidence concerns.");
    else if (a.level === "province")
      block("target_broader_than_evidence", `${a.name} is a whole province. Evidence is located at district level or finer, so choose the district(s) it concerns.`);
    if (geometryValid) usable.push(a);
  }

  if (evidence.length === 0) block("missing_evidence_location", "No supporting evidence with a location, so the geographic relationship cannot be established.");

  const relations: SpatialRelation[] = [];
  const covered = new Set<string>();
  for (const e of evidence) {
    if (!e.point && !e.areaId) {
      block("evidence_without_location", `${e.label} has no location, so its relationship to the targets cannot be established.`);
      continue;
    }
    const inside = usable.filter((t) => contains(index, t, e));
    inside.forEach((t) => covered.add(t.id));
    const area = e.areaId ? (index.get(e.areaId)?.name ?? null) : null;
    let note = inside.length ? `Inside ${inside.map((t) => t.name).join(", ")}.` : "Outside every target area.";
    if (!inside.length && usable.length) block("evidence_outside_target", `${e.label} lies outside every target area.`);
    if (e.point && e.precisionM !== null && inside.length) {
      if (e.precisionM >= 1000) note += ` Location is approximate (±${e.precisionM} m); it is not an incident boundary.`;
      const crosses = inside.some((t) => circle(e.point!, e.precisionM!).some((p) => !pointInGeometry(p, t.geometry as Geometry)));
      if (crosses) warn("uncertainty_crosses_boundary", `${e.label}: the ±${e.precisionM} m location uncertainty extends beyond the target boundary.`);
    }
    relations.push({ evidenceKind: e.kind, evidenceId: e.id, label: e.label, point: e.point, precisionM: e.precisionM, evidenceArea: area, insideTargets: inside.map((t) => t.name), note });
  }

  for (const t of usable) {
    if (evidence.length && !covered.has(t.id)) block("target_without_evidence", `${t.name} contains none of the supporting evidence. Remove it, or add evidence for it.`);
  }
  if (usable.some((t) => t.level === "district") && evidence.some((e) => e.point)) {
    warn(
      "district_granularity",
      "Targets are whole districts: local-level and ward boundaries are not loaded yet. The evidence concerns a smaller, approximate location; the approver must judge whether a district-wide demonstration alert is proportionate.",
    );
  }
  return { issues, relations, targets };
}
