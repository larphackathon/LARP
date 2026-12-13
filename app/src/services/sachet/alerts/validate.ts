import { ALERT_PREVIEW_PREFIX, ALERT_DEMO_NOTICE, DEMO_MODE_NOTICE, HAZARD_LABEL, NO_APPROVED_ACTION_TEXT, REPORT_TO_HAZARDS, TIER_LABEL } from "@/core/sachet";
import { ALERT_TIERS, HAZARD_TYPES } from "@/server/db/schema";
import type { GeoIssue, GeofenceResult } from "./geofence";
import { INCIDENT_CURRENT_HOURS, LEVEL_RANK, TIER_POLICY, type AlertContent, type AlertTier } from "./policy";

/**
 * Alert message validation (P5 §8D). It checks structure, evidence, tier rules, safety actions, geography and
 * the demo marking. It cannot show that an alert is factually right: human review remains essential, and the
 * UI says so next to the result.
 */

export interface ValidationIssue extends GeoIssue {
  field?: string;
}

export interface IncidentFact {
  id: string;
  title: string;
  type: string;
  verificationStatus: string;
  occurredAt: string | null;
  reportedAt: string;
}
export interface AssessmentFact {
  id: string;
  hazardType: string;
  level: string;
  validUntil: string;
  isDemo: boolean;
}
export interface ActionFact {
  id: string;
  hazardType: string;
  active: boolean;
  curationStatus: string;
}

export interface ValidationInput {
  content: AlertContent;
  incidents: IncidentFact[];
  assessments: AssessmentFact[];
  actions: ActionFact[];
  geofence: GeofenceResult;
  supersedes?: { state: string; hazardType: string } | null;
  now: number;
}

/** Words for categories Sachet never alerts on: crowds, protests, unrest (ARCHITECTURE §8, P5 §16.13). */
const EXCLUDED = /\b(mob|mobs|riot|riots|protest|protests|protester|unrest|bandh|curfew|crowd|crowds|agitation|demonstrators)\b/i;
/** Claims an alert may never make (P5 §16.11, §16.15). */
const FALSE_AUTHORITY = /\b(official (warning|alert|order)|government of nepal|government order|issued by (the )?(dhm|ndrrma|government|police|army)|delivered to residents|residents have been (notified|informed)|this is not a drill)\b/i;
/** Instruction-like wording: instructions must come from the curated library, so a reviewer must check. */
const INSTRUCTION = /\b(evacuate|evacuation|move to|go to|stay (indoors|inside|away)|shelter in|do not|don't|avoid|boil|leave (your|the) )/i;

export function validateAlert(v: ValidationInput): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const block = (code: string, message: string, field?: string) => out.push({ code, severity: "block", message, field });
  const warn = (code: string, message: string, field?: string) => out.push({ code, severity: "warn", message, field });
  const c = v.content;

  // ---- content ----
  if (!c.title.trim()) block("empty_title", "The title is empty.", "title");
  if (!c.message.trim()) block("empty_message", "The message is empty.", "message");
  else if (c.message.trim().length < 20) block("message_too_short", "The message is too short to explain the situation.", "message");
  if (!(HAZARD_TYPES as readonly string[]).includes(c.hazardType)) block("missing_hazard", "The hazard category is missing or unknown.", "hazardType");
  if (!(ALERT_TIERS as readonly string[]).includes(c.tier)) block("missing_tier", "The alert tier is missing or unknown.", "tier");
  const text = `${c.title}\n${c.message}`;
  if (EXCLUDED.test(text)) block("excluded_category", "Sachet never issues alerts about crowds, protests or unrest. Remove that content.", "message");
  if (FALSE_AUTHORITY.test(text)) block("false_authority", "The text claims official status or real delivery. Sachet alerts are demonstrations and never official.", "message");
  if (INSTRUCTION.test(c.message)) warn("possible_unsupported_instruction", "The message may contain a safety instruction. Instructions must come only from the curated safety library; the reviewer must check.", "message");

  // ---- times ----
  const exp = Date.parse(c.expiresAt);
  const eff = c.effectiveAt ? Date.parse(c.effectiveAt) : null;
  if (!c.expiresAt || !Number.isFinite(exp)) block("missing_expiry", "An expiry time is required.", "expiresAt");
  else {
    if (exp <= v.now) block("expiry_in_past", "The expiry time has already passed. Set a new expiry before submitting.", "expiresAt");
    if (eff !== null && Number.isFinite(eff) && eff >= exp) block("effective_after_expiry", "The effective time must be before the expiry.", "effectiveAt");
    const policy = TIER_POLICY[c.tier as AlertTier];
    if (policy) {
      const start = eff !== null && Number.isFinite(eff) ? Math.max(eff, v.now) : v.now;
      if (exp - start > policy.maxValidityHours * 3_600_000) block("validity_too_long", `A ${c.tier} may be valid for at most ${policy.maxValidityHours} hours.`, "expiresAt");
    }
  }
  if (c.effectiveAt && !Number.isFinite(eff)) block("invalid_effective_time", "The effective time is not a valid time.", "effectiveAt");

  // ---- evidence ----
  const nInc = c.evidence.incidents.length;
  const nAss = c.evidence.assessments.length;
  if (nInc + nAss === 0) block("missing_evidence", "At least one verified incident or risk assessment must support the alert.", "evidence");
  if (v.incidents.length < nInc || v.assessments.length < nAss) block("evidence_not_found", "A supporting record no longer exists.", "evidence");

  let verifiedCurrent = 0;
  let verifiedAny = 0;
  for (const i of v.incidents) {
    if (i.verificationStatus !== "verified") {
      block("unverified_evidence", `"${i.title}" is ${i.verificationStatus.replace("_", " ")}. Only verified incidents may support an alert.`, "evidence");
      continue;
    }
    verifiedAny++;
    if (!(REPORT_TO_HAZARDS[i.type] ?? []).includes(c.hazardType)) block("evidence_hazard_mismatch", `"${i.title}" is a ${i.type} report, which contradicts the ${c.hazardType} hazard.`, "evidence");
    const t = Date.parse(i.occurredAt ?? i.reportedAt);
    if (v.now - t > INCIDENT_CURRENT_HOURS * 3_600_000) {
      (c.tier === "warning" ? block : warn)("incident_not_current", `"${i.title}" happened more than ${INCIDENT_CURRENT_HOURS} hours ago; it is context, not current evidence.`, "evidence");
    } else verifiedCurrent++;
  }

  let bestCurrentLevel = -1;
  for (const a of v.assessments) {
    if (a.hazardType !== c.hazardType) block("evidence_hazard_mismatch", `A ${a.hazardType} assessment contradicts the ${c.hazardType} hazard.`, "evidence");
    if (a.level === "insufficient_data") block("assessment_insufficient", "An assessment with insufficient data cannot support an alert.", "evidence");
    const expired = Date.parse(a.validUntil) <= v.now;
    if (expired) block("stale_assessment", "A supporting assessment has expired. Its evidence is stale, so it cannot support approval. Refresh the assessment.", "evidence");
    if (a.isDemo) warn("demo_assessment", "A supporting assessment is a DEMO example, not output of the risk engine.", "evidence");
    if (!expired && a.hazardType === c.hazardType) bestCurrentLevel = Math.max(bestCurrentLevel, LEVEL_RANK[a.level] ?? -1);
  }

  const policy = TIER_POLICY[c.tier as AlertTier];
  if (policy && nInc + nAss > 0) {
    const assessmentOk = bestCurrentLevel >= LEVEL_RANK[policy.minAssessmentLevel];
    if (policy.requiresVerifiedIncident) {
      if (!verifiedCurrent) block("tier_needs_verified_incident", `A ${c.tier} needs a current verified incident.`, "evidence");
      if (policy.requiresCurrentAssessment && !assessmentOk)
        block("tier_needs_current_assessment", `A ${c.tier} also needs a current ${c.hazardType} assessment at ${policy.minAssessmentLevel} or above (fresh supporting evidence).`, "evidence");
    } else if (!verifiedAny && !assessmentOk) {
      block("tier_evidence_insufficient", `A ${c.tier} needs a verified incident, or a current assessment at ${policy.minAssessmentLevel} or above.`, "evidence");
    }
  }

  // ---- safety actions ----
  if (v.actions.length < c.actions.length) block("action_not_found", "A selected safety action is not in the library.", "actions");
  for (const a of v.actions) {
    if (!a.active || a.curationStatus !== "approved") block("action_not_approved", "A selected safety action is retired or not approved.", "actions");
    if (a.hazardType !== c.hazardType) block("action_hazard_mismatch", `A selected safety action is for ${a.hazardType}, not ${c.hazardType}.`, "actions");
  }
  if (c.actions.length === 0) warn("no_approved_action", NO_APPROVED_ACTION_TEXT, "actions");

  // ---- supersedes ----
  if (c.supersedesId) {
    if (!v.supersedes) block("supersedes_not_found", "The alert this one replaces does not exist.", "supersedesId");
    else if (!["approved", "active"].includes(v.supersedes.state)) block("supersedes_not_current", `The alert this one replaces is ${v.supersedes.state}; only an approved or active alert can be replaced.`, "supersedesId");
    else if (v.supersedes.hazardType !== c.hazardType) block("supersedes_hazard_mismatch", "A replacement alert must be for the same hazard.", "supersedesId");
  }

  // ---- geography ----
  out.push(...v.geofence.issues);

  // ---- demo marking (always present by construction; checked so a regression fails closed) ----
  const preview = renderPreview(c, [], []);
  if (!preview.startsWith(ALERT_PREVIEW_PREFIX) || !preview.includes(DEMO_MODE_NOTICE)) block("missing_demo_indicator", "The preview is missing its DEMO marking.");
  return out;
}

export const blocking = (issues: ValidationIssue[]) => issues.filter((i) => i.severity === "block");

/** The text a demonstration recipient would see. Always starts and ends with the DEMO marking. */
export function renderPreview(c: Pick<AlertContent, "tier" | "hazardType" | "title" | "message" | "expiresAt">, targetNames: string[], actionTexts: string[]): string {
  const lines = [
    ALERT_PREVIEW_PREFIX,
    `${TIER_LABEL[c.tier] ?? c.tier} · ${HAZARD_LABEL[c.hazardType] ?? c.hazardType}`,
    c.title,
    c.message,
  ];
  if (targetNames.length) lines.push(`Area: ${targetNames.join(", ")}`);
  if (actionTexts.length) lines.push(...actionTexts.map((t) => `• ${t}`));
  else lines.push(NO_APPROVED_ACTION_TEXT);
  lines.push(`Valid until ${c.expiresAt} (UTC)`, ALERT_DEMO_NOTICE, DEMO_MODE_NOTICE);
  return lines.join("\n");
}
