import "server-only";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { isStale } from "@/core/validation";
import { healthOf } from "@/adapters/registry";
import { freshnessOf, type Freshness } from "./freshness";
import type { ProvenanceRecord } from "@/core/provenance";
import { ALERT_DEMO_NOTICE, DEMO_RECORD_LABEL, ESTIMATE_NOTICE, RISK_ORDER, type RiskLevel } from "@/core/sachet";
import { areaNames } from "./areas";

/**
 * Read services behind /api/sachet/*. Public reads only: Prompt 5 adds sessions and authorize().
 *
 * Until then the public rules are the viewer column of the role matrix (ARCHITECTURE §8): verified
 * and historical incidents, rounded locations, no reporter identity. The one exception is fictional
 * DEMO reports, which are shown with their unverified label so the interface can be judged. Real
 * community reports stay hidden from public reads until verified.
 */

export const iso = (s: string | null): string | null => (s ? new Date(s).toISOString() : null);
/** About 100 m: public views never show a report's exact point (ARCHITECTURE §8). */
const round3 = (n: number | null) => (n === null ? null : Math.round(n * 1000) / 1000);

// ---------- incidents ----------

export interface IncidentView {
  id: string;
  type: string;
  title: string;
  description: string;
  origin: string;
  verificationStatus: string;
  occurredAt: string | null;
  reportedAt: string;
  location: { lat: number | null; lon: number | null; precisionM: number | null; rounded: true };
  area: { id: string; name: string } | null;
  species: string | null;
  severityReported: string;
  source: { id: string; name: string; attribution: string; connection: string };
  isDemo: boolean;
  demoLabel: string | null;
  verification: { decision: string; reason: string; decidedAt: string; verifier: string } | null;
}

export interface IncidentQuery {
  area?: string;
  type?: string;
  status?: string;
  limit: number;
}

/**
 * Public rule: verified records, dataset records, and the fictional seed examples (origin "demo"). Reports
 * typed into the prototype (origin "community_report") stay hidden until a verifier decides (Prompt 5).
 */
export function publicIncidentFilter() {
  return or(inArray(t.incidents.verificationStatus, ["verified"]), inArray(t.incidents.origin, ["historical_dataset", "curated"]), and(eq(t.incidents.isDemo, true), eq(t.incidents.origin, "demo")));
}

export async function incidentViews(rows: (typeof t.incidents.$inferSelect)[]): Promise<IncidentView[]> {
  if (!rows.length) return [];
  const db = await getDb();
  const names = await areaNames();
  const sources = new Map((await db.select().from(t.dataSources)).map((s) => [s.id, s]));
  const ver = await db
    .select({ v: t.verificationRecords, verifier: t.users.displayName })
    .from(t.verificationRecords)
    .innerJoin(t.users, eq(t.users.id, t.verificationRecords.verifierId))
    .where(inArray(t.verificationRecords.incidentId, rows.map((r) => r.id)))
    .orderBy(desc(t.verificationRecords.decidedAt));
  const latest = new Map<string, (typeof ver)[number]>();
  for (const v of ver) if (!latest.has(v.v.incidentId)) latest.set(v.v.incidentId, v);
  return rows.map((r) => {
    const s = sources.get(r.sourceId)!;
    const v = latest.get(r.id);
    return {
      id: r.id,
      type: r.incidentType,
      title: r.title,
      description: r.description,
      origin: r.origin,
      verificationStatus: r.verificationStatus,
      occurredAt: iso(r.occurredAt),
      reportedAt: iso(r.reportedAt)!,
      location: { lat: round3(r.lat), lon: round3(r.lon), precisionM: r.locationPrecisionM === null ? null : Math.max(r.locationPrecisionM, 100), rounded: true },
      area: r.areaId ? { id: r.areaId, name: names.get(r.areaId) ?? "Unknown area" } : null,
      species: r.species,
      severityReported: r.severityReported,
      source: { id: s.id, name: s.name, attribution: s.attribution, connection: s.connection },
      isDemo: r.isDemo,
      demoLabel: r.isDemo ? DEMO_RECORD_LABEL : null,
      verification: v ? { decision: v.v.decision, reason: v.v.reason, decidedAt: iso(v.v.decidedAt)!, verifier: v.verifier } : null,
    };
  });
}

export async function listIncidents(q: IncidentQuery): Promise<IncidentView[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(t.incidents)
    .where(
      and(
        publicIncidentFilter(),
        q.area ? eq(t.incidents.areaId, q.area) : undefined,
        q.type ? eq(t.incidents.incidentType, q.type) : undefined,
        q.status ? eq(t.incidents.verificationStatus, q.status) : undefined,
      ),
    )
    .orderBy(desc(t.incidents.reportedAt))
    .limit(q.limit);
  return incidentViews(rows);
}

export async function getIncident(id: string): Promise<IncidentView | null> {
  const db = await getDb();
  const rows = await db.select().from(t.incidents).where(and(eq(t.incidents.id, id), publicIncidentFilter())).limit(1);
  return (await incidentViews(rows))[0] ?? null;
}

// ---------- alerts ----------

export interface AlertView {
  id: string;
  hazardType: string;
  tier: string;
  title: string;
  message: string;
  state: string;
  author: string;
  approver: string | null;
  approvedAt: string | null;
  effectiveAt: string | null;
  expiresAt: string;
  clearedAt: string | null;
  supersedesId: string | null;
  // Prompt 5 governance fields
  submittedAt: string | null;
  rejectedAt: string | null;
  decisionReason: string | null;
  cancelledAt: string | null;
  clearedReason: string | null;
  expiredAt: string | null;
  contentHash: string | null;
  createdAt: string;
  targets: { id: string; name: string }[];
  evidence: { incidentId: string | null; riskAssessmentId: string | null; evidenceRecordId: string | null }[];
  isDemo: true;
  notice: string;
}

/** Alert states anyone may see (ARCHITECTURE §8 viewer column): active demo alerts and their history. */
export const PUBLIC_ALERT_STATES = ["active", "expired", "cleared"] as const;

export async function listAlerts(q: { state?: string; states?: readonly string[]; limit: number }): Promise<AlertView[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(t.alerts)
    .where(and(q.state ? eq(t.alerts.state, q.state) : undefined, q.states ? inArray(t.alerts.state, [...q.states]) : undefined))
    .orderBy(desc(t.alerts.createdAt))
    .limit(q.limit);
  return alertViews(rows);
}

export async function alertViewsOf(rows: (typeof t.alerts.$inferSelect)[]): Promise<AlertView[]> {
  return alertViews(rows);
}

export async function getAlert(id: string): Promise<AlertView | null> {
  const db = await getDb();
  const rows = await db.select().from(t.alerts).where(eq(t.alerts.id, id)).limit(1);
  return (await alertViews(rows))[0] ?? null;
}

async function alertViews(rows: (typeof t.alerts.$inferSelect)[]): Promise<AlertView[]> {
  if (!rows.length) return [];
  const db = await getDb();
  const ids = rows.map((r) => r.id);
  const names = await areaNames();
  const users = new Map((await db.select({ id: t.users.id, name: t.users.displayName }).from(t.users)).map((u) => [u.id, u.name]));
  const targets = await db.select().from(t.alertTargets).where(inArray(t.alertTargets.alertId, ids));
  const evidence = await db.select().from(t.alertEvidence).where(inArray(t.alertEvidence.alertId, ids));
  return rows.map((r) => ({
    id: r.id,
    hazardType: r.hazardType,
    tier: r.tier,
    title: r.title,
    message: r.message,
    state: r.state,
    author: users.get(r.authorId) ?? "Unknown",
    approver: r.approverId ? (users.get(r.approverId) ?? "Unknown") : null,
    approvedAt: iso(r.approvedAt),
    effectiveAt: iso(r.effectiveAt),
    expiresAt: iso(r.expiresAt)!,
    clearedAt: iso(r.clearedAt),
    supersedesId: r.supersedesId,
    submittedAt: iso(r.submittedAt),
    rejectedAt: iso(r.rejectedAt),
    decisionReason: r.decisionReason,
    cancelledAt: iso(r.cancelledAt),
    clearedReason: r.clearedReason,
    expiredAt: iso(r.expiredAt),
    contentHash: r.contentHash,
    createdAt: iso(r.createdAt)!,
    targets: targets.filter((x) => x.alertId === r.id).map((x) => ({ id: x.areaId, name: names.get(x.areaId) ?? "Unknown area" })),
    evidence: evidence.filter((x) => x.alertId === r.id).map((x) => ({ incidentId: x.incidentId, riskAssessmentId: x.riskAssessmentId, evidenceRecordId: x.evidenceRecordId })),
    isDemo: true,
    notice: ALERT_DEMO_NOTICE,
  }));
}

// ---------- evidence ----------

export interface EvidenceView {
  id: string;
  kind: string;
  hazardType: string;
  indicator: string;
  value: number | null;
  unit: string;
  area: { id: string; name: string } | null;
  validFrom: string;
  validTo: string | null;
  issuedAt: string | null;
  retrievedAt: string;
  stale: boolean;
  freshness: Freshness;
  /** live: fetched from a provider by Sachet; demo: fictional seed value */
  category: "live" | "demo";
  isDemo: boolean;
  isOfficialWarning: boolean;
  source: { id: string; name: string; attribution: string; connection: string };
  record: ProvenanceRecord;
}

export async function listEvidence(q: { area?: string; hazard?: string; kind?: string; source?: string; limit: number; offset?: number }, now = Date.now()): Promise<EvidenceView[]> {
  const db = await getDb();
  const rows = await db
    .select({ e: t.evidenceRecords, s: t.dataSources })
    .from(t.evidenceRecords)
    .innerJoin(t.dataSources, eq(t.dataSources.id, t.evidenceRecords.sourceId))
    .where(
      and(
        q.area ? eq(t.evidenceRecords.areaId, q.area) : undefined,
        q.hazard ? eq(t.evidenceRecords.hazardType, q.hazard) : undefined,
        q.kind ? eq(t.evidenceRecords.kind, q.kind) : undefined,
        q.source ? eq(t.evidenceRecords.sourceId, q.source) : undefined,
      ),
    )
    .orderBy(desc(t.evidenceRecords.validFrom))
    .limit(q.limit)
    .offset(q.offset ?? 0);
  const names = await areaNames();
  return rows.map(({ e, s }) => {
    const record = e.record as ProvenanceRecord;
    return {
      id: e.id,
      kind: e.kind,
      hazardType: e.hazardType,
      indicator: e.indicator,
      value: e.value,
      unit: e.unit,
      area: e.areaId ? { id: e.areaId, name: names.get(e.areaId) ?? "Unknown area" } : null,
      validFrom: iso(e.validFrom)!,
      validTo: iso(e.validTo),
      issuedAt: iso(e.issuedAt),
      retrievedAt: iso(e.retrievedAt)!,
      stale: isStale(record, now),
      freshness: freshnessOf(record, now),
      category: e.isDemo ? ("demo" as const) : ("live" as const),
      isDemo: e.isDemo,
      isOfficialWarning: e.isOfficialWarning,
      source: { id: s.id, name: s.name, attribution: s.attribution, connection: s.connection },
      record,
    };
  });
}

// ---------- risk assessments ----------

export interface AssessmentView {
  id: string;
  area: { id: string; name: string } | null;
  point: { lat: number; lon: number } | null;
  hazardType: string;
  level: RiskLevel;
  ruleSet: string;
  ruleVersion: string;
  confidence: string;
  confidenceReason: string;
  explanation: string;
  missingInputs: string[];
  evidenceIds: string[];
  factors: unknown[];
  assessedAt: string;
  validUntil: string;
  expired: boolean;
  isDemo: boolean;
  notice: string;
}

type AssessmentRow = typeof t.riskAssessments.$inferSelect;

function assessmentView(r: AssessmentRow, names: Map<string, string>, now: number): AssessmentView {
  return {
    id: r.id,
    area: r.areaId ? { id: r.areaId, name: names.get(r.areaId) ?? "Unknown area" } : null,
    point: r.lat !== null && r.lon !== null ? { lat: r.lat, lon: r.lon } : null,
    hazardType: r.hazardType,
    level: r.level as RiskLevel,
    ruleSet: r.ruleSet,
    ruleVersion: r.ruleVersion,
    confidence: r.confidence,
    confidenceReason: r.confidenceReason,
    explanation: r.explanation,
    missingInputs: r.missingInputs as string[],
    evidenceIds: r.evidenceIds as string[],
    factors: r.contributingFactors as unknown[],
    assessedAt: iso(r.assessedAt)!,
    validUntil: iso(r.validUntil)!,
    expired: Date.parse(iso(r.validUntil)!) < now,
    isDemo: r.isDemo,
    notice: ESTIMATE_NOTICE,
  };
}

/**
 * Stored assessments, newest first. latest=true keeps only the newest per area and hazard, so a
 * summary never mixes an old level with a new one.
 */
export async function listAssessments(q: { area?: string; hazard?: string; latest?: boolean; limit: number }, now = Date.now()): Promise<AssessmentView[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(t.riskAssessments)
    .where(and(q.area ? eq(t.riskAssessments.areaId, q.area) : undefined, q.hazard ? eq(t.riskAssessments.hazardType, q.hazard) : undefined))
    .orderBy(desc(t.riskAssessments.assessedAt))
    .limit(q.latest ? 500 : q.limit);
  const names = await areaNames();
  let list = rows;
  if (q.latest) {
    const seen = new Set<string>();
    list = rows.filter((r) => {
      const k = `${r.areaId}|${r.hazardType}|${r.isDemo}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  return list.slice(0, q.limit).map((r) => assessmentView(r, names, now));
}

export async function getAssessment(id: string, now = Date.now()): Promise<AssessmentView | null> {
  const db = await getDb();
  const [row] = await db.select().from(t.riskAssessments).where(eq(t.riskAssessments.id, id)).limit(1);
  return row ? assessmentView(row, await areaNames(), now) : null;
}

// ---------- sources and feed health ----------

export type FeedState = "healthy" | "degraded" | "stale" | "unavailable" | "unknown";

export interface SourceView {
  id: string;
  name: string;
  provider: string;
  sourceType: string;
  sourceUrl: string | null;
  description: string;
  licence: string;
  attribution: string;
  updateFrequency: string | null;
  enabled: boolean;
  connection: string;
  feed: { state: FeedState; lastRunAt: string | null; lastSuccessAt: string | null; errorSummary: string | null; explanation: string };
}

export async function listSources(): Promise<SourceView[]> {
  const db = await getDb();
  const sources = await db.select().from(t.dataSources).orderBy(t.dataSources.connection, t.dataSources.name);
  const runs = await db.select().from(t.ingestionRuns).orderBy(desc(t.ingestionRuns.startedAt)).limit(500);
  return sources.map((s) => {
    const mine = runs.filter((r) => r.sourceId === s.id);
    const last = mine[0];
    const lastOk = mine.find((r) => r.status === "ok" || r.status === "partial");
    let state: FeedState = "unknown";
    let explanation = "No ingestion has run for this source yet (Sachet ingestion arrives in Prompt 3).";
    if (s.connection === "placeholder" || !s.enabled) {
      state = "unavailable";
      explanation = s.enabled ? "Not connected in this build." : "Switched off.";
    } else if (s.connection === "demo" || s.connection === "curated") {
      state = "healthy";
      explanation = s.connection === "demo" ? "Fictional records stored in the database. Not a live feed." : "Reviewed file stored in the repository. Not a live feed.";
    } else if (last) {
      if (last.status === "failed" && lastOk) {
        state = "degraded";
        explanation = `The latest refresh failed; earlier data from ${iso(lastOk.finishedAt)} is kept and shown with its own time.`;
      } else {
        state = last.status === "failed" ? "unavailable" : last.status === "partial" ? "degraded" : "healthy";
        explanation = last.status === "ok" ? "Last ingestion run succeeded." : last.status === "partial" ? "Last run succeeded for some places only." : "Last ingestion run failed and no earlier data is stored.";
      }
    } else {
      // No stored run yet: report what this server process has seen from the adapter
      const h = healthOf(s.id);
      if (h && h.status !== "unknown") {
        state = h.status === "operational" ? "healthy" : h.status === "degraded" ? "degraded" : "unavailable";
        explanation = `No ingestion run stored yet. This server's last request ${h.status === "operational" ? "succeeded" : "had problems"}.`;
      }
    }
    return {
      id: s.id,
      name: s.name,
      provider: s.provider,
      sourceType: s.sourceType,
      sourceUrl: s.sourceUrl,
      description: s.description,
      licence: s.licence,
      attribution: s.attribution,
      updateFrequency: s.updateFrequency,
      enabled: s.enabled,
      connection: s.connection,
      feed: { state, lastRunAt: iso(last?.startedAt ?? null), lastSuccessAt: iso(lastOk?.finishedAt ?? null), errorSummary: last?.errorSummary ?? null, explanation },
    };
  });
}

// ---------- dashboard summary ----------

export interface SummaryView {
  generatedAt: string;
  coverage: { country: string; provinces: number; districts: number; localLevels: number; example: { id: string; name: string } | null };
  incidents: { verified: number; unverifiedDemo: number; unverifiedHidden: number; latest: IncidentView[] };
  alerts: { byState: Record<string, number>; latest: AlertView[] };
  assessments: { latest: AssessmentView[]; highest: { level: RiskLevel; hazardType: string; area: string | null; isDemo: boolean } | null };
  evidence: EvidenceView[];
  sources: { total: number; byConnection: Record<string, number> };
  demo: { records: number; label: string };
}

export async function dashboardSummary(now = Date.now()): Promise<SummaryView> {
  const db = await getDb();
  const levelCounts = await db.select({ level: t.areas.level, n: sql<number>`count(*)::int` }).from(t.areas).groupBy(t.areas.level);
  const lc = Object.fromEntries(levelCounts.map((r) => [r.level, r.n]));
  const [example] = await db.select({ id: t.areas.id, name: t.areas.name }).from(t.areas).where(eq(t.areas.slug, "np-district-chitwan")).limit(1);
  const statusCounts = await db
    .select({ status: t.incidents.verificationStatus, demo: t.incidents.isDemo, n: sql<number>`count(*)::int` })
    .from(t.incidents)
    .groupBy(t.incidents.verificationStatus, t.incidents.isDemo);
  const alertCounts = await db.select({ state: t.alerts.state, n: sql<number>`count(*)::int` }).from(t.alerts).groupBy(t.alerts.state);
  const sourceCounts = await db.select({ c: t.dataSources.connection, n: sql<number>`count(*)::int` }).from(t.dataSources).groupBy(t.dataSources.connection);
  const assessments = await listAssessments({ limit: 20, latest: true }, now);
  const current = assessments.filter((a) => !a.expired);
  const top = [...current].sort((a, b) => RISK_ORDER.indexOf(a.level) - RISK_ORDER.indexOf(b.level))[0];
  const demoCounts = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(t.incidents).where(eq(t.incidents.isDemo, true)),
    db.select({ n: sql<number>`count(*)::int` }).from(t.evidenceRecords).where(eq(t.evidenceRecords.isDemo, true)),
    db.select({ n: sql<number>`count(*)::int` }).from(t.alerts).where(eq(t.alerts.isDemo, true)),
    db.select({ n: sql<number>`count(*)::int` }).from(t.riskAssessments).where(eq(t.riskAssessments.isDemo, true)),
  ]);
  const unverified = statusCounts.filter((r) => r.status === "unverified" || r.status === "under_review");
  return {
    generatedAt: new Date(now).toISOString(),
    coverage: { country: "Nepal", provinces: lc.province ?? 0, districts: lc.district ?? 0, localLevels: lc.local_level ?? 0, example: example ?? null },
    incidents: {
      verified: statusCounts.filter((r) => r.status === "verified").reduce((a, r) => a + r.n, 0),
      unverifiedDemo: unverified.filter((r) => r.demo).reduce((a, r) => a + r.n, 0),
      unverifiedHidden: unverified.filter((r) => !r.demo).reduce((a, r) => a + r.n, 0),
      latest: await listIncidents({ limit: 5 }),
    },
    alerts: { byState: Object.fromEntries(alertCounts.map((r) => [r.state, r.n])), latest: await listAlerts({ limit: 3, states: PUBLIC_ALERT_STATES }) },
    assessments: { latest: assessments.filter((a) => !a.expired || a.isDemo).slice(0, 8), highest: top ? { level: top.level, hazardType: top.hazardType, area: top.area?.name ?? null, isDemo: top.isDemo } : null },
    evidence: await listEvidence({ limit: 6 }, now),
    sources: { total: sourceCounts.reduce((a, r) => a + r.n, 0), byConnection: Object.fromEntries(sourceCounts.map((r) => [r.c, r.n])) },
    demo: { records: demoCounts.reduce((a, [r]) => a + r.n, 0), label: DEMO_RECORD_LABEL },
  };
}
