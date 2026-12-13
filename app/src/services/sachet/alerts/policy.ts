import { createHash } from "node:crypto";
import type { ALERT_STATES, ALERT_TIERS } from "@/server/db/schema";

/**
 * Alert lifecycle and tier policy (docs/sachet/ALERT_GOVERNANCE.md §4–§5). Pure data and functions, no I/O.
 *
 * States follow ARCHITECTURE §5 (decided in Prompt 1), plus one system transition, approved → expired, so an
 * approved alert whose validity ends before its simulated delivery cannot hang in "approved" (decision 042).
 * Delivery outcomes live on demo_deliveries, not as alert states.
 */

export type AlertState = (typeof ALERT_STATES)[number];
export type AlertTier = (typeof ALERT_TIERS)[number];

export const TRANSITIONS: Record<AlertState, readonly AlertState[]> = {
  draft: ["pending_approval", "cancelled"],
  pending_approval: ["approved", "rejected", "draft"],
  approved: ["active", "cancelled", "expired"],
  active: ["expired", "cleared"],
  expired: [],
  cleared: [],
  rejected: [],
  cancelled: [],
};

export const TERMINAL: readonly AlertState[] = ["expired", "cleared", "rejected", "cancelled"];

export function canTransition(from: string, to: string): boolean {
  return (TRANSITIONS[from as AlertState] ?? []).includes(to as AlertState);
}

/**
 * Tier rules. No source document defines Sachet's tiers (PROJECT_AUDIT §2), so these are the cautious proposal
 * from ARCHITECTURE §8, with validity limits chosen by Sachet (decision 041). A tier never follows from a risk
 * level automatically: the author chooses it and an approver with a high enough limit must agree.
 */
export interface TierPolicy {
  /** Lowest assessment level that may support this tier on its own */
  minAssessmentLevel: "moderate" | "high";
  /** A verified incident is required (an assessment alone is not enough) */
  requiresVerifiedIncident: boolean;
  /** A current (unexpired) risk assessment of the same hazard is also required */
  requiresCurrentAssessment: boolean;
  /** Longest allowed validity from effective time (or submission) to expiry */
  maxValidityHours: number;
}

export const TIER_POLICY: Record<AlertTier, TierPolicy> = {
  advisory: { minAssessmentLevel: "moderate", requiresVerifiedIncident: false, requiresCurrentAssessment: false, maxValidityHours: 72 },
  watch: { minAssessmentLevel: "high", requiresVerifiedIncident: false, requiresCurrentAssessment: false, maxValidityHours: 48 },
  warning: { minAssessmentLevel: "high", requiresVerifiedIncident: true, requiresCurrentAssessment: true, maxValidityHours: 24 },
};

/** A verified incident older than this is context, not current evidence (warns; blocks for warning tier). */
export const INCIDENT_CURRENT_HOURS = 72;

export const LEVEL_RANK: Record<string, number> = { insufficient_data: -1, low: 0, moderate: 1, high: 2, critical: 3 };

/** The content an approver reviews. Any change produces a different hash. */
export interface AlertContent {
  hazardType: string;
  tier: string;
  title: string;
  message: string;
  effectiveAt: string | null;
  expiresAt: string;
  supersedesId: string | null;
  targets: string[];
  actions: string[];
  evidence: { incidents: string[]; assessments: string[] };
}

export function contentHash(c: AlertContent): string {
  const canonical = {
    hazardType: c.hazardType,
    tier: c.tier,
    title: c.title,
    message: c.message,
    effectiveAt: c.effectiveAt ? new Date(c.effectiveAt).toISOString() : null,
    expiresAt: new Date(c.expiresAt).toISOString(),
    supersedesId: c.supersedesId,
    targets: [...c.targets].sort(),
    // Order of safety actions is part of the message, so it is kept
    actions: [...c.actions],
    evidence: { incidents: [...c.evidence.incidents].sort(), assessments: [...c.evidence.assessments].sort() },
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
