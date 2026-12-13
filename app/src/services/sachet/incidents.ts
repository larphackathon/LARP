import "server-only";
import { randomUUID } from "node:crypto";
import { and, between, desc, eq, gte, inArray } from "drizzle-orm";
import { z } from "zod";
import { DEMO_RECORD_LABEL, REPORT_TO_HAZARDS } from "@/core/sachet";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { authorize, canViewReport, type Decision } from "@/server/authz";
import { haversineKm } from "@/services/geo/geometry";
import { PlaceError, resolvePlace } from "./assess";
import { areaIndex, areaNames, areaRefs, ancestorsOf } from "./areas";
import { GovernanceError, listAudit, recordAudit, requirePermission, type ActionCtx, type AuditView } from "./audit";
import { iso, listAssessments, type AssessmentView } from "./records";

/**
 * Incident reports: public intake, the review queue, verification decisions and duplicate hints
 * (docs/sachet/INCIDENT_VERIFICATION.md). A report is never verified automatically, its original
 * description and times are never edited, and a duplicate is linked, never merged or deleted.
 */

/** Data source id for reports submitted through this prototype (added by migration 0002). */
export const REPORT_SOURCE_ID = "sachet-reports";

export const ReportInput = z
  .object({
    category: z.enum(t.REPORT_CATEGORIES),
    title: z.string().trim().min(5, "At least 5 characters.").max(120),
    description: z.string().trim().min(10, "At least 10 characters.").max(1500),
    lat: z.number().min(26).max(31),
    lon: z.number().min(80).max(89),
    /** How precise the reporter says the location is, in metres */
    precisionM: z.number().int().min(10).max(50_000),
    occurredAt: z.string().datetime({ offset: true }).optional(),
    severity: z.enum(t.SEVERITY_REPORTED).default("unknown"),
  })
  .strict();
export type ReportInput = z.infer<typeof ReportInput>;

const PHONE = /(\+?\d[\d\s().-]{7,}\d)/;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;

/** Rejects text that looks like contact details: Sachet collects no personal data (ARCHITECTURE §8). */
export function personalDataIn(...texts: string[]): boolean {
  return texts.some((s) => PHONE.test(s) || EMAIL.test(s));
}

export async function submitReport(input: ReportInput, ctx: ActionCtx): Promise<{ id: string; verificationStatus: "unverified"; area: { id: string; name: string } }> {
  await requirePermission(ctx, "report.submit", {}, "incident", null);
  if (personalDataIn(input.title, input.description)) {
    throw new GovernanceError(422, "personal_data", "Please remove phone numbers, email addresses and other contact details. Sachet does not collect personal data.");
  }
  const now = ctx.now.getTime();
  if (input.occurredAt) {
    const occ = Date.parse(input.occurredAt);
    if (occ > now + 10 * 60_000) throw new GovernanceError(422, "invalid_time", "The event time is in the future.");
    if (now - occ > 30 * 86_400_000) throw new GovernanceError(422, "invalid_time", "Reports are for events in the last 30 days.");
  }
  let place;
  try {
    place = await resolvePlace({ lat: input.lat, lon: input.lon });
  } catch (e) {
    if (e instanceof PlaceError) throw new GovernanceError(422, "unsupported_place", e.message);
    throw e;
  }
  const db = await getDb();
  // Duplicate submission (double click, resubmission): identical text and category within 10 minutes.
  const [dup] = await db
    .select({ id: t.incidents.id })
    .from(t.incidents)
    .where(
      and(
        eq(t.incidents.origin, "community_report"),
        eq(t.incidents.incidentType, input.category),
        eq(t.incidents.title, input.title),
        eq(t.incidents.description, input.description),
        gte(t.incidents.reportedAt, new Date(now - 10 * 60_000).toISOString()),
      ),
    )
    .limit(1);
  if (dup) throw new GovernanceError(409, "duplicate_submission", "An identical report was submitted a few minutes ago. It is already in the review queue.");

  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(t.incidents).values({
      id,
      incidentType: input.category,
      title: input.title,
      description: input.description,
      origin: "community_report",
      // Always unverified at intake, whatever the client sends (the schema rejects extra fields).
      verificationStatus: "unverified",
      occurredAt: input.occurredAt ?? null,
      reportedAt: ctx.now.toISOString(),
      lat: input.lat,
      lon: input.lon,
      locationPrecisionM: input.precisionM,
      areaId: place.areaId,
      severityReported: input.severity,
      sourceId: REPORT_SOURCE_ID,
      reporterId: ctx.actor?.id ?? null,
      // Everything entered into this prototype is demonstration data (labelled DEMO everywhere it appears)
      isDemo: true,
    });
    await recordAudit(tx, ctx, { action: "report.submitted", entity: "incident", entityId: id, detail: { category: input.category, areaId: place.areaId, anonymous: !ctx.actor } });
  });
  return { id, verificationStatus: "unverified", area: { id: place.areaId, name: place.areaName } };
}

// ---------- review ----------

type IncidentRow = typeof t.incidents.$inferSelect;

export interface ReviewItem {
  id: string;
  type: string;
  title: string;
  description: string;
  origin: string;
  verificationStatus: string;
  duplicateOf: string | null;
  occurredAt: string | null;
  reportedAt: string;
  /** Reviewers see the stored location, which is itself only as precise as the reporter said */
  location: { lat: number | null; lon: number | null; precisionM: number | null; rounded: false };
  area: { id: string; name: string } | null;
  severityReported: string;
  /** Category only, never a name or contact (P5 §3A) */
  submittedBy: "public" | "demo_account" | "dataset";
  source: { id: string; name: string };
  isDemo: boolean;
  demoLabel: string | null;
  claimNote: string;
}

export interface DuplicateCandidate {
  id: string;
  title: string;
  verificationStatus: string;
  distanceKm: number;
  hoursApart: number;
  textSimilarity: number;
  reasons: string[];
}

export interface ReportDetail extends ReviewItem {
  verifications: { decision: string; reason: string; decidedAt: string; verifier: string; evidenceRefs: string[] }[];
  duplicateCandidates: DuplicateCandidate[];
  relatedHistory: { id: string; title: string; occurredAt: string | null; distanceKm: number; verificationStatus: string; origin: string }[];
  context: AssessmentView[];
  audit: AuditView[];
  canVerify: Decision;
  allowedDecisions: string[];
}

const CLAIM_NOTE = "Submitted claim: what the reporter says happened. Not independently observed or verified unless the status says Verified.";

async function reviewItems(rows: IncidentRow[]): Promise<ReviewItem[]> {
  if (!rows.length) return [];
  const db = await getDb();
  const names = await areaNames();
  const sources = new Map((await db.select({ id: t.dataSources.id, name: t.dataSources.name }).from(t.dataSources)).map((s) => [s.id, s]));
  return rows.map((r) => ({
    id: r.id,
    type: r.incidentType,
    title: r.title,
    description: r.description,
    origin: r.origin,
    verificationStatus: r.verificationStatus,
    duplicateOf: r.duplicateOf,
    occurredAt: iso(r.occurredAt),
    reportedAt: iso(r.reportedAt)!,
    location: { lat: r.lat, lon: r.lon, precisionM: r.locationPrecisionM, rounded: false },
    area: r.areaId ? { id: r.areaId, name: names.get(r.areaId) ?? "Unknown area" } : null,
    severityReported: r.severityReported,
    submittedBy: r.reporterId ? "demo_account" : r.origin === "community_report" ? "public" : "dataset",
    source: { id: r.sourceId, name: sources.get(r.sourceId)?.name ?? r.sourceId },
    isDemo: r.isDemo,
    demoLabel: r.isDemo ? DEMO_RECORD_LABEL : null,
    claimNote: CLAIM_NOTE,
  }));
}

/** Reports the actor may review. Default: those still waiting (unverified or under review). */
export async function listReviewQueue(ctx: ActionCtx, q: { status?: string; limit: number }): Promise<ReviewItem[]> {
  await requirePermission(ctx, "report.review", {}, "incident", null);
  const db = await getDb();
  const statuses = q.status ? [q.status] : ["unverified", "under_review"];
  const rows = await db
    .select()
    .from(t.incidents)
    .where(and(inArray(t.incidents.verificationStatus, statuses), inArray(t.incidents.origin, ["community_report", "demo"])))
    .orderBy(desc(t.incidents.reportedAt))
    .limit(500);
  const index = await areaIndex();
  const visible = rows.filter((r) => canViewReport(ctx.actor, { reporterId: r.reporterId, area: r.areaId ? { id: r.areaId, ancestors: ancestorsOf(index, r.areaId) } : null }));
  return reviewItems(visible.slice(0, q.limit));
}

/** Word-set similarity (Jaccard over words of 3+ letters). A hint for reviewers, never a decision. */
export function textSimilarity(a: string, b: string): number {
  const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3));
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

type DupInput = Pick<IncidentRow, "id" | "title" | "description" | "incidentType" | "verificationStatus" | "occurredAt" | "reportedAt" | "lat" | "lon" | "locationPrecisionM">;

/**
 * Possible duplicates: related category AND within the combined location uncertainty (at least 1 km) AND within
 * 24 hours. All three must hold, so two separate events in the same place on different days are not flagged.
 * Text similarity is shown as an extra hint only. Nothing is merged automatically.
 */
export function duplicateCandidates(target: DupInput, others: DupInput[]): DuplicateCandidate[] {
  if (target.lat === null || target.lon === null) return [];
  const hazards = new Set(REPORT_TO_HAZARDS[target.incidentType] ?? [target.incidentType]);
  const tTime = Date.parse(target.occurredAt ?? target.reportedAt);
  const out: DuplicateCandidate[] = [];
  for (const o of others) {
    if (o.id === target.id || o.lat === null || o.lon === null) continue;
    const related = o.incidentType === target.incidentType || (REPORT_TO_HAZARDS[o.incidentType] ?? []).some((h) => hazards.has(h));
    if (!related) continue;
    const distanceKm = haversineKm({ lat: target.lat, lon: target.lon }, { lat: o.lat, lon: o.lon });
    const reach = Math.max(1, ((target.locationPrecisionM ?? 0) + (o.locationPrecisionM ?? 0)) / 1000);
    const hoursApart = Math.abs(Date.parse(o.occurredAt ?? o.reportedAt) - tTime) / 3_600_000;
    if (distanceKm > reach || hoursApart > 24) continue;
    const textSim = textSimilarity(`${target.title} ${target.description}`, `${o.title} ${o.description}`);
    out.push({
      id: o.id,
      title: o.title,
      verificationStatus: o.verificationStatus,
      distanceKm: +distanceKm.toFixed(2),
      hoursApart: +hoursApart.toFixed(1),
      textSimilarity: +textSim.toFixed(2),
      reasons: [
        o.incidentType === target.incidentType ? "same category" : "related category",
        `${distanceKm.toFixed(2)} km apart, within the combined location uncertainty`,
        `${hoursApart.toFixed(1)} h apart`,
        ...(textSim >= 0.3 ? [`similar wording (${Math.round(textSim * 100)}% word overlap)`] : []),
      ],
    });
  }
  return out.sort((a, b) => a.distanceKm - b.distanceKm);
}

/** Verification transitions. Verified, rejected and duplicate are final in the MVP (decision 043). */
export const VERIFICATION_TRANSITIONS: Record<string, readonly string[]> = {
  unverified: ["under_review", "verified", "rejected", "duplicate"],
  under_review: ["verified", "rejected", "duplicate"],
  verified: [],
  rejected: [],
  duplicate: [],
};

async function loadIncident(id: string): Promise<IncidentRow> {
  const db = await getDb();
  const [row] = await db.select().from(t.incidents).where(eq(t.incidents.id, id)).limit(1);
  if (!row) throw new GovernanceError(404, "not_found", "No report with this id is available.");
  return row;
}

export async function getReportForReview(id: string, ctx: ActionCtx): Promise<ReportDetail> {
  await requirePermission(ctx, "report.review", {}, "incident", id);
  const row = await loadIncident(id);
  const index = await areaIndex();
  const areaRef = row.areaId ? { id: row.areaId, ancestors: ancestorsOf(index, row.areaId) } : null;
  if (!canViewReport(ctx.actor, { reporterId: row.reporterId, area: areaRef })) {
    const db = await getDb();
    await recordAudit(db, ctx, { action: "permission.denied", entity: "incident", entityId: id, outcome: "denied", detail: { permission: "report.review", code: "out_of_scope" } });
    throw new GovernanceError(403, "out_of_scope", "This report is outside your assigned scope.");
  }
  const db = await getDb();
  const [item] = await reviewItems([row]);
  const ver = await db
    .select({ v: t.verificationRecords, name: t.users.displayName })
    .from(t.verificationRecords)
    .innerJoin(t.users, eq(t.users.id, t.verificationRecords.verifierId))
    .where(eq(t.verificationRecords.incidentId, id))
    .orderBy(desc(t.verificationRecords.decidedAt));
  // Candidates within about 20 km (a box around the point), across district borders.
  const nearby =
    row.lat !== null && row.lon !== null
      ? await db
          .select()
          .from(t.incidents)
          .where(and(between(t.incidents.lat, row.lat - 0.2, row.lat + 0.2), between(t.incidents.lon, row.lon - 0.22, row.lon + 0.22)))
          .limit(500)
      : [];
  const dups = duplicateCandidates(row, nearby);
  const tTime = Date.parse(row.occurredAt ?? row.reportedAt);
  const relatedHistory = nearby
    .filter((o) => o.id !== row.id && o.incidentType === row.incidentType && o.lat !== null && o.lon !== null && row.lat !== null && row.lon !== null)
    .filter((o) => o.verificationStatus === "verified" || o.origin === "historical_dataset" || o.origin === "curated")
    .map((o) => ({ o, d: haversineKm({ lat: row.lat!, lon: row.lon! }, { lat: o.lat!, lon: o.lon! }), dt: tTime - Date.parse(o.occurredAt ?? o.reportedAt) }))
    .filter((x) => x.d <= 15 && x.dt > 24 * 3_600_000)
    .sort((a, b) => a.d - b.d)
    .slice(0, 10)
    .map(({ o, d }) => ({ id: o.id, title: o.title, occurredAt: iso(o.occurredAt), distanceKm: +d.toFixed(1), verificationStatus: o.verificationStatus, origin: o.origin }));
  const hazards = REPORT_TO_HAZARDS[row.incidentType] ?? [];
  const context = row.areaId ? (await listAssessments({ area: row.areaId, latest: true, limit: 20 }, ctx.now.getTime())).filter((a) => hazards.includes(a.hazardType)) : [];
  const canVerify = authorize(ctx.actor, "report.verify", { areas: areaRef ? [areaRef] : [], report: { reporterId: row.reporterId } });
  return {
    ...item,
    verifications: ver.map(({ v, name }) => ({ decision: v.decision, reason: v.reason, decidedAt: iso(v.decidedAt)!, verifier: name, evidenceRefs: (v.evidenceRefs as string[]) ?? [] })),
    duplicateCandidates: dups,
    relatedHistory,
    context,
    audit: await listAudit({ entity: "incident", entityId: id, limit: 50 }),
    canVerify,
    allowedDecisions: canVerify.allowed && ["community_report", "demo"].includes(row.origin) ? [...(VERIFICATION_TRANSITIONS[row.verificationStatus] ?? [])] : [],
  };
}

export const VerificationInput = z
  .object({
    decision: z.enum(t.VERIFICATION_DECISIONS),
    reason: z.string().trim().min(10, "Give a reason of at least 10 characters.").max(1000),
    duplicateOf: z.string().uuid().optional(),
    evidenceRefs: z.array(z.string().trim().min(1).max(300)).max(10).default([]),
  })
  .strict()
  .refine((d) => (d.decision === "duplicate") === Boolean(d.duplicateOf), { message: "duplicateOf is required for a duplicate decision, and only then.", path: ["duplicateOf"] });
export type VerificationInput = z.infer<typeof VerificationInput>;

export async function decideVerification(id: string, input: VerificationInput, ctx: ActionCtx): Promise<{ id: string; from: string; to: string; recordId: string }> {
  const row = await loadIncident(id);
  const refs = row.areaId ? await areaRefs([row.areaId]) : [];
  await requirePermission(ctx, "report.verify", { areas: refs, report: { reporterId: row.reporterId } }, "incident", id);
  if (!["community_report", "demo"].includes(row.origin)) throw new GovernanceError(422, "not_a_report", "Dataset records are context, not reports, and are not verified in Sachet.");
  const allowed = VERIFICATION_TRANSITIONS[row.verificationStatus] ?? [];
  if (!allowed.includes(input.decision)) {
    throw new GovernanceError(409, "invalid_transition", `A report that is ${row.verificationStatus.replace("_", " ")} cannot be marked ${input.decision.replace("_", " ")}.`);
  }
  if (input.decision === "duplicate") {
    if (input.duplicateOf === id) throw new GovernanceError(422, "invalid_duplicate", "A report cannot duplicate itself.");
    const original = await loadIncident(input.duplicateOf!).catch(() => null);
    if (!original) throw new GovernanceError(422, "invalid_duplicate", "The original report does not exist.");
    if (original.verificationStatus === "duplicate") throw new GovernanceError(422, "invalid_duplicate", "Point to the original report, not to another duplicate.");
  }
  const db = await getDb();
  const recordId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(t.verificationRecords).values({
      id: recordId,
      incidentId: id,
      verifierId: ctx.actor!.id,
      decision: input.decision,
      reason: input.reason,
      evidenceRefs: input.evidenceRefs,
      decidedAt: ctx.now.toISOString(),
    });
    // Conditional on the status we checked, so two simultaneous decisions cannot both apply.
    const updated = await tx
      .update(t.incidents)
      .set({ verificationStatus: input.decision, duplicateOf: input.decision === "duplicate" ? input.duplicateOf! : row.duplicateOf })
      .where(and(eq(t.incidents.id, id), eq(t.incidents.verificationStatus, row.verificationStatus)))
      .returning({ id: t.incidents.id });
    if (!updated.length) throw new GovernanceError(409, "concurrent_change", "Someone else changed this report at the same time. Reload and try again.");
    await recordAudit(tx, ctx, {
      action: "report.verification",
      entity: "incident",
      entityId: id,
      before: { status: row.verificationStatus },
      after: { status: input.decision },
      detail: { from: row.verificationStatus, to: input.decision, duplicateOf: input.duplicateOf ?? null, evidenceRefs: input.evidenceRefs.length, verificationRecordId: recordId },
    });
  });
  return { id, from: row.verificationStatus, to: input.decision, recordId };
}
