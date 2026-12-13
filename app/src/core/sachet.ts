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
