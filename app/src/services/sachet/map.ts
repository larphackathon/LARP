import "server-only";
import { and, asc, desc, eq, gte, inArray, lte, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { categoriesFor } from "@/core/sachet-map";
import { ESTIMATE_NOTICE, RISK_ORDER, type RiskLevel } from "@/core/sachet";
import type { BBox } from "@/services/geo/geometry";
import { districts, representativePoint } from "./assess";
import { incidentViews, listEvidence, publicIncidentFilter, type EvidenceView, type IncidentView } from "./records";

/**
 * Read services for the hazard map, place panel and timeline (Prompt 4). Public reads only, with the same
 * rules as records.ts: verified, historical and labelled demo incidents; locations rounded to ~100 m.
 * Spatial filters are plain bounding boxes on lat/lon columns (no PostGIS in the MVP, ARCHITECTURE D4).
 */

export interface IncidentFilter {
  area?: string;
  bbox?: BBox;
  /** Event-date window (occurred_at, or reported_at when the event date was not recorded) */
  from?: string;
  to?: string;
  hazard?: string;
  type?: string;
  status?: string;
  origin?: string;
  source?: string;
  limit: number;
  offset?: number;
}

/** The date a record is placed at on a timeline: the event date when known, otherwise the report date. */
const eventDate = sql`coalesce(${t.incidents.occurredAt}, ${t.incidents.reportedAt})`;

export function incidentWhere(q: Omit<IncidentFilter, "limit" | "offset">): SQL | undefined {
  const cats = q.hazard ? categoriesFor(q.hazard) : null;
  return and(
    publicIncidentFilter(),
    q.area ? eq(t.incidents.areaId, q.area) : undefined,
    q.bbox ? and(gte(t.incidents.lon, q.bbox[0]), gte(t.incidents.lat, q.bbox[1]), lte(t.incidents.lon, q.bbox[2]), lte(t.incidents.lat, q.bbox[3])) : undefined,
    q.from ? sql`${eventDate} >= ${q.from}` : undefined,
    q.to ? sql`${eventDate} <= ${q.to}` : undefined,
    cats ? (cats.length ? inArray(t.incidents.incidentType, cats) : sql`false`) : undefined,
    q.type ? eq(t.incidents.incidentType, q.type) : undefined,
    q.status ? eq(t.incidents.verificationStatus, q.status) : undefined,
    q.origin ? eq(t.incidents.origin, q.origin) : undefined,
    q.source ? eq(t.incidents.sourceId, q.source) : undefined,
  );
}

/** Filtered incidents, newest event first, with the total count so lists can page. */
export async function findIncidents(q: IncidentFilter): Promise<{ total: number; incidents: IncidentView[] }> {
  const db = await getDb();
  const where = incidentWhere(q);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.incidents).where(where);
  const rows = await db
    .select()
    .from(t.incidents)
    .where(where)
    .orderBy(desc(eventDate), asc(t.incidents.id))
    .limit(q.limit)
    .offset(q.offset ?? 0);
  return { total: n, incidents: await incidentViews(rows) };
}

/**
 * The latest stored evidence per area, indicator and kind inside a bounding box: one marker per input, not
 * every forecast day. Grid-cell values sit at the point they were requested for.
 */
export async function evidenceInView(q: { bbox?: BBox; hazard?: string; limit: number }, now = Date.now()): Promise<EvidenceView[]> {
  const db = await getDb();
  const rows = await db
    .selectDistinctOn([t.evidenceRecords.areaId, t.evidenceRecords.indicator, t.evidenceRecords.kind, t.evidenceRecords.isDemo], { id: t.evidenceRecords.id })
    .from(t.evidenceRecords)
    .where(
      and(
        q.hazard ? eq(t.evidenceRecords.hazardType, q.hazard) : undefined,
        q.bbox
          ? and(gte(t.evidenceRecords.lon, q.bbox[0]), gte(t.evidenceRecords.lat, q.bbox[1]), lte(t.evidenceRecords.lon, q.bbox[2]), lte(t.evidenceRecords.lat, q.bbox[3]))
          : undefined,
      ),
    )
    .orderBy(t.evidenceRecords.areaId, t.evidenceRecords.indicator, t.evidenceRecords.kind, t.evidenceRecords.isDemo, desc(t.evidenceRecords.retrievedAt), asc(t.evidenceRecords.validFrom))
    .limit(q.limit);
  if (!rows.length) return [];
  const ids = new Set(rows.map((r) => r.id));
  // listEvidence builds the full view (source, freshness, provenance record); filter it to the chosen rows
  const views = await listEvidence({ hazard: q.hazard, limit: 1000 }, now);
  return views.filter((v) => ids.has(v.id));
}

// ---------- risk by district ----------

export type DistrictRiskState = "assessed" | "expired" | "not_assessed";

export interface DistrictRisk {
  areaId: string;
  name: string;
  state: DistrictRiskState;
  /** Highest level among current (unexpired) assessments with a level; null when none has one */
  highest: RiskLevel | null;
  drivers: string[];
  insufficient: string[];
  assessedAt: string | null;
  validUntil: string | null;
}

export interface DistrictRiskLayer {
  generatedAt: string;
  notice: string;
  basis: string;
  counts: Record<DistrictRiskState, number> & { byLevel: Record<string, number> };
  districts: DistrictRisk[];
}

/**
 * Latest stored assessment per district and hazard, made for the district's representative point (so a
 * check at one village never colours the whole district). Demo assessments are not drawn. A district with no
 * current assessment is "not assessed", never "low".
 */
export async function districtRiskLayer(now = Date.now()): Promise<DistrictRiskLayer> {
  const db = await getDb();
  const shapes = await districts();
  const rep = new Map(shapes.map((d) => [d.id, representativePoint(d)]));
  const rows = await db
    .selectDistinctOn([t.riskAssessments.areaId, t.riskAssessments.hazardType])
    .from(t.riskAssessments)
    .where(and(eq(t.riskAssessments.isDemo, false), sql`${t.riskAssessments.areaId} is not null`, sql`${t.riskAssessments.lat} is not null`))
    .orderBy(t.riskAssessments.areaId, t.riskAssessments.hazardType, desc(t.riskAssessments.assessedAt))
    .limit(5000);
  const byArea = new Map<string, typeof rows>();
  for (const r of rows) {
    const p = rep.get(r.areaId!);
    if (!p || Math.abs(p.lat - r.lat!) > 1e-4 || Math.abs(p.lon - r.lon!) > 1e-4) continue;
    byArea.set(r.areaId!, [...(byArea.get(r.areaId!) ?? []), r]);
  }
  const list: DistrictRisk[] = shapes
    .map((d) => {
      const mine = byArea.get(d.id) ?? [];
      if (!mine.length) return { areaId: d.id, name: d.name, state: "not_assessed" as const, highest: null, drivers: [], insufficient: [], assessedAt: null, validUntil: null };
      const current = mine.filter((r) => Date.parse(r.validUntil) > now);
      const latest = mine.reduce((a, b) => (Date.parse(a.assessedAt) > Date.parse(b.assessedAt) ? a : b));
      if (!current.length)
        return { areaId: d.id, name: d.name, state: "expired" as const, highest: null, drivers: [], insufficient: [], assessedAt: new Date(latest.assessedAt).toISOString(), validUntil: new Date(latest.validUntil).toISOString() };
      const leveled = current.filter((r) => r.level !== "insufficient_data");
      const highest = (RISK_ORDER.find((l) => l !== "insufficient_data" && leveled.some((r) => r.level === l)) ?? null) as RiskLevel | null;
      const soonest = current.reduce((a, b) => (Date.parse(a.validUntil) < Date.parse(b.validUntil) ? a : b));
      return {
        areaId: d.id,
        name: d.name,
        state: "assessed" as const,
        highest,
        drivers: highest ? leveled.filter((r) => r.level === highest).map((r) => r.hazardType) : [],
        insufficient: current.filter((r) => r.level === "insufficient_data").map((r) => r.hazardType),
        assessedAt: new Date(latest.assessedAt).toISOString(),
        validUntil: new Date(soonest.validUntil).toISOString(),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const counts = { assessed: 0, expired: 0, not_assessed: 0, byLevel: {} as Record<string, number> };
  for (const d of list) {
    counts[d.state]++;
    if (d.state === "assessed") {
      const k = d.highest ?? "insufficient_data";
      counts.byLevel[k] = (counts.byLevel[k] ?? 0) + 1;
    }
  }
  return {
    generatedAt: new Date(now).toISOString(),
    notice: ESTIMATE_NOTICE,
    basis: "Highest current level among the hazards assessed at each district's representative point. Levels are not averaged. Districts nobody has checked yet are not assessed, which is not low concern.",
    counts,
    districts: list,
  };
}

export async function districtRiskFor(areaId: string, now = Date.now()): Promise<DistrictRisk | null> {
  return (await districtRiskLayer(now)).districts.find((d) => d.areaId === areaId) ?? null;
}
