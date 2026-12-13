import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { ProvenanceRecord } from "@/core/provenance";
import { getIndicatorData, type IndicatorResult } from "@/services/climate";
import { inBBox, pointInGeometry, type Geometry } from "@/services/geo/geometry";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { freshnessOf } from "./freshness";
import { runEngine, summarise, type HazardAssessment, type PlaceSummary } from "./risk/engine";
import { CLIMATOLOGY } from "./risk/rules/flood";
import { RAIN_DAYS } from "./risk/rules/rain";
import type { EvidenceInput, IncidentInput } from "./risk/types";

/**
 * Place assessment: resolve a district or a point in Nepal, gather live inputs through the existing
 * adapter registry (cache, breaker, token bucket), fall back to the last stored real values when a
 * provider fails, run the risk engine, and store evidence and assessments.
 */

export class PlaceError extends Error {
  constructor(
    public status: 404 | 422,
    message: string,
  ) {
    super(message);
  }
}

export interface DistrictShape {
  id: string;
  name: string;
  geometry: Geometry;
  bbox: [number, number, number, number];
}
let districtCache: { at: number; list: DistrictShape[] } | null = null;

/** District shapes for spatial checks (cached for an hour). Shared with the route and map services. */
export async function districts(): Promise<DistrictShape[]> {
  if (districtCache && Date.now() - districtCache.at < 3600_000) return districtCache.list;
  const db = await getDb();
  const rows = await db.select().from(t.areas).where(eq(t.areas.level, "district"));
  const list = rows
    .filter((r) => r.geometry && r.minLon !== null)
    .map((r) => ({ id: r.id, name: r.name, geometry: r.geometry as Geometry, bbox: [r.minLon!, r.minLat!, r.maxLon!, r.maxLat!] as [number, number, number, number] }));
  districtCache = { at: Date.now(), list };
  return list;
}

export function districtAt(list: DistrictShape[], p: { lat: number; lon: number }): DistrictShape | null {
  return list.find((d) => inBBox(p, d.bbox) && pointInGeometry(p, d.geometry)) ?? null;
}

/** A point inside the area: the bbox centre if it falls inside, otherwise the first grid point that does. */
export function representativePoint(d: DistrictShape): { lat: number; lon: number } {
  const [w, s, e, n] = d.bbox;
  const c = { lat: +((s + n) / 2).toFixed(4), lon: +((w + e) / 2).toFixed(4) };
  if (pointInGeometry(c, d.geometry)) return c;
  for (let i = 1; i < 8; i++)
    for (let j = 1; j < 8; j++) {
      const p = { lat: +(s + ((n - s) * i) / 8).toFixed(4), lon: +(w + ((e - w) * j) / 8).toFixed(4) };
      if (pointInGeometry(p, d.geometry)) return p;
    }
  return c;
}

export interface ResolvedPlace {
  areaId: string;
  areaName: string;
  point: { lat: number; lon: number };
  /** "area": we chose a representative point; "point": the caller gave the coordinates */
  pointKind: "area" | "point";
}

export async function resolvePlace(q: { area?: string; lat?: number; lon?: number }): Promise<ResolvedPlace> {
  const list = await districts();
  if (q.area) {
    const d = list.find((x) => x.id === q.area);
    if (d) return { areaId: d.id, areaName: d.name, point: representativePoint(d), pointKind: "area" };
    const db = await getDb();
    const [row] = await db.select({ id: t.areas.id, level: t.areas.level }).from(t.areas).where(eq(t.areas.id, q.area)).limit(1);
    if (!row) throw new PlaceError(404, "No area with this id.");
    throw new PlaceError(422, `Assessments are made for districts or points. This area is a ${row.level}; pick a district inside it.`);
  }
  const p = { lat: q.lat!, lon: q.lon! };
  const d = districtAt(list, p);
  if (!d) throw new PlaceError(422, "This point is outside Nepal's districts as Sachet knows them. Sachet covers Nepal only.");
  return { areaId: d.id, areaName: d.name, point: p, pointKind: "point" };
}

// ---------- inputs ----------

export type InputStatus = "live" | "cached" | "unavailable";
export interface SourceOutcome {
  sourceId: string;
  indicator: string;
  status: InputStatus;
  records: number;
  /** Safe text: provider errors are already stripped of keys by the adapter layer */
  error?: string;
}

const HAZARD_OF: Record<string, string> = { precipitation_sum: "rain", river_discharge: "flood", pm25: "air_quality" };

async function cachedEvidence(areaId: string, indicator: string): Promise<ProvenanceRecord[]> {
  const db = await getDb();
  const rows = await db
    .select({ record: t.evidenceRecords.record })
    .from(t.evidenceRecords)
    .where(and(eq(t.evidenceRecords.areaId, areaId), eq(t.evidenceRecords.indicator, indicator), eq(t.evidenceRecords.isDemo, false)))
    .orderBy(desc(t.evidenceRecords.validFrom))
    .limit(16);
  return rows.map((r) => r.record as ProvenanceRecord);
}

async function liveOrCached(
  q: Parameters<typeof getIndicatorData>[0],
  areaId: string,
  sourceId: string,
): Promise<{ records: ProvenanceRecord[]; outcome: SourceOutcome; result?: IndicatorResult }> {
  const r = await getIndicatorData(q);
  if (r.status === "ok" && r.records.length) return { records: r.records, outcome: { sourceId: r.sourceId ?? sourceId, indicator: q.indicator, status: "live", records: r.records.length }, result: r };
  // A failed refresh never erases earlier data: fall back to the last real values we stored
  const cached = await cachedEvidence(areaId, q.indicator);
  return {
    records: cached,
    outcome: { sourceId, indicator: q.indicator, status: cached.length ? "cached" : "unavailable", records: cached.length, error: r.unavailableReason },
  };
}

async function incidentInputs(): Promise<IncidentInput[]> {
  const db = await getDb();
  const rows = await db
    .select({ i: t.incidents, source: t.dataSources.name })
    .from(t.incidents)
    .innerJoin(t.dataSources, eq(t.dataSources.id, t.incidents.sourceId))
    .where(eq(t.incidents.incidentType, "wildlife"));
  return rows.map(({ i, source }) => ({
    id: i.id,
    type: i.incidentType,
    origin: i.origin as IncidentInput["origin"],
    verificationStatus: i.verificationStatus,
    occurredAt: i.occurredAt ? new Date(i.occurredAt).toISOString() : null,
    reportedAt: new Date(i.reportedAt).toISOString(),
    lat: i.lat,
    lon: i.lon,
    sourceName: source,
    isDemo: i.isDemo,
  }));
}

const asInputs = (records: ProvenanceRecord[], now: number): EvidenceInput[] => records.map((record) => ({ record, freshness: freshnessOf(record, now), isDemo: false }));

// ---------- storage ----------

async function storeEvidence(records: ProvenanceRecord[], areaId: string): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (!records.length) return ids;
  const db = await getDb();
  for (const r of records) {
    const hazard = HAZARD_OF[r.indicator.code];
    if (!hazard || r.kind === "ai_interpretation") continue;
    const [row] = await db
      .insert(t.evidenceRecords)
      .values({
        id: randomUUID(),
        recordId: r.id,
        kind: r.kind,
        hazardType: hazard,
        indicator: r.indicator.code,
        value: r.value,
        unit: r.unit,
        areaId,
        lat: r.location.lat,
        lon: r.location.lon,
        validFrom: r.time.validFrom,
        validTo: r.time.validTo ?? null,
        issuedAt: r.time.issuedAt ?? null,
        retrievedAt: r.time.retrievedAt,
        sourceId: r.source.providerId,
        isDemo: false,
        isOfficialWarning: false,
        record: r,
      })
      // Same provider record (same place, variable and valid time): keep one row, refreshed to the latest retrieval
      .onConflictDoUpdate({ target: t.evidenceRecords.recordId, set: { value: r.value, retrievedAt: r.time.retrievedAt, issuedAt: r.time.issuedAt ?? null, record: r } })
      .returning({ id: t.evidenceRecords.id });
    ids.set(r.id, row.id);
  }
  return ids;
}

// ---------- the assessment ----------

export interface PlaceAssessment {
  place: ResolvedPlace;
  assessments: (HazardAssessment & { id: string | null })[];
  summary: PlaceSummary;
  inputs: SourceOutcome[];
}

export async function assessPlace(q: { area?: string; lat?: number; lon?: number }, opts: { now?: number; store?: boolean } = {}): Promise<PlaceAssessment> {
  const now = opts.now ?? Date.now();
  const place = await resolvePlace(q);
  const p = place.point;
  const [rain, discharge, pm25, clim, incidents] = await Promise.all([
    liveOrCached({ indicator: "precipitation_sum", mode: "forecast", lat: p.lat, lon: p.lon, days: RAIN_DAYS }, place.areaId, "open-meteo"),
    liveOrCached({ indicator: "river_discharge", mode: "forecast", lat: p.lat, lon: p.lon, days: 7 }, place.areaId, "open-meteo-flood"),
    liveOrCached({ indicator: "pm25", mode: "current", lat: p.lat, lon: p.lon }, place.areaId, "open-meteo-air-quality"),
    getIndicatorData({ indicator: "river_discharge", mode: "series", lat: p.lat, lon: p.lon, from: CLIMATOLOGY.from, to: CLIMATOLOGY.to }),
    incidentInputs(),
  ]);
  const climatology = clim.status === "ok" ? clim.records.map((r) => r.value).filter((v): v is number => v !== null) : null;
  const engineOut = runEngine(
    { rain: asInputs(rain.records, now), discharge: asInputs(discharge.records, now), climatology, pm25: asInputs(pm25.records, now), incidents },
    { now, point: p, areaName: place.pointKind === "point" ? `the point ${p.lat.toFixed(3)}, ${p.lon.toFixed(3)} in ${place.areaName}` : place.areaName },
  );
  const inputs: SourceOutcome[] = [
    rain.outcome,
    discharge.outcome,
    pm25.outcome,
    { sourceId: "open-meteo-flood", indicator: "river_discharge (1991–2020 record)", status: clim.status === "ok" ? "live" : "unavailable", records: climatology?.length ?? 0, error: clim.unavailableReason },
  ];

  let ids: (string | null)[] = engineOut.map(() => null);
  if (opts.store !== false) {
    const live = [...(rain.outcome.status === "live" ? rain.records : []), ...(discharge.outcome.status === "live" ? discharge.records : []), ...(pm25.outcome.status === "live" ? pm25.records : [])];
    const evidenceIds = await storeEvidence(live, place.areaId);
    const db = await getDb();
    ids = [];
    for (const a of engineOut) {
      const id = randomUUID();
      await db.insert(t.riskAssessments).values({
        id,
        areaId: place.areaId,
        lat: p.lat,
        lon: p.lon,
        hazardType: a.hazard,
        level: a.level,
        ruleSet: a.ruleSet,
        ruleVersion: a.ruleVersion,
        contributingFactors: a.factors,
        evidenceIds: a.factors.map((f) => (f.ref ? evidenceIds.get(f.ref) : undefined)).filter(Boolean),
        missingInputs: a.missing,
        confidence: a.confidence,
        confidenceReason: a.confidenceReason,
        explanation: a.explanation,
        assessedAt: a.assessedAt,
        validUntil: a.validUntil,
        isDemo: a.isDemo,
      });
      ids.push(id);
    }
  }
  return { place, assessments: engineOut.map((a, i) => ({ ...a, id: ids[i] })), summary: summarise(engineOut), inputs };
}

// ---------- ingestion ----------

export interface IngestResult {
  runId: string;
  areas: { areaId: string; areaName: string; summary: string }[];
  sources: { sourceId: string; status: "ok" | "partial" | "failed"; records: number; error?: string }[];
}

/**
 * Ingests and assesses the given districts (default: the worked example and the second seeded district).
 * Writes one ingestion_runs row per source. Repeating it adds no duplicate evidence (record_id is unique).
 */
export async function ingest(areaIds: string[], now = Date.now()): Promise<IngestResult> {
  const startedAt = new Date(now).toISOString();
  const per = new Map<string, { ok: number; failed: number; records: number; errors: string[] }>();
  const areas: IngestResult["areas"] = [];
  for (const areaId of areaIds) {
    const r = await assessPlace({ area: areaId }, { now });
    areas.push({ areaId, areaName: r.place.areaName, summary: r.summary.text });
    for (const o of r.inputs) {
      const s = per.get(o.sourceId) ?? { ok: 0, failed: 0, records: 0, errors: [] };
      if (o.status === "live") {
        s.ok++;
        s.records += o.records;
      } else {
        s.failed++;
        if (o.error) s.errors.push(o.error);
      }
      per.set(o.sourceId, s);
    }
  }
  const db = await getDb();
  const finishedAt = new Date().toISOString();
  const sources: IngestResult["sources"] = [];
  for (const [sourceId, s] of per) {
    const status = s.failed === 0 ? "ok" : s.ok === 0 ? "failed" : "partial";
    const error = s.errors.length ? [...new Set(s.errors)].join(" | ").replace(/(key|token|secret)=[^&\s]+/gi, "$1=***").slice(0, 500) : undefined;
    await db.insert(t.ingestionRuns).values({ id: randomUUID(), sourceId, startedAt, finishedAt, status, records: s.records, errorSummary: error ?? null });
    sources.push({ sourceId, status, records: s.records, error });
  }
  return { runId: startedAt, areas, sources };
}

export async function defaultIngestAreas(): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select({ id: t.areas.id }).from(t.areas).where(inArray(t.areas.slug, ["np-district-chitwan", "np-district-kathmandu"]));
  return rows.map((r) => r.id);
}
