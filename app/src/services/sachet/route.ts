import "server-only";
import { and, desc, gte, inArray, lte, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { CATEGORY_HAZARD, FRESHNESS_LABEL, incidentDate, incidentRecordType, MAP_RECORD_TYPES, ROUTE_TEXT } from "@/core/sachet-map";
import { DEMO_RECORD_LABEL, ESTIMATE_NOTICE, HAZARD_LABEL, RISK_LEVEL_META, VERIFICATION_LABEL, type RiskLevel } from "@/core/sachet";
import { classifyExposure, lineBBox, nearestOnRoute, round2, routeAreas, ROUTE_LIMITS, validateRoute, type ExposureClass, type LonLat } from "@/services/geo/spatial";
import { freshnessOf, usableAsCurrent } from "./freshness";
import { districts } from "./assess";
import { incidentViews, publicIncidentFilter } from "./records";
import type { ProvenanceRecord } from "@/core/provenance";

/**
 * Manual route exposure check (Prompt 4 §6, docs/sachet/LOCATION_AND_ROUTE_ASSESSMENT.md). Read-only: it
 * stores nothing. It never routes along roads and never says a route is safe. For each hazard it lists, kept
 * apart: mapped records near the line (with their location uncertainty), the latest stored district
 * assessments along the way, and stored inputs with their freshness.
 */

export class RouteError extends Error {
  constructor(public reason: string) {
    super(reason);
  }
}

export const ROUTE_HAZARDS = ["rain", "flood", "landslide", "air_quality", "fire", "wildlife"] as const;

export interface RouteRecord {
  id: string;
  title: string;
  recordType: string;
  recordTypeLabel: string;
  category: string;
  verification: string;
  verificationStatus: string;
  time: { label: string; iso: string };
  /** Rounded public location */
  lat: number;
  lon: number;
  precisionM: number | null;
  distanceKm: number;
  alongKm: number;
  exposure: Exclude<ExposureClass, "outside">;
  exposureText: string;
  area: string | null;
  source: { name: string; attribution: string };
  isDemo: boolean;
  demoLabel: string | null;
  historical: boolean;
}

export interface RouteDistrictAssessment {
  areaId: string;
  areaName: string;
  level: RiskLevel;
  levelLabel: string;
  assessedAt: string;
  validUntil: string;
  expired: boolean;
  assessmentId: string;
}

export interface RouteEvidence {
  id: string;
  areaName: string;
  indicator: string;
  kind: string;
  value: number | null;
  unit: string;
  validFrom: string;
  issuedAt: string | null;
  freshness: string;
  freshnessLabel: string;
  usableAsCurrent: boolean;
  source: string;
}

export type HazardStatus = "exposure_identified" | "nearby_context" | "no_records_in_sources" | "insufficient_data";

export interface RouteHazardSection {
  hazard: string;
  label: string;
  status: HazardStatus;
  summary: string;
  records: RouteRecord[];
  assessments: RouteDistrictAssessment[];
  notAssessed: string[];
  evidence: RouteEvidence[];
  missing: string[];
}

export interface RouteAssessment {
  method: string;
  overview: {
    lengthKm: number;
    points: number;
    bufferKm: number;
    nearbyKm: number;
    removedDuplicates: number;
    districts: { id: string | null; name: string | null; fromKm: number; toKm: number }[];
    kmOutsideKnownAreas: number;
    start: LonLat;
    end: LonLat;
  };
  overall: { status: "exposure_identified" | "no_records_in_buffer" | "insufficient_data"; text: string };
  hazards: RouteHazardSection[];
  unmappedRecords: { id: string; title: string; area: string; reason: string; isDemo: boolean }[];
  limitations: string[];
  comparison: { supported: false; reason: string };
  noGuarantee: string;
  notice: string;
  assessedAt: string;
  hasDemo: boolean;
}

const EXPOSURE_TEXT: Record<Exclude<ExposureClass, "outside">, string> = {
  within: "Inside the buffer around the route",
  possibly_within: "May be inside the buffer: the record's location is approximate",
  nearby: "Outside the buffer but nearby: context only",
};

const MISSING_BY_HAZARD: Record<string, string[]> = {
  rain: ["Station rainfall observations", "Official DHM warnings (not connected)"],
  flood: ["DHM river levels and flood warnings (not connected)"],
  landslide: ["Landslide susceptibility, slope and soil data", "Official landslide warnings"],
  air_quality: ["Monitoring-station readings (OpenAQ needs a key)"],
  fire: ["NASA FIRMS fire detections (no key configured)"],
  wildlife: ["Openly licensed wildlife-conflict datasets (only demo records are loaded)"],
};

export async function assessRoute(input: { coordinates: unknown; bufferKm?: number }, now = Date.now()): Promise<RouteAssessment> {
  const v = validateRoute(input.coordinates);
  if (!v.ok) throw new RouteError(v.reason);
  const route = v.coordinates;
  const bufferKm = Math.min(ROUTE_LIMITS.maxBufferKm, Math.max(ROUTE_LIMITS.minBufferKm, input.bufferKm ?? ROUTE_LIMITS.defaultBufferKm));
  const nearbyKm = Math.max(5, bufferKm * 3);

  const shapes = await districts();
  const runs = routeAreas(route, shapes, Math.min(0.5, Math.max(0.1, v.lengthKm / 400)));
  const crossedIds = [...new Set(runs.filter((r) => r.id).map((r) => r.id!))];
  if (!crossedIds.length) throw new RouteError("The route does not pass through any of Nepal's districts as Sachet knows them.");
  const kmOutside = runs.filter((r) => !r.id).reduce((a, r) => a + (r.toKm - r.fromKm), 0);
  const names = new Map(shapes.map((d) => [d.id, d.name]));

  const db = await getDb();
  // Incidents: a bounding-box pre-filter on the database, then exact distances to the line
  const bb = lineBBox(route, nearbyKm + 1);
  const near = await db
    .select()
    .from(t.incidents)
    .where(and(publicIncidentFilter(), gte(t.incidents.lon, bb[0]), gte(t.incidents.lat, bb[1]), lte(t.incidents.lon, bb[2]), lte(t.incidents.lat, bb[3])))
    .limit(2000);
  const areaOnly = await db
    .select()
    .from(t.incidents)
    .where(and(publicIncidentFilter(), inArray(t.incidents.areaId, crossedIds), sql`(${t.incidents.lat} is null or ${t.incidents.lon} is null)`))
    .limit(200);
  const views = await incidentViews(near);
  const records: (RouteRecord & { hazard: string })[] = [];
  for (const i of views) {
    const type = incidentRecordType(i);
    if (!type || i.location.lat === null || i.location.lon === null) continue;
    const n = nearestOnRoute({ lat: i.location.lat, lon: i.location.lon }, route);
    const precisionKm = (i.location.precisionM ?? 1000) / 1000;
    const exposure = classifyExposure(n.distanceKm, bufferKm, precisionKm, nearbyKm);
    if (exposure === "outside") continue;
    const when = incidentDate(i);
    records.push({
      id: i.id,
      hazard: CATEGORY_HAZARD[i.type] ?? "other_environmental",
      title: i.title,
      recordType: type,
      recordTypeLabel: MAP_RECORD_TYPES[type].label,
      category: i.type,
      verification: VERIFICATION_LABEL[i.verificationStatus] ?? i.verificationStatus,
      verificationStatus: i.verificationStatus,
      time: { label: when.label, iso: when.iso },
      lat: i.location.lat,
      lon: i.location.lon,
      precisionM: i.location.precisionM,
      distanceKm: round2(n.distanceKm),
      alongKm: round2(n.alongKm),
      exposure,
      exposureText: EXPOSURE_TEXT[exposure],
      area: i.area?.name ?? null,
      source: { name: i.source.name, attribution: i.source.attribution },
      isDemo: i.isDemo,
      demoLabel: i.isDemo ? DEMO_RECORD_LABEL : null,
      historical: type === "historical_record",
    });
  }
  records.sort((a, b) => a.alongKm - b.alongKm);

  // Latest stored assessment per crossed district and hazard (any point in the district), never recomputed here
  const assessed = await db
    .selectDistinctOn([t.riskAssessments.areaId, t.riskAssessments.hazardType])
    .from(t.riskAssessments)
    .where(inArray(t.riskAssessments.areaId, crossedIds))
    .orderBy(t.riskAssessments.areaId, t.riskAssessments.hazardType, t.riskAssessments.isDemo, desc(t.riskAssessments.assessedAt));
  // Stored inputs for the crossed districts, newest retrieval first, a few per district and indicator
  const ev = await db
    .select({ e: t.evidenceRecords, s: t.dataSources.name })
    .from(t.evidenceRecords)
    .innerJoin(t.dataSources, sql`${t.dataSources.id} = ${t.evidenceRecords.sourceId}`)
    .where(inArray(t.evidenceRecords.areaId, crossedIds))
    .orderBy(desc(t.evidenceRecords.retrievedAt), t.evidenceRecords.validFrom)
    .limit(300);

  const hazards: RouteHazardSection[] = ROUTE_HAZARDS.map((h) => {
    const recs = records.filter((r) => r.hazard === h);
    const asm = assessed
      .filter((a) => a.hazardType === h)
      .map((a) => {
        const level = a.level as RiskLevel;
        const validUntil = new Date(a.validUntil).toISOString();
        return {
          areaId: a.areaId!,
          areaName: names.get(a.areaId!) ?? "Unknown area",
          level,
          levelLabel: a.isDemo ? `${RISK_LEVEL_META[level].label} (DEMO example)` : RISK_LEVEL_META[level].label,
          assessedAt: new Date(a.assessedAt).toISOString(),
          validUntil,
          expired: Date.parse(validUntil) < now,
          assessmentId: a.id,
        };
      });
    const notAssessed = crossedIds.filter((id) => !asm.some((a) => a.areaId === id)).map((id) => names.get(id) ?? id);
    const seen = new Set<string>();
    const evidence: RouteEvidence[] = ev
      .filter(({ e }) => e.hazardType === h)
      .filter(({ e }) => {
        const k = `${e.areaId}|${e.indicator}|${e.kind}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .map(({ e, s }) => {
        const f = freshnessOf(e.record as ProvenanceRecord, now);
        return {
          id: e.id,
          areaName: names.get(e.areaId ?? "") ?? "Unknown area",
          indicator: e.indicator,
          kind: e.kind,
          value: e.value,
          unit: e.unit,
          validFrom: new Date(e.validFrom).toISOString(),
          issuedAt: e.issuedAt ? new Date(e.issuedAt).toISOString() : null,
          freshness: f,
          freshnessLabel: FRESHNESS_LABEL[f] ?? f,
          usableAsCurrent: usableAsCurrent(f) && !e.isDemo,
          source: e.isDemo ? `${s} (DEMO)` : s,
        };
      });
    const inBuffer = recs.filter((r) => r.exposure !== "nearby");
    const currentLevels = asm.filter((a) => !a.expired && a.level !== "insufficient_data");
    let status: HazardStatus;
    let summary: string;
    if (inBuffer.length) {
      status = "exposure_identified";
      const span = `${inBuffer[0].alongKm.toFixed(1)}${inBuffer.length > 1 ? `–${inBuffer.at(-1)!.alongKm.toFixed(1)}` : ""} km from the start`;
      const historical = inBuffer.filter((r) => r.historical).length;
      summary = `Potential exposure along part of the route: ${inBuffer.length} record${inBuffer.length === 1 ? "" : "s"} in or possibly in the ${bufferKm} km buffer, around ${span}.${historical ? ` ${historical} of them ${historical === 1 ? "is a historical record" : "are historical records"}: context, not a current event.` : ""}`;
    } else if (recs.length) {
      status = "nearby_context";
      summary = `${recs.length} record${recs.length === 1 ? "" : "s"} near the route but outside the buffer, shown as context only.`;
    } else if (!currentLevels.length && !evidence.some((e) => e.usableAsCurrent)) {
      status = "insufficient_data";
      summary = "Insufficient data: no mapped records near the route and no current assessment or input for the districts it crosses. That is not the same as low concern.";
    } else {
      status = "no_records_in_sources";
      summary = "No mapped records in Sachet's sources near this route. District assessments are listed below. That does not mean there is no hazard.";
    }
    return { hazard: h, label: HAZARD_LABEL[h] ?? h, status, summary, records: recs.map(({ hazard: _h, ...r }) => (void _h, r)), assessments: asm, notAssessed, evidence, missing: MISSING_BY_HAZARD[h] ?? [] };
  });

  const any = hazards.some((h) => h.status === "exposure_identified");
  const allInsufficient = hazards.every((h) => h.status === "insufficient_data");
  const overall = any
    ? { status: "exposure_identified" as const, text: ROUTE_TEXT.exposure }
    : allInsufficient
      ? { status: "insufficient_data" as const, text: ROUTE_TEXT.insufficient }
      : { status: "no_records_in_buffer" as const, text: ROUTE_TEXT.noneInBuffer };

  const limitations = [
    ROUTE_TEXT.method,
    ROUTE_TEXT.roads,
    `Records count as along the route when they are within ${bufferKm} km of the line you drew. Public incident locations are rounded to about 100 m, and each record's stated precision widens its distance range.`,
    "District assessments describe one representative point in each district (or a point someone checked), not every stretch of the route.",
    `Districts are found by sampling the line about every ${Math.min(0.5, Math.max(0.1, v.lengthKm / 400)).toFixed(1)} km, so a district crossed for a very short stretch can be missed.`,
    "Local-level (palika) and ward boundaries are not loaded, so the route is described by district only.",
    "Only one source per hazard is connected, so Sachet cannot cross-check sources or detect conflicting records yet.",
  ];
  if (kmOutside > 0.05) limitations.push(`About ${kmOutside.toFixed(1)} km of the route lies outside the district boundaries Sachet holds (indicative boundaries, not an official survey).`);

  return {
    method: ROUTE_TEXT.method,
    overview: {
      lengthKm: round2(v.lengthKm),
      points: route.length,
      bufferKm,
      nearbyKm,
      removedDuplicates: v.removedDuplicates,
      districts: runs,
      kmOutsideKnownAreas: round2(kmOutside),
      start: route[0],
      end: route.at(-1)!,
    },
    overall,
    hazards,
    unmappedRecords: (await incidentViews(areaOnly)).map((i) => ({ id: i.id, title: i.title, area: i.area?.name ?? "Unknown area", reason: "Location unavailable: recorded for a district the route crosses", isDemo: i.isDemo })),
    limitations,
    comparison: { supported: false, reason: ROUTE_TEXT.comparison },
    noGuarantee: ROUTE_TEXT.noGuarantee,
    notice: ESTIMATE_NOTICE,
    assessedAt: new Date(now).toISOString(),
    hasDemo: records.some((r) => r.isDemo) || assessed.some((a) => a.isDemo),
  };
}
