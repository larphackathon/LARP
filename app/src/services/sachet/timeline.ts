import "server-only";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { CATEGORY_HAZARD, evidenceRecordType, FRESHNESS_LABEL, incidentDate, incidentRecordType, MAP_RECORD_TYPES } from "@/core/sachet-map";
import { DEMO_RECORD_LABEL, DEMO_VALUE_LABEL, ESTIMATE_NOTICE, HAZARD_LABEL, REPORT_CATEGORY_LABEL, RISK_LEVEL_META, VERIFICATION_LABEL, type RiskLevel } from "@/core/sachet";
import { freshnessOf } from "./freshness";
import { areaNames } from "./areas";
import { findIncidents } from "./map";
import type { ProvenanceRecord } from "@/core/provenance";

/**
 * Incident and information timeline (Prompt 4 §9). One list of three record families, each placed at the
 * time that is right for it and labelled with which time that is:
 * - incidents at their event date, or their report date when the event date was not recorded (never a
 *   publication date presented as the event date);
 * - forecasts at their issue time, observations and model values at their valid time;
 * - assessments at the time they were made.
 * Duplicate reports are not shown (the public filter excludes them), so one incident is one item.
 */

export type TimelineFamily = "incident" | "evidence" | "assessment";

export interface TimelineItem {
  id: string;
  family: TimelineFamily;
  recordType: string;
  recordTypeLabel: string;
  at: string;
  atLabel: string;
  /** Second time worth showing (report date of an incident, valid time of a forecast) */
  secondary: { label: string; iso: string } | null;
  title: string;
  detail: string;
  hazard: string;
  hazardLabel: string;
  area: { id: string; name: string } | null;
  source: { id: string; name: string; attribution: string };
  verification: string | null;
  freshness: string | null;
  level: RiskLevel | null;
  isDemo: boolean;
  demoLabel: string | null;
  notice: string | null;
}

export interface TimelineQuery {
  area?: string;
  hazard?: string;
  from?: string;
  to?: string;
  family?: TimelineFamily;
  status?: string;
  source?: string;
  limit: number;
  offset: number;
}

const iso = (s: string | null) => (s ? new Date(s).toISOString() : null);

async function incidentItems(q: TimelineQuery, take: number): Promise<{ total: number; items: TimelineItem[] }> {
  const { total, incidents } = await findIncidents({ area: q.area, hazard: q.hazard, from: q.from, to: q.to, status: q.status, source: q.source, limit: take });
  return {
    total,
    items: incidents.flatMap((i) => {
      const type = incidentRecordType(i);
      if (!type) return [];
      const when = incidentDate(i);
      const hazard = CATEGORY_HAZARD[i.type] ?? "other_environmental";
      return [
        {
          id: i.id,
          family: "incident" as const,
          recordType: type,
          recordTypeLabel: MAP_RECORD_TYPES[type].label,
          at: when.iso,
          atLabel: when.label,
          secondary: when.eventDateKnown ? { label: "Reported", iso: i.reportedAt } : null,
          title: i.title,
          detail: i.description,
          hazard,
          hazardLabel: REPORT_CATEGORY_LABEL[i.type] ?? i.type,
          area: i.area,
          source: { id: i.source.id, name: i.source.name, attribution: i.source.attribution },
          verification: VERIFICATION_LABEL[i.verificationStatus] ?? i.verificationStatus,
          freshness: null,
          level: null,
          isDemo: i.isDemo,
          demoLabel: i.isDemo ? DEMO_RECORD_LABEL : null,
          notice: type === "historical_record" ? "Historical record: context, not a current event." : null,
        },
      ];
    }),
  };
}

/** Time an evidence record sits at: issue time for forecasts, valid time otherwise. */
const evidenceTime = sql`case when ${t.evidenceRecords.kind} = 'forecast' then coalesce(${t.evidenceRecords.issuedAt}, ${t.evidenceRecords.retrievedAt}) else ${t.evidenceRecords.validFrom} end`;

async function evidenceItems(q: TimelineQuery, take: number, now: number): Promise<{ total: number; items: TimelineItem[] }> {
  if (q.status) return { total: 0, items: [] }; // verification applies to incidents only
  const db = await getDb();
  const where = and(
    q.area ? eq(t.evidenceRecords.areaId, q.area) : undefined,
    q.hazard ? eq(t.evidenceRecords.hazardType, q.hazard) : undefined,
    q.source ? eq(t.evidenceRecords.sourceId, q.source) : undefined,
    q.from ? sql`${evidenceTime} >= ${q.from}` : undefined,
    q.to ? sql`${evidenceTime} <= ${q.to}` : undefined,
  );
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.evidenceRecords).where(where);
  const rows = await db
    .select({ e: t.evidenceRecords, s: t.dataSources })
    .from(t.evidenceRecords)
    .innerJoin(t.dataSources, eq(t.dataSources.id, t.evidenceRecords.sourceId))
    .where(where)
    .orderBy(desc(evidenceTime))
    .limit(take);
  const names = await areaNames();
  return {
    total: n,
    items: rows.map(({ e, s }) => {
      const record = e.record as ProvenanceRecord;
      const type = evidenceRecordType(e);
      const forecast = e.kind === "forecast";
      const f = freshnessOf(record, now);
      return {
        id: e.id,
        family: "evidence" as const,
        recordType: type,
        recordTypeLabel: MAP_RECORD_TYPES[type].label,
        at: forecast ? iso(e.issuedAt ?? e.retrievedAt)! : iso(e.validFrom)!,
        atLabel: forecast ? (e.issuedAt ? "Forecast issued" : "Forecast retrieved (issue time not given)") : e.kind === "observed" ? "Observed" : "Model valid time",
        secondary: forecast ? { label: "Forecast for", iso: iso(e.validFrom)! } : { label: "Retrieved", iso: iso(e.retrievedAt)! },
        title: `${record.indicator.name}: ${e.value === null ? "unavailable" : `${Math.round(e.value * 100) / 100} ${e.unit}`}`,
        detail: record.location.name ?? "",
        hazard: e.hazardType,
        hazardLabel: HAZARD_LABEL[e.hazardType] ?? e.hazardType,
        area: e.areaId ? { id: e.areaId, name: names.get(e.areaId) ?? "Unknown area" } : null,
        source: { id: s.id, name: s.name, attribution: record.source.attribution },
        verification: null,
        freshness: FRESHNESS_LABEL[f] ?? f,
        level: null,
        isDemo: e.isDemo,
        demoLabel: e.isDemo ? DEMO_VALUE_LABEL : null,
        notice: null,
      };
    }),
  };
}

async function assessmentItems(q: TimelineQuery, take: number, now: number): Promise<{ total: number; items: TimelineItem[] }> {
  if (q.status || q.source) return { total: 0, items: [] };
  const db = await getDb();
  const where = and(
    q.area ? eq(t.riskAssessments.areaId, q.area) : undefined,
    q.hazard ? eq(t.riskAssessments.hazardType, q.hazard) : undefined,
    q.from ? gte(t.riskAssessments.assessedAt, q.from) : undefined,
    q.to ? lte(t.riskAssessments.assessedAt, q.to) : undefined,
  );
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.riskAssessments).where(where);
  const rows = await db.select().from(t.riskAssessments).where(where).orderBy(desc(t.riskAssessments.assessedAt)).limit(take);
  const names = await areaNames();
  return {
    total: n,
    items: rows.map((r) => {
      const level = r.level as RiskLevel;
      const expired = Date.parse(iso(r.validUntil)!) < now;
      return {
        id: r.id,
        family: "assessment" as const,
        recordType: "assessment",
        recordTypeLabel: "Sachet assessment",
        at: iso(r.assessedAt)!,
        atLabel: "Assessed",
        secondary: { label: expired ? "Expired" : "Valid until", iso: iso(r.validUntil)! },
        title: `${HAZARD_LABEL[r.hazardType] ?? r.hazardType}: ${RISK_LEVEL_META[level]?.label ?? level}`,
        detail: r.explanation,
        hazard: r.hazardType,
        hazardLabel: HAZARD_LABEL[r.hazardType] ?? r.hazardType,
        area: r.areaId ? { id: r.areaId, name: names.get(r.areaId) ?? "Unknown area" } : null,
        source: { id: `${r.ruleSet}@${r.ruleVersion}`, name: `Rules ${r.ruleSet} v${r.ruleVersion}`, attribution: ESTIMATE_NOTICE },
        verification: null,
        freshness: expired ? "Assessment expired" : null,
        level,
        isDemo: r.isDemo,
        demoLabel: r.isDemo ? DEMO_RECORD_LABEL : null,
        notice: ESTIMATE_NOTICE,
      };
    }),
  };
}

/**
 * Merged timeline, newest first. Each family is fetched up to offset + limit and merged, so paging is exact
 * for the first 1,000 items (the API caps offset + limit there).
 */
export async function timeline(q: TimelineQuery, now = Date.now()): Promise<{ total: number; items: TimelineItem[]; counts: Record<TimelineFamily, number> }> {
  const take = q.offset + q.limit;
  const empty = { total: 0, items: [] as TimelineItem[] };
  const [inc, ev, as] = await Promise.all([
    !q.family || q.family === "incident" ? incidentItems(q, take) : empty,
    !q.family || q.family === "evidence" ? evidenceItems(q, take, now) : empty,
    !q.family || q.family === "assessment" ? assessmentItems(q, take, now) : empty,
  ]);
  const merged = [...inc.items, ...ev.items, ...as.items].sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
  return {
    total: inc.total + ev.total + as.total,
    items: merged.slice(q.offset, q.offset + q.limit),
    counts: { incident: inc.total, evidence: ev.total, assessment: as.total },
  };
}
