import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { ALERT_DEMO_NOTICE, DEMO_MODE_NOTICE } from "@/core/sachet";
import { getDb } from "@/server/db";
import * as t from "@/server/db/schema";
import { authorize, type AreaRef, type Permission } from "@/server/authz";
import type { Geometry } from "@/services/geo/geometry";
import { areaIndex, ancestorsOf, type AreaNode } from "../areas";
import { GovernanceError, listAudit, newCtx, recordAudit, requirePermission, type ActionCtx, type AuditView, type Tx } from "../audit";
import { DeliveryRefused, simulateDemoDelivery, type SimulatedFailure } from "../delivery/demo";
import { alertViewsOf, iso, listSources, PUBLIC_ALERT_STATES, type AlertView, type FeedState } from "../records";
import { safetyActionsByIds, listSafetyActions, type SafetyActionView } from "../safety-actions";
import { freshnessOf, type Freshness } from "../freshness";
import type { ProvenanceRecord } from "@/core/provenance";
import { checkGeofence, type EvidenceLocation, type GeofenceResult } from "./geofence";
import { canTransition, contentHash, type AlertContent } from "./policy";
import { blocking, renderPreview, validateAlert, type ValidationIssue } from "./validate";

/**
 * Governed alert workflow (docs/sachet/ALERT_GOVERNANCE.md). Every operation: authenticate (the route passes
 * the server-side actor), authorize() with targets, tier and separation of duties, validate input and state,
 * validate geography and evidence, apply the change in a transaction conditional on the state it checked,
 * and write audit events. No request can set a state directly: each transition has its own operation.
 */

const Uuid = z.string().uuid();
const When = z.string().datetime({ offset: true });

export const AlertDraftInput = z
  .object({
    hazardType: z.enum(t.HAZARD_TYPES),
    tier: z.enum(t.ALERT_TIERS),
    title: z.string().trim().min(5).max(140),
    message: z.string().trim().min(20).max(1000),
    targets: z.array(Uuid).min(1).max(5),
    incidentIds: z.array(Uuid).max(10).default([]),
    assessmentIds: z.array(Uuid).max(10).default([]),
    actionIds: z.array(Uuid).max(8).default([]),
    effectiveAt: When.nullable().optional(),
    expiresAt: When,
    supersedesId: Uuid.nullable().optional(),
  })
  .strict();
export type AlertDraftInput = z.infer<typeof AlertDraftInput>;

export const AlertPatchInput = z
  .object({
    hazardType: z.enum(t.HAZARD_TYPES),
    tier: z.enum(t.ALERT_TIERS),
    title: z.string().trim().min(5).max(140),
    message: z.string().trim().min(20).max(1000),
    targets: z.array(Uuid).min(1).max(5),
    incidentIds: z.array(Uuid).max(10),
    assessmentIds: z.array(Uuid).max(10),
    actionIds: z.array(Uuid).max(8),
    effectiveAt: When.nullable(),
    expiresAt: When,
    supersedesId: Uuid.nullable(),
  })
  .partial()
  .strict();
export type AlertPatchInput = z.infer<typeof AlertPatchInput>;

export const ReasonInput = z.object({ reason: z.string().trim().min(5, "Give a reason of at least 5 characters.").max(1000) }).strict();
export const ApproveInput = z
  .object({ contentHash: z.string().regex(/^[0-9a-f]{64}$/, "The content hash you reviewed is required."), reason: z.string().trim().max(1000).optional() })
  .strict();
export const SimulateInput = z.object({ simulateFailure: z.enum(["none", "adapter_failure", "partial_failure"]).default("none") }).strict();

type AlertRow = typeof t.alerts.$inferSelect;
interface Bundle {
  row: AlertRow;
  content: AlertContent;
}

async function loadBundle(id: string, w?: Tx): Promise<Bundle> {
  const db = w ?? (await getDb());
  const [row] = await db.select().from(t.alerts).where(eq(t.alerts.id, id)).limit(1);
  if (!row) throw new GovernanceError(404, "not_found", "No alert with this id is available.");
  const targets = await db.select({ areaId: t.alertTargets.areaId }).from(t.alertTargets).where(eq(t.alertTargets.alertId, id));
  const actions = await db.select().from(t.alertActions).where(eq(t.alertActions.alertId, id)).orderBy(asc(t.alertActions.position));
  const evidence = await db.select().from(t.alertEvidence).where(eq(t.alertEvidence.alertId, id));
  return {
    row,
    content: {
      hazardType: row.hazardType,
      tier: row.tier,
      title: row.title,
      message: row.message,
      effectiveAt: iso(row.effectiveAt),
      expiresAt: iso(row.expiresAt)!,
      supersedesId: row.supersedesId,
      targets: targets.map((x) => x.areaId),
      actions: actions.map((x) => x.safetyActionId),
      evidence: {
        incidents: evidence.filter((e) => e.incidentId).map((e) => e.incidentId!),
        assessments: evidence.filter((e) => e.riskAssessmentId).map((e) => e.riskAssessmentId!),
      },
    },
  };
}

function refsFor(index: Map<string, AreaNode>, ids: string[]): AreaRef[] {
  return ids.filter((id) => index.has(id)).map((id) => ({ id, ancestors: ancestorsOf(index, id) }));
}

interface Facts {
  issues: ValidationIssue[];
  geofence: GeofenceResult;
  incidents: (typeof t.incidents.$inferSelect)[];
  assessments: (typeof t.riskAssessments.$inferSelect)[];
  actions: Awaited<ReturnType<typeof safetyActionsByIds>>;
  index: Map<string, AreaNode>;
}

async function gatherFacts(c: AlertContent, now: Date): Promise<Facts> {
  const db = await getDb();
  const index = await areaIndex();
  const incidents = c.evidence.incidents.length ? await db.select().from(t.incidents).where(inArray(t.incidents.id, c.evidence.incidents)) : [];
  const assessments = c.evidence.assessments.length ? await db.select().from(t.riskAssessments).where(inArray(t.riskAssessments.id, c.evidence.assessments)) : [];
  const actions = await safetyActionsByIds(c.actions);
  const [sup] = c.supersedesId ? await db.select().from(t.alerts).where(eq(t.alerts.id, c.supersedesId)).limit(1) : [];
  const locs: EvidenceLocation[] = [
    ...incidents.map((i) => ({
      kind: "incident" as const,
      id: i.id,
      label: `Incident "${i.title}"`,
      areaId: i.areaId,
      point: i.lat !== null && i.lon !== null ? { lat: i.lat, lon: i.lon } : null,
      precisionM: i.locationPrecisionM,
    })),
    // An assessment is for its district (its point is a representative point, not the hazard's location)
    ...assessments.map((a) => ({ kind: "assessment" as const, id: a.id, label: `${a.hazardType} assessment`, areaId: a.areaId, point: null, precisionM: null })),
  ];
  const geofence = checkGeofence(c.targets, index, locs);
  const issues = validateAlert({
    content: c,
    incidents: incidents.map((i) => ({ id: i.id, title: i.title, type: i.incidentType, verificationStatus: i.verificationStatus, occurredAt: iso(i.occurredAt), reportedAt: iso(i.reportedAt)! })),
    assessments: assessments.map((a) => ({ id: a.id, hazardType: a.hazardType, level: a.level, validUntil: iso(a.validUntil)!, isDemo: a.isDemo })),
    actions: actions.map((a) => ({ id: a.id, hazardType: a.hazardType, active: a.active, curationStatus: a.curationStatus })),
    geofence,
    supersedes: sup ? { state: sup.state, hazardType: sup.hazardType } : c.supersedesId ? null : undefined,
    now: now.getTime(),
  });
  return { issues, geofence, incidents, assessments, actions, index };
}

/** Records a refused state change (invalid transition, failed validation) and throws. */
async function refuse(ctx: ActionCtx, alertId: string, action: string, status: number, code: string, message: string, issues?: unknown): Promise<never> {
  const db = await getDb();
  await recordAudit(db, ctx, { action, entity: "alert", entityId: alertId, outcome: "refused", detail: { code } });
  throw new GovernanceError(status, code, message, issues);
}

async function guardTransition(ctx: ActionCtx, b: Bundle, to: string, action: string) {
  if (!canTransition(b.row.state, to)) {
    await refuse(ctx, b.row.id, action, 409, "invalid_transition", `An alert that is ${b.row.state.replace("_", " ")} cannot become ${to.replace("_", " ")}.`);
  }
}

/** Applies a state change only if the alert is still in the state that was checked (no lost updates). */
async function applyTransition(tx: Tx, b: Bundle, to: string, set: Partial<typeof t.alerts.$inferInsert>, ctx: ActionCtx) {
  const updated = await tx
    .update(t.alerts)
    .set({ ...set, state: to, updatedAt: ctx.now.toISOString() })
    .where(and(eq(t.alerts.id, b.row.id), eq(t.alerts.state, b.row.state)))
    .returning({ id: t.alerts.id });
  if (!updated.length) throw new GovernanceError(409, "concurrent_change", "The alert changed while you were acting on it. Reload and try again.");
}

// ---------- expiry (system) ----------

/**
 * Moves alerts past their expiry to `expired`, as the system actor. This is the defined validity period
 * running out, never a feed going quiet or a score changing. Runs before every alert read and action.
 */
export async function expireDue(now = new Date()): Promise<number> {
  const db = await getDb();
  const due = await db
    .select()
    .from(t.alerts)
    .where(and(inArray(t.alerts.state, ["approved", "active"]), lte(t.alerts.expiresAt, now.toISOString())));
  const ctx = newCtx(null, now);
  for (const row of due) {
    await db.transaction(async (tx) => {
      const r = await tx
        .update(t.alerts)
        .set({ state: "expired", expiredAt: now.toISOString(), updatedAt: now.toISOString() })
        .where(and(eq(t.alerts.id, row.id), eq(t.alerts.state, row.state)))
        .returning({ id: t.alerts.id });
      if (r.length) await recordAudit(tx, ctx, { action: "alert.expired", entity: "alert", entityId: row.id, before: { state: row.state }, after: { state: "expired" }, detail: { from: row.state, to: "expired", expiresAt: iso(row.expiresAt) } });
    });
  }
  return due.length;
}

// ---------- draft ----------

async function checkDraftReferences(input: { targets?: string[]; incidentIds?: string[]; assessmentIds?: string[]; actionIds?: string[] }) {
  const db = await getDb();
  const index = await areaIndex();
  if (input.targets?.some((id) => !index.has(id))) throw new GovernanceError(422, "unknown_area", "A target area does not exist in Sachet's area list.");
  if (input.incidentIds?.length) {
    const rows = await db.select({ id: t.incidents.id, status: t.incidents.verificationStatus, title: t.incidents.title }).from(t.incidents).where(inArray(t.incidents.id, input.incidentIds));
    if (rows.length !== new Set(input.incidentIds).size) throw new GovernanceError(422, "evidence_not_found", "A supporting incident does not exist.");
    const unverified = rows.filter((r) => r.status !== "verified");
    if (unverified.length) throw new GovernanceError(422, "unverified_evidence", `Only verified incidents can support an alert. "${unverified[0].title}" is ${unverified[0].status.replace("_", " ")}.`);
  }
  if (input.assessmentIds?.length) {
    const rows = await db.select({ id: t.riskAssessments.id }).from(t.riskAssessments).where(inArray(t.riskAssessments.id, input.assessmentIds));
    if (rows.length !== new Set(input.assessmentIds).size) throw new GovernanceError(422, "evidence_not_found", "A supporting assessment does not exist.");
  }
  if (input.actionIds?.length) {
    const rows = await safetyActionsByIds(input.actionIds);
    if (rows.length !== new Set(input.actionIds).size) throw new GovernanceError(422, "action_not_found", "A selected safety action is not in the library.");
  }
}

async function writeChildren(tx: Tx, alertId: string, c: Pick<AlertContent, "targets" | "actions" | "evidence">) {
  await tx.delete(t.alertTargets).where(eq(t.alertTargets.alertId, alertId));
  await tx.delete(t.alertActions).where(eq(t.alertActions.alertId, alertId));
  await tx.delete(t.alertEvidence).where(eq(t.alertEvidence.alertId, alertId));
  const targets = [...new Set(c.targets)];
  if (targets.length) await tx.insert(t.alertTargets).values(targets.map((areaId) => ({ alertId, areaId })));
  const actions = [...new Set(c.actions)];
  if (actions.length) await tx.insert(t.alertActions).values(actions.map((safetyActionId, position) => ({ alertId, safetyActionId, position })));
  const ev = [
    ...[...new Set(c.evidence.incidents)].map((incidentId) => ({ id: randomUUID(), alertId, incidentId })),
    ...[...new Set(c.evidence.assessments)].map((riskAssessmentId) => ({ id: randomUUID(), alertId, riskAssessmentId })),
  ];
  if (ev.length) await tx.insert(t.alertEvidence).values(ev);
}

export async function createDraft(input: AlertDraftInput, ctx: ActionCtx): Promise<{ id: string }> {
  const index = await areaIndex();
  await requirePermission(ctx, "alert.draft", { areas: refsFor(index, input.targets) }, "alert", null);
  await checkDraftReferences(input);
  const id = randomUUID();
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.insert(t.alerts).values({
      id,
      hazardType: input.hazardType,
      tier: input.tier,
      title: input.title,
      message: input.message,
      state: "draft",
      authorId: ctx.actor!.id,
      effectiveAt: input.effectiveAt ?? null,
      expiresAt: input.expiresAt,
      supersedesId: input.supersedesId ?? null,
      isDemo: true,
    });
    await writeChildren(tx, id, { targets: input.targets, actions: input.actionIds, evidence: { incidents: input.incidentIds, assessments: input.assessmentIds } });
    await recordAudit(tx, ctx, {
      action: "alert.created",
      entity: "alert",
      entityId: id,
      after: { state: "draft" },
      detail: { tier: input.tier, hazardType: input.hazardType, targets: input.targets, incidents: input.incidentIds.length, assessments: input.assessmentIds.length, supersedesId: input.supersedesId ?? null },
    });
  });
  return { id };
}

export async function updateDraft(id: string, patch: AlertPatchInput, ctx: ActionCtx): Promise<{ id: string; changed: string[] }> {
  await expireDue(ctx.now);
  const b = await loadBundle(id);
  const index = await areaIndex();
  const areas = refsFor(index, [...new Set([...b.content.targets, ...(patch.targets ?? [])])]);
  await requirePermission(ctx, "alert.edit", { areas, alert: { authorId: b.row.authorId, approverId: b.row.approverId } }, "alert", id);
  if (b.row.state !== "draft") {
    await refuse(ctx, id, "alert.edit_refused", 409, "content_locked", `This alert is ${b.row.state.replace("_", " ")}, so its content is locked. Withdraw it to a draft, or create a replacement alert.`);
  }
  await checkDraftReferences(patch);
  const next: AlertContent = {
    hazardType: patch.hazardType ?? b.content.hazardType,
    tier: patch.tier ?? b.content.tier,
    title: patch.title ?? b.content.title,
    message: patch.message ?? b.content.message,
    effectiveAt: patch.effectiveAt !== undefined ? patch.effectiveAt : b.content.effectiveAt,
    expiresAt: patch.expiresAt ?? b.content.expiresAt,
    supersedesId: patch.supersedesId !== undefined ? patch.supersedesId : b.content.supersedesId,
    targets: patch.targets ?? b.content.targets,
    actions: patch.actionIds ?? b.content.actions,
    evidence: { incidents: patch.incidentIds ?? b.content.evidence.incidents, assessments: patch.assessmentIds ?? b.content.evidence.assessments },
  };
  const changed = Object.keys(patch);
  const db = await getDb();
  await db.transaction(async (tx) => {
    const r = await tx
      .update(t.alerts)
      .set({ hazardType: next.hazardType, tier: next.tier, title: next.title, message: next.message, effectiveAt: next.effectiveAt, expiresAt: next.expiresAt, supersedesId: next.supersedesId, updatedAt: ctx.now.toISOString() })
      .where(and(eq(t.alerts.id, id), eq(t.alerts.state, "draft")))
      .returning({ id: t.alerts.id });
    if (!r.length) throw new GovernanceError(409, "concurrent_change", "The alert changed while you were editing it. Reload and try again.");
    await writeChildren(tx, id, next);
    await recordAudit(tx, ctx, { action: "alert.modified", entity: "alert", entityId: id, before: b.content, after: next, detail: { changed } });
  });
  return { id, changed };
}

// ---------- transitions ----------

async function alertAreas(b: Bundle): Promise<AreaRef[]> {
  return refsFor(await areaIndex(), b.content.targets);
}

export async function submitForApproval(id: string, ctx: ActionCtx) {
  await expireDue(ctx.now);
  const b = await loadBundle(id);
  await requirePermission(ctx, "alert.submit", { areas: await alertAreas(b), alert: b.row }, "alert", id);
  await guardTransition(ctx, b, "pending_approval", "alert.submit_refused");
  const facts = await gatherFacts(b.content, ctx.now);
  const blocks = blocking(facts.issues);
  if (blocks.length) await refuse(ctx, id, "alert.submit_refused", 422, "validation_failed", "The alert has problems that block submission.", blocks);
  const hash = contentHash(b.content);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await applyTransition(tx, b, "pending_approval", { contentHash: hash, submittedAt: ctx.now.toISOString() }, ctx);
    await recordAudit(tx, ctx, { action: "alert.submitted", entity: "alert", entityId: id, before: { state: "draft" }, after: { state: "pending_approval", contentHash: hash }, detail: { from: "draft", to: "pending_approval", contentHash: hash, warnings: facts.issues.length } });
  });
  return { id, state: "pending_approval", contentHash: hash };
}

export async function withdrawToDraft(id: string, ctx: ActionCtx) {
  await expireDue(ctx.now);
  const b = await loadBundle(id);
  await requirePermission(ctx, "alert.withdraw", { areas: await alertAreas(b), alert: b.row }, "alert", id);
  await guardTransition(ctx, b, "draft", "alert.withdraw_refused");
  if (b.row.state !== "pending_approval") await refuse(ctx, id, "alert.withdraw_refused", 409, "invalid_transition", "Only an alert pending approval can be withdrawn to a draft.");
  const db = await getDb();
  await db.transaction(async (tx) => {
    await applyTransition(tx, b, "draft", { contentHash: null, submittedAt: null }, ctx);
    await recordAudit(tx, ctx, { action: "alert.withdrawn", entity: "alert", entityId: id, before: { state: b.row.state }, after: { state: "draft" }, detail: { from: b.row.state, to: "draft" } });
  });
  return { id, state: "draft" };
}

export async function approve(id: string, input: z.infer<typeof ApproveInput>, ctx: ActionCtx) {
  await expireDue(ctx.now);
  const b = await loadBundle(id);
  await requirePermission(ctx, "alert.approve", { areas: await alertAreas(b), tier: b.row.tier, alert: b.row }, "alert", id);
  await guardTransition(ctx, b, "approved", "alert.approve_refused");
  const current = contentHash(b.content);
  if (!b.row.contentHash || b.row.contentHash !== current || input.contentHash !== current) {
    await refuse(ctx, id, "alert.approve_refused", 409, "content_changed", "The alert's content is not what you reviewed. Reload it and review again.");
  }
  // Re-validated at approval time: stale or expired evidence blocks approval (P5 §9B).
  const facts = await gatherFacts(b.content, ctx.now);
  const blocks = blocking(facts.issues);
  if (blocks.length) await refuse(ctx, id, "alert.approve_refused", 422, "validation_failed", "The alert has problems that block approval.", blocks);
  const db = await getDb();
  await db.transaction(async (tx) => {
    await applyTransition(tx, b, "approved", { approverId: ctx.actor!.id, approvedAt: ctx.now.toISOString(), decisionReason: input.reason ?? null }, ctx);
    await recordAudit(tx, ctx, { action: "alert.approved", entity: "alert", entityId: id, before: { state: b.row.state }, after: { state: "approved", contentHash: current }, detail: { from: b.row.state, to: "approved", contentHash: current, tier: b.row.tier, reason: input.reason ?? null } });
  });
  return { id, state: "approved", contentHash: current };
}

export async function reject(id: string, input: z.infer<typeof ReasonInput>, ctx: ActionCtx) {
  await expireDue(ctx.now);
  const b = await loadBundle(id);
  await requirePermission(ctx, "alert.reject", { areas: await alertAreas(b), tier: b.row.tier, alert: b.row }, "alert", id);
  await guardTransition(ctx, b, "rejected", "alert.reject_refused");
  const db = await getDb();
  await db.transaction(async (tx) => {
    await applyTransition(tx, b, "rejected", { rejectedAt: ctx.now.toISOString(), rejectedBy: ctx.actor!.id, decisionReason: input.reason }, ctx);
    await recordAudit(tx, ctx, { action: "alert.rejected", entity: "alert", entityId: id, before: { state: b.row.state }, after: { state: "rejected" }, detail: { from: b.row.state, to: "rejected", reason: input.reason } });
  });
  return { id, state: "rejected" };
}

export async function cancel(id: string, input: z.infer<typeof ReasonInput>, ctx: ActionCtx) {
  await expireDue(ctx.now);
  const b = await loadBundle(id);
  const perm: Permission = b.row.state === "approved" ? "alert.cancel_approved" : "alert.cancel_draft";
  await requirePermission(ctx, perm, { areas: await alertAreas(b), tier: b.row.tier, alert: b.row }, "alert", id);
  await guardTransition(ctx, b, "cancelled", "alert.cancel_refused");
  const db = await getDb();
  await db.transaction(async (tx) => {
    await applyTransition(tx, b, "cancelled", { cancelledAt: ctx.now.toISOString(), cancelledBy: ctx.actor!.id, decisionReason: input.reason }, ctx);
    await recordAudit(tx, ctx, { action: "alert.cancelled", entity: "alert", entityId: id, before: { state: b.row.state }, after: { state: "cancelled" }, detail: { from: b.row.state, to: "cancelled", reason: input.reason } });
  });
  return { id, state: "cancelled" };
}

export async function clearAlert(id: string, input: z.infer<typeof ReasonInput>, ctx: ActionCtx) {
  await expireDue(ctx.now);
  const b = await loadBundle(id);
  await requirePermission(ctx, "alert.clear", { areas: await alertAreas(b), tier: b.row.tier, alert: b.row }, "alert", id);
  await guardTransition(ctx, b, "cleared", "alert.clear_refused");
  const db = await getDb();
  await db.transaction(async (tx) => {
    await applyTransition(tx, b, "cleared", { clearedAt: ctx.now.toISOString(), clearedBy: ctx.actor!.id, clearedReason: input.reason }, ctx);
    await recordAudit(tx, ctx, { action: "alert.cleared", entity: "alert", entityId: id, before: { state: b.row.state }, after: { state: "cleared" }, detail: { from: b.row.state, to: "cleared", reason: input.reason } });
  });
  return { id, state: "cleared" };
}

// ---------- simulated delivery ----------

export interface SimulationResult {
  runId: string;
  outcome: "completed" | "failed" | "partial";
  alertState: string;
  deliveries: { areaId: string; status: string; audienceLabel: string; failureReason: string | null; note: string }[];
  notice: string;
}

/**
 * Runs the demo adapter for an approved alert. `internal` exists only for tests of the fail-closed paths
 * (a broken configuration, a non-demo channel); no route passes it.
 */
export async function simulateDelivery(id: string, input: z.infer<typeof SimulateInput>, ctx: ActionCtx, internal: { config?: unknown; channel?: string } = {}): Promise<SimulationResult> {
  await expireDue(ctx.now);
  const b = await loadBundle(id);
  await requirePermission(ctx, "alert.simulate", { areas: await alertAreas(b), alert: b.row }, "alert", id);
  const refusal = (code: string, message: string, status = 409) => refuse(ctx, id, "simulation.refused", status, code, message);
  if (b.row.state === "expired" || Date.parse(iso(b.row.expiresAt)!) <= ctx.now.getTime()) await refusal("alert_expired", "This alert has expired, so it cannot enter the demo adapter.");
  if (b.row.state !== "approved") await refusal("not_approved", `Only an approved alert can enter the demo adapter. This one is ${b.row.state.replace("_", " ")}.`);
  if (!b.row.approverId || !b.row.approvedAt) await refusal("missing_approval", "The alert has no recorded approval.");
  if (!b.content.targets.length) await refusal("missing_target", "The alert has no target area.", 422);
  if (!b.row.contentHash || contentHash(b.content) !== b.row.contentHash) await refusal("content_changed", "The alert's content does not match what was approved, so nothing was simulated.");

  // A replacement clears the alert it supersedes on activation, so the actor must be allowed to clear that one too.
  let superseded: Bundle | null = null;
  if (b.row.supersedesId) {
    superseded = await loadBundle(b.row.supersedesId);
    const d = authorize(ctx.actor, "alert.clear", { areas: await alertAreas(superseded), tier: superseded.row.tier, alert: superseded.row });
    if (!d.allowed) await refusal("supersede_not_permitted", "You are not allowed to clear the alert this one replaces.", 403);
  }

  const index = await areaIndex();
  const targets = b.content.targets.map((areaId) => ({ areaId, areaName: index.get(areaId)?.name ?? "Unknown area" }));
  let deliveries;
  try {
    deliveries = simulateDemoDelivery(targets, { failure: input.simulateFailure as SimulatedFailure, now: ctx.now, config: internal.config, channel: internal.channel });
  } catch (e) {
    if (e instanceof DeliveryRefused) {
      return refusal(e.code, e.message, e.code === "invalid_demo_configuration" ? 503 : 403);
    }
    throw e;
  }
  const runId = randomUUID();
  const sent = deliveries.filter((d) => d.status === "simulated_sent").length;
  const outcome: SimulationResult["outcome"] = sent === deliveries.length ? "completed" : sent === 0 ? "failed" : "partial";
  const db = await getDb();
  await recordAudit(db, ctx, { action: "simulation.started", entity: "alert", entityId: id, detail: { runId, targets: targets.length, simulateFailure: input.simulateFailure } });
  await db.transaction(async (tx) => {
    await tx.insert(t.demoDeliveries).values(
      deliveries.map((d) => ({
        id: randomUUID(),
        alertId: id,
        areaId: d.areaId,
        channel: d.channel,
        adapter: d.adapter,
        status: d.status,
        simulatedAt: d.completedAt,
        attemptedAt: d.attemptedAt,
        completedAt: d.completedAt,
        failureReason: d.failureReason,
        audienceLabel: d.audienceLabel,
        note: d.note,
        runId,
        requestedBy: ctx.actor!.id,
      })),
    );
    if (sent > 0) {
      await applyTransition(tx, b, "active", {}, ctx);
      await recordAudit(tx, ctx, { action: "alert.activated", entity: "alert", entityId: id, before: { state: "approved" }, after: { state: "active" }, detail: { from: "approved", to: "active", runId } });
      if (superseded && ["approved", "active"].includes(superseded.row.state)) {
        const to = superseded.row.state === "active" ? "cleared" : "cancelled";
        const set = to === "cleared" ? { clearedAt: ctx.now.toISOString(), clearedBy: ctx.actor!.id, clearedReason: `Superseded by alert ${id}` } : { cancelledAt: ctx.now.toISOString(), cancelledBy: ctx.actor!.id, decisionReason: `Superseded by alert ${id}` };
        await applyTransition(tx, superseded, to, set, ctx);
        await recordAudit(tx, ctx, { action: to === "cleared" ? "alert.cleared" : "alert.cancelled", entity: "alert", entityId: superseded.row.id, before: { state: superseded.row.state }, after: { state: to }, detail: { from: superseded.row.state, to, supersededBy: id } });
      }
    }
    await recordAudit(tx, ctx, { action: outcome === "failed" ? "simulation.failed" : "simulation.completed", entity: "alert", entityId: id, outcome: outcome === "failed" ? "failed" : "ok", detail: { runId, outcome, sent, failed: deliveries.length - sent } });
  });
  return {
    runId,
    outcome,
    alertState: sent > 0 ? "active" : b.row.state,
    deliveries: deliveries.map((d) => ({ areaId: d.areaId, status: d.status, audienceLabel: d.audienceLabel, failureReason: d.failureReason, note: d.note })),
    notice: DEMO_MODE_NOTICE,
  };
}

// ---------- reads ----------

/** Alerts this actor may see: public states for everyone; every state within scope for authors, approvers and admins. */
export async function listAlertsFor(ctx: ActionCtx, q: { state?: string; limit: number }): Promise<{ alerts: AlertView[]; view: "public" | "internal" }> {
  await expireDue(ctx.now);
  const db = await getDb();
  const internal = authorize(ctx.actor, "alert.view_internal").allowed;
  const rows = await db
    .select()
    .from(t.alerts)
    .where(and(q.state ? eq(t.alerts.state, q.state) : undefined, internal ? undefined : inArray(t.alerts.state, [...PUBLIC_ALERT_STATES])))
    .orderBy(desc(t.alerts.updatedAt))
    .limit(500);
  let visible = rows;
  if (internal && ctx.actor!.role !== "admin") {
    const targets = await db.select().from(t.alertTargets).where(inArray(t.alertTargets.alertId, rows.map((r) => r.id).concat("00000000-0000-0000-0000-000000000000")));
    const index = await areaIndex();
    visible = rows.filter((r) => {
      if ((PUBLIC_ALERT_STATES as readonly string[]).includes(r.state) || r.authorId === ctx.actor!.id) return true;
      const refs = refsFor(index, targets.filter((x) => x.alertId === r.id).map((x) => x.areaId));
      return refs.length > 0 && refs.every((a) => a.ancestors.concat(a.id).some((id) => ctx.actor!.scopes.includes(id)));
    });
  }
  return { alerts: await alertViewsOf(visible.slice(0, q.limit)), view: internal ? "internal" : "public" };
}

export interface AlertDetail {
  alert: AlertView;
  view: "public" | "internal";
  content: AlertContent;
  computedHash: string;
  contentLocked: boolean;
  preview: string;
  evidence: {
    incidents: { id: string; title: string; type: string; verificationStatus: string; occurredAt: string | null; reportedAt: string; area: string | null; precisionM: number | null; isDemo: boolean; sourceId: string }[];
    assessments: { id: string; hazardType: string; level: string; confidence: string; assessedAt: string; validUntil: string; expired: boolean; isDemo: boolean; ruleSet: string; ruleVersion: string; evidence: { id: string; kind: string; sourceId: string; freshness: Freshness; validFrom: string }[] }[];
  };
  dependencies: { sources: { id: string; name: string; state: FeedState; explanation: string }[]; problems: number };
  actions: SafetyActionView[];
  libraryActionsForHazard: number;
  spatial: GeofenceResult & { shapes: { id: string; name: string; geometry: Geometry | null; bbox: [number, number, number, number] | null }[] };
  validation: { issues: ValidationIssue[]; blocking: number; note: string };
  deliveries: { id: string; runId: string | null; areaId: string; area: string; status: string; audienceLabel: string | null; attemptedAt: string | null; completedAt: string | null; failureReason: string | null; note: string; requestedBy: string | null }[];
  history: AuditView[];
  allowed: Record<string, boolean>;
  notices: { alert: string; demoMode: string; validation: string };
}

const VALIDATION_NOTE = "Automated checks cannot prove an alert is factually correct. Human review remains essential.";

export async function getAlertDetail(id: string, ctx: ActionCtx): Promise<AlertDetail> {
  await expireDue(ctx.now);
  const b = await loadBundle(id);
  const db = await getDb();
  const index = await areaIndex();
  const areas = refsFor(index, b.content.targets);
  const internal = authorize(ctx.actor, "alert.view_internal").allowed;
  const inScope = ctx.actor?.role === "admin" || b.row.authorId === ctx.actor?.id || (areas.length > 0 && areas.every((a) => a.ancestors.concat(a.id).some((x) => ctx.actor?.scopes.includes(x))));
  const isPublic = (PUBLIC_ALERT_STATES as readonly string[]).includes(b.row.state);
  if (!isPublic && !(internal && inScope)) {
    // Not found rather than forbidden: drafts and pending alerts are not disclosed to people outside the workflow.
    throw new GovernanceError(404, "not_found", "No alert with this id is available.");
  }
  const [view] = await alertViewsOf([b.row]);
  const facts = await gatherFacts(b.content, ctx.now);
  const sources = await listSources();
  const srcById = new Map(sources.map((s) => [s.id, s]));

  const evidenceIds = facts.assessments.flatMap((a) => (a.evidenceIds as string[]) ?? []);
  const evRows = evidenceIds.length ? await db.select().from(t.evidenceRecords).where(inArray(t.evidenceRecords.id, evidenceIds)) : [];
  const evById = new Map(evRows.map((e) => [e.id, e]));
  const depIds = new Set<string>([...facts.incidents.map((i) => i.sourceId), ...evRows.map((e) => e.sourceId)]);
  const deps = [...depIds].map((sid) => {
    const s = srcById.get(sid);
    return { id: sid, name: s?.name ?? sid, state: (s?.feed.state ?? "unknown") as FeedState, explanation: s?.feed.explanation ?? "Unknown source." };
  });

  const deliveryRows = await db.select().from(t.demoDeliveries).where(eq(t.demoDeliveries.alertId, id)).orderBy(desc(t.demoDeliveries.createdAt));
  const users = new Map((await db.select({ id: t.users.id, name: t.users.displayName }).from(t.users)).map((u) => [u.id, u.name]));
  const actionsAll = await listSafetyActions({ includeRetired: true });
  const attached = b.content.actions.map((aid) => actionsAll.find((a) => a.id === aid)).filter((a): a is SafetyActionView => Boolean(a));

  const can = (perm: Permission, state: string | string[]) =>
    (Array.isArray(state) ? state : [state]).includes(b.row.state) && authorize(ctx.actor, perm, { areas, tier: b.row.tier, alert: b.row }).allowed;
  const allowed = {
    edit: can("alert.edit", "draft"),
    submit: can("alert.submit", "draft"),
    withdraw: can("alert.withdraw", "pending_approval"),
    cancel: can("alert.cancel_draft", "draft") || can("alert.cancel_approved", "approved"),
    approve: can("alert.approve", "pending_approval"),
    reject: can("alert.reject", "pending_approval"),
    simulate: can("alert.simulate", "approved"),
    clear: can("alert.clear", "active"),
    replace: authorize(ctx.actor, "alert.draft", { areas }).allowed && ["approved", "active"].includes(b.row.state),
  };

  const showInternal = internal && inScope;
  return {
    alert: view,
    view: showInternal ? "internal" : "public",
    content: b.content,
    computedHash: contentHash(b.content),
    contentLocked: b.row.state !== "draft",
    preview: renderPreview(b.content, b.content.targets.map((x) => index.get(x)?.name ?? "Unknown area"), attached.map((a) => `${a.text} (Source: ${a.source.title})`)),
    evidence: {
      incidents: facts.incidents.map((i) => ({
        id: i.id,
        title: i.title,
        type: i.incidentType,
        verificationStatus: i.verificationStatus,
        occurredAt: iso(i.occurredAt),
        reportedAt: iso(i.reportedAt)!,
        area: i.areaId ? (index.get(i.areaId)?.name ?? null) : null,
        precisionM: i.locationPrecisionM,
        isDemo: i.isDemo,
        sourceId: i.sourceId,
      })),
      assessments: facts.assessments.map((a) => ({
        id: a.id,
        hazardType: a.hazardType,
        level: a.level,
        confidence: a.confidence,
        assessedAt: iso(a.assessedAt)!,
        validUntil: iso(a.validUntil)!,
        expired: Date.parse(iso(a.validUntil)!) <= ctx.now.getTime(),
        isDemo: a.isDemo,
        ruleSet: a.ruleSet,
        ruleVersion: a.ruleVersion,
        evidence: ((a.evidenceIds as string[]) ?? [])
          .map((eid) => evById.get(eid))
          .filter((e): e is NonNullable<typeof e> => Boolean(e))
          .map((e) => ({ id: e.id, kind: e.kind, sourceId: e.sourceId, freshness: freshnessOf(e.record as ProvenanceRecord, ctx.now.getTime()), validFrom: iso(e.validFrom)! })),
      })),
    },
    dependencies: { sources: deps, problems: deps.filter((d) => d.state !== "healthy").length },
    actions: attached,
    libraryActionsForHazard: actionsAll.filter((a) => a.hazardType === b.row.hazardType && a.active && a.curationStatus === "approved").length,
    spatial: {
      ...facts.geofence,
      shapes: b.content.targets.map((x) => {
        const a = index.get(x);
        return { id: x, name: a?.name ?? "Unknown area", geometry: (a?.geometry as Geometry) ?? null, bbox: a?.bbox ?? null };
      }),
    },
    validation: { issues: showInternal ? facts.issues : [], blocking: showInternal ? blocking(facts.issues).length : 0, note: VALIDATION_NOTE },
    deliveries: deliveryRows.map((d) => ({
      id: d.id,
      runId: d.runId,
      areaId: d.areaId,
      area: index.get(d.areaId)?.name ?? "Unknown area",
      status: d.status,
      audienceLabel: d.audienceLabel,
      attemptedAt: iso(d.attemptedAt),
      completedAt: iso(d.completedAt ?? d.simulatedAt),
      failureReason: d.failureReason,
      note: d.note,
      requestedBy: d.requestedBy ? (users.get(d.requestedBy) ?? null) : null,
    })),
    history: showInternal ? await listAudit({ entity: "alert", entityId: id, limit: 100 }) : [],
    allowed,
    notices: { alert: ALERT_DEMO_NOTICE, demoMode: DEMO_MODE_NOTICE, validation: VALIDATION_NOTE },
  };
}
