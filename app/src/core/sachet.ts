/**
 * Sachet's fixed wording and level definitions, shared by the database seed, the API and the UI.
 * No imports, so the plain Node scripts in app/scripts can load it.
 *
 * The wording is part of the safety design (ARCHITECTURE §7 and §8). Change it only with a note in
 * docs/decisions.md.
 */

/** Required on every fictional incident, report, user or alert (Prompt 2 §6). */
export const DEMO_RECORD_LABEL = "DEMO DATA — NOT A VERIFIED REAL-WORLD INCIDENT";
/** Required on every fictional value (an illustrative number, not a measurement or model output). */
export const DEMO_VALUE_LABEL = "DEMO DATA — illustrative value, not a measurement or model output";
/** Shown on every alert surface (ARCHITECTURE §8). */
export const ALERT_DEMO_NOTICE = "DEMONSTRATION – not an official warning. No messages were sent.";
/** Shown next to every risk assessment. */
export const ESTIMATE_NOTICE = "Sachet estimate, not an official warning.";

export const RISK_LEVEL_META = {
  insufficient_data: {
    label: "Insufficient data",
    short: "No assessment",
    meaning: "A required input is missing or too old, so no level is given. This is not the same as low concern.",
    bars: 0,
  },
  low: {
    label: "Low concern",
    short: "Low",
    meaning: "Low concern: not a safety guarantee. Conditions can change faster than the data updates.",
    bars: 1,
  },
  moderate: {
    label: "Moderate concern",
    short: "Moderate",
    meaning: "Conditions worth watching. Check the evidence and the official sources listed.",
    bars: 2,
  },
  high: {
    label: "High concern",
    short: "High",
    meaning: "Evidence points to a serious hazard. Follow official instructions from local authorities.",
    bars: 3,
  },
  critical: {
    label: "Critical concern",
    short: "Critical",
    meaning: "The strongest level Sachet gives. Follow official instructions from local authorities.",
    bars: 4,
  },
} as const;
export type RiskLevel = keyof typeof RISK_LEVEL_META;
/** Highest first, so a summary can name the hazard driving it. Levels are never averaged. */
export const RISK_ORDER: RiskLevel[] = ["critical", "high", "moderate", "low", "insufficient_data"];

export const HAZARD_LABEL: Record<string, string> = {
  rain: "Rainfall",
  flood: "River flow (flood context)",
  landslide: "Landslide (rainfall context only)",
  air_quality: "Air quality",
  fire: "Fire",
  wildlife: "Wildlife conflict context",
  heat: "Heat",
  other_environmental: "Other environmental",
};

export const REPORT_CATEGORY_LABEL: Record<string, string> = {
  wildlife: "Wildlife",
  flood: "Flood",
  landslide: "Landslide",
  fire: "Fire",
  smoke: "Smoke",
  heavy_rain: "Heavy rain",
  other_environmental: "Other environmental",
};

export const VERIFICATION_LABEL: Record<string, string> = {
  unverified: "Unverified report",
  under_review: "Under review",
  verified: "Verified",
  rejected: "Rejected",
  duplicate: "Duplicate",
};

export const ALERT_STATE_LABEL: Record<string, string> = {
  draft: "Draft",
  pending_approval: "Pending approval",
  approved: "Approved",
  active: "Active (demo)",
  expired: "Expired",
  cleared: "Cleared",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const TIER_LABEL: Record<string, string> = {
  advisory: "Advisory · be aware",
  watch: "Watch · be prepared",
  warning: "Warning · act now",
};

// ---------- Prompt 5: governance wording (docs/sachet/ALERT_GOVERNANCE.md, NOTIFICATION_SIMULATION.md) ----------

/** Persistent indicator on every alert creation, review, approval, delivery and history surface (P5 §7D). */
export const DEMO_MODE_NOTICE = "DEMO MODE — No real emergency messages are sent.";
/** The only wording used for a successful simulation. Never "delivered to residents" (P5 §7E). */
export const SIMULATED_SUCCESS_TEXT = "Simulated delivery completed for the demonstration audience. No message left the system.";
export const SIMULATED_FAILURE_TEXT = "Simulated delivery failed for the demonstration audience. No message left the system.";
/** Prefix rendered in front of every alert preview, so a screenshot cannot be mistaken for a real warning. */
export const ALERT_PREVIEW_PREFIX = "[DEMO – SIMULATED ALERT, NOT AN OFFICIAL WARNING]";
/** Shown on demo sign-in: this is not production authentication (P5 §2B). */
export const DEMO_AUTH_NOTICE = "Demo sign-in with fictional accounts. Not production authentication: a real deployment needs an identity provider.";
/** Shown where no curated, cited safety action exists for a hazard (P5 §8A). */
export const NO_APPROVED_ACTION_TEXT =
  "No approved safety action is available for this hazard in Sachet's curated library. Sachet does not write its own safety instructions.";

/** Highest tier last. A user allowed to approve one tier is not allowed to approve a higher one. */
export const TIER_ORDER = ["advisory", "watch", "warning"] as const;

/** Which alert hazard categories a report category can support (a mismatch blocks the alert as a contradiction). */
export const REPORT_TO_HAZARDS: Record<string, string[]> = {
  wildlife: ["wildlife"],
  flood: ["flood"],
  landslide: ["landslide"],
  fire: ["fire"],
  smoke: ["fire", "air_quality"],
  heavy_rain: ["rain", "flood", "landslide"],
  other_environmental: ["other_environmental"],
};

export const ROLE_LABEL: Record<string, string> = {
  viewer: "Viewer",
  reporter: "Reporter",
  verifier: "Verifier",
  author: "Alert author",
  approver: "Alert approver",
  operator: "System operator",
  admin: "Administrator",
};
